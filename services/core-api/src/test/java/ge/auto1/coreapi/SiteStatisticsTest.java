package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:sitestats;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver","spring.session.jdbc.cleanup-cron=-"})
@ActiveProfiles("database") @AutoConfigureMockMvc
class SiteStatisticsTest {
    @Autowired MockMvc http;@Autowired ObjectMapper json;@Autowired JdbcTemplate db;@Autowired SiteStatisticsService service;
    @BeforeEach void clear(){db.update("DELETE FROM site_visitor_dedup");db.update("DELETE FROM site_daily_visitors");db.update("DELETE FROM public_listing");}
    String body(String id,String day)throws Exception{return json.writeValueAsString(Map.of("visitorId",id,"day",day));}
    String day(){return LocalDate.now(SiteStatisticsService.ZONE).toString();}
    @Test void refreshAndConcurrentTabsCountOneBrowser()throws Exception{
        String id=UUID.randomUUID().toString(),payload=body(id,day());
        try(var pool=Executors.newFixedThreadPool(4)){
            Callable<Integer> visit=()->http.perform(post("/api/v1/site-statistics/visit").with(csrf()).contentType("application/json").content(payload)).andReturn().getResponse().getStatus();
            for(var result:pool.invokeAll(List.of(visit,visit,visit,visit)))assertEquals(204,result.get());
        }
        http.perform(get("/api/v1/site-statistics")).andExpect(status().isOk()).andExpect(jsonPath("$.visitorsToday").value(1));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM site_visitor_dedup",Integer.class));
        assertNotEquals(id,db.queryForObject("SELECT visitor_hash FROM site_visitor_dedup",String.class));
        service.visit(new SiteStatisticsService.Visit(UUID.randomUUID().toString(),day()));assertEquals(2,service.summary().visitorsToday());
    }
    @Test void csrfValidationAndBotsDoNotInflateStatistics()throws Exception{
        String payload=body(UUID.randomUUID().toString(),day());
        http.perform(post("/api/v1/site-statistics/visit").contentType("application/json").content(payload)).andExpect(status().isForbidden());
        http.perform(post("/api/v1/site-statistics/visit").with(csrf()).contentType("application/json").content(body("not-a-uuid",day()))).andExpect(status().isBadRequest());
        http.perform(post("/api/v1/site-statistics/visit").with(csrf()).contentType("application/json").content(body(UUID.randomUUID().toString(),"2000-01-01"))).andExpect(status().isConflict());
        http.perform(post("/api/v1/site-statistics/visit").with(csrf()).header("User-Agent","Googlebot").contentType("application/json").content(payload)).andExpect(status().isNoContent());
        assertEquals(0,service.summary().visitorsToday());
    }
    @Test void tbilisiMidnightCreatesANewDayAndCleanupKeepsTotals(){
        String id=UUID.randomUUID().toString();
        var before=new SiteStatisticsService(db,Clock.fixed(Instant.parse("2026-11-08T19:59:59Z"),ZoneOffset.UTC));
        var after=new SiteStatisticsService(db,Clock.fixed(Instant.parse("2026-11-08T20:00:00Z"),ZoneOffset.UTC));
        before.visit(new SiteStatisticsService.Visit(id,"2026-11-08"));assertEquals(0,after.summary().visitorsToday());
        after.visit(new SiteStatisticsService.Visit(id,"2026-11-09"));assertEquals(1,after.summary().visitorsToday());
        var later=new SiteStatisticsService(db,Clock.fixed(Instant.parse("2026-11-12T00:00:00Z"),ZoneOffset.UTC));later.cleanup();
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM site_visitor_dedup",Integer.class));assertEquals(2,db.queryForObject("SELECT SUM(visitors) FROM site_daily_visitors",Integer.class));
    }
    @Test void onlyPublishedVehiclesCountAndPublicationChangesRefreshAfterCache(){
        for(String state:List.of("PUBLISHED","DRAFT","HIDDEN","DELETED"))db.update("INSERT INTO public_listing(id,title,make,model,publication_state) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),"Fixture","Fixture","Test",state);
        var clock=new MutableClock();var stats=new SiteStatisticsService(db,clock);assertEquals(1,stats.summary().vehicles());
        db.update("UPDATE public_listing SET publication_state='HIDDEN' WHERE publication_state='PUBLISHED'");
        clock.now=clock.now.plusSeconds(16);assertEquals(0,stats.summary().vehicles());
    }
    @Test void publicResponseIsAggregateOnly()throws Exception{
        var response=http.perform(get("/api/v1/site-statistics")).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andReturn();
        Set<String> keys=new HashSet<>();json.readTree(response.getResponse().getContentAsString()).fieldNames().forEachRemaining(keys::add);
        assertEquals(Set.of("vehicles","visitorsToday","day","timezone","updatedAt"),keys);
    }
    static class MutableClock extends Clock{Instant now=Instant.parse("2026-11-08T12:00:00Z");public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId zone){return Clock.fixed(now,zone);}public Instant instant(){return now;}}
}
