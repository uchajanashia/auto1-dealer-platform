package ge.auto1.coreapi;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service @Profile({"database","infrastructure"})
class SiteStatisticsService {
    static final ZoneId ZONE=ZoneId.of("Asia/Tbilisi");
    record Summary(long vehicles,long visitorsToday,LocalDate day,String timezone,Instant updatedAt){}
    record Visit(String visitorId,String day){}
    private final JdbcTemplate db;private final Clock clock;
    private long cachedVehicles;private Instant vehiclesExpire=Instant.MIN;
    @Autowired SiteStatisticsService(JdbcTemplate db){this(db,Clock.systemUTC());}
    SiteStatisticsService(JdbcTemplate db,Clock clock){this.db=db;this.clock=clock;}
    private LocalDate today(){return LocalDate.now(clock.withZone(ZONE));}
    // Only published vehicles count. A bounded cache avoids full index counts on each read.
    private synchronized long vehicles(){Instant now=clock.instant();if(!now.isBefore(vehiclesExpire)){
        cachedVehicles=db.queryForObject("SELECT COUNT(*) FROM public_listing WHERE publication_state='PUBLISHED'",Long.class);
        vehiclesExpire=now.plusSeconds(15);
    }return cachedVehicles;}
    Summary summary(){LocalDate day=today();Long visitors=db.query("SELECT visitors FROM site_daily_visitors WHERE visit_day=?",(r,n)->r.getLong(1),day).stream().findFirst().orElse(0L);
        return new Summary(vehicles(),visitors,day,ZONE.getId(),clock.instant());}
    @Transactional
    void visit(Visit input){
        if(input==null||input.visitorId()==null||!input.visitorId().matches("[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}"))throw new ApiProblem(400,"VALIDATION_ERROR","Invalid visitor identifier.");
        LocalDate day=today();if(!day.toString().equals(input.day()))throw new ApiProblem(409,"DAY_CHANGED","Refresh the current day.");
        String hash;try{hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest((day+":"+input.visitorId()).getBytes(StandardCharsets.UTF_8)));}catch(Exception e){throw new IllegalStateException("SHA-256 unavailable",e);}
        int inserted=db.update("INSERT IGNORE INTO site_visitor_dedup(visit_day,visitor_hash) VALUES(?,?)",day,hash);
        if(inserted==1)db.update("INSERT INTO site_daily_visitors(visit_day,visitors) VALUES(?,1) ON DUPLICATE KEY UPDATE visitors=visitors+1",day);
    }
    // Only anonymous daily aggregates survive; no IP, URL, user-agent or raw browser ID is stored.
    @Scheduled(fixedDelay=3600000,initialDelay=60000)
    void cleanup(){db.update("DELETE FROM site_visitor_dedup WHERE visit_day<?",today().minusDays(2));}
}
