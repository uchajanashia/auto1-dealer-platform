package ge.auto1.connectormanheim;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.*;
import static org.junit.jupiter.api.Assertions.*;

/** Exercises Spring's actual scheduler, not a direct call to the scheduled method. */
@SpringBootTest @ActiveProfiles({"database","fixture"})
class ScheduledImportTest {
    static final HttpServer upstream;
    static {
        if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+UUID.randomUUID()).toString());
        try{
            upstream=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
            upstream.createContext("/searches/execute/id/",exchange->{
                exchange.getRequestBody().readAllBytes();
                byte[] response="{\"items\":[{\"id\":\"OVE.SCHEDULE.1\",\"make\":\"Toyota\",\"models\":[\"Camry\"],\"year\":2022}],\"totalCount\":1}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type","application/json");
                exchange.sendResponseHeaders(200,response.length);exchange.getResponseBody().write(response);exchange.close();
            });upstream.start();
        }catch(Exception e){throw new ExceptionInInitializerError(e);}
    }
    @DynamicPropertySource static void properties(DynamicPropertyRegistry props){
        props.add("DATABASE_URL",()->"jdbc:h2:mem:manheim_schedule;MODE=MySQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE");
        props.add("DATABASE_USERNAME",()->"sa");props.add("DATABASE_PASSWORD",()->"");
        props.add("MANHEIM_SERVICE_KEY",()->"fixture-schedule-service-key-over-thirty-two");
        props.add("MANHEIM_TOKEN_KEY_BASE64",()->Base64.getEncoder().encodeToString(new byte[32]));
        props.add("MANHEIM_SEARCH_ID",()->"00000000-0000-0000-0000-000000000001");
        props.add("MANHEIM_API_BASE_URL",()->"http://127.0.0.1:"+upstream.getAddress().getPort());
        props.add("MANHEIM_SCHEDULE_POLL_MS",()->"50");props.add("MANHEIM_SCHEDULE_INITIAL_DELAY_MS",()->"50");
    }
    @Autowired ManheimService service;@Autowired JdbcTemplate db;
    @AfterAll static void stop(){upstream.stop(0);}
    @Test void frameworkInvokesEnabledDueScheduleAndDoesNotImmediatelyRepeat()throws Exception{
        service.credential("fixture-schedule-token");
        Thread.sleep(150);assertNull(service.status().lastRun());
        service.schedule(true,5);
        db.update("UPDATE manheim_control SET next_run_at=? WHERE id=1",Timestamp.from(Instant.now().minusSeconds(1)));
        boolean completed=false;
        for(int i=0;i<100;i++){
            var run=service.status().lastRun();
            if(run!=null&&"COMPLETED".equals(run.state())){completed=true;break;}
            Thread.sleep(50);
        }
        assertTrue(completed,"Spring scheduler must launch and finish the due import without a manual method call");
        assertEquals(1L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
        Thread.sleep(150);assertEquals(1L,db.queryForObject("SELECT COUNT(*) FROM sync_run",Long.class));
        service.schedule(false,5);
    }
}
