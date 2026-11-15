package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.*;
import static org.junit.jupiter.api.Assertions.*;

/** Real HTTP/session boundary against an isolated connector stub; no requests to Manheim. */
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
 "spring.datasource.url=jdbc:h2:mem:browser_reconnect;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
 "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver",
 "AUTO1_BOOTSTRAP_USERNAME=reconnect-owner","AUTO1_BOOTSTRAP_PASSWORD=reconnect-owner-password",
 "MANHEIM_SERVICE_KEY=fixture-private-service-key-for-reconnect",
 "MANHEIM_ALLOW_INSECURE_INTERNAL=true","MANHEIM_BROWSER_RECONNECT_ENABLED=true",
 "MANHEIM_POLL_INITIAL_DELAY_MS=3600000","spring.session.jdbc.cleanup-cron=-"
})
@ActiveProfiles("database")
class BrowserReconnectHttpTest {
    static final HttpServer fixture;
    static volatile boolean demo=false,endpoint=true;
    static final AtomicInteger credentials=new AtomicInteger();
    static {
        if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"reconnect-no-unix-"+UUID.randomUUID()).toString());
        try {
            fixture=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
            fixture.createContext("/internal/v1/manheim/",exchange->{
                exchange.getRequestBody().readAllBytes();
                if(exchange.getRequestURI().getPath().endsWith("/credential"))credentials.incrementAndGet();
                String body="{\"state\":\"READY\",\"credentialConfigured\":true,\"demoMode\":"+demo+",\"endpointConfigured\":"+endpoint+",\"token\":\"never-return-this-secret\"}";
                int code="fixture-private-service-key-for-reconnect".equals(exchange.getRequestHeaders().getFirst("X-Service-Key"))?200:401;
                byte[] bytes=body.getBytes(StandardCharsets.UTF_8);exchange.getResponseHeaders().set("Content-Type","application/json");exchange.sendResponseHeaders(code,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
            });fixture.start();
        }catch(Exception failure){throw new ExceptionInInitializerError(failure);}
    }
    @DynamicPropertySource static void config(DynamicPropertyRegistry registry){registry.add("MANHEIM_CONNECTOR_URL",()->"http://127.0.0.1:"+fixture.getAddress().getPort());}
    @AfterAll static void stop(){fixture.stop(0);}
    @LocalServerPort int port;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    @Autowired PasswordEncoder encoder;
    HttpClient browser;
    final String source="/api/v1/admin/sources/manheim",path=source+"/browser-reconnect";
    @BeforeEach void setup(){
        demo=false;endpoint=true;credentials.set(0);browser=newBrowser();
        if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username='reconnect-admin'",Long.class)==0)
            db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,'ADMIN')",UUID.randomUUID().toString(),"reconnect-admin",encoder.encode("reconnect-admin-password"));
    }
    HttpClient newBrowser(){return HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();}
    HttpResponse<String> request(String method,String url,String body,boolean csrf,String type)throws Exception{
        HttpRequest.Builder request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+url));
        if(csrf){JsonNode value=json.readTree(request("GET","/api/v1/auth/csrf",null,false,null).body());request.header(value.path("headerName").asText(),value.path("token").asText());}
        if(type!=null)request.header("Content-Type",type);
        return browser.send(request.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
    }
    HttpResponse<String> post(String url,String body)throws Exception{return request("POST",url,body,true,"application/json");}
    void login(String role)throws Exception{assertEquals(200,request("POST","/api/v1/auth/login","username=reconnect-"+role+"&password=reconnect-"+role+"-password",true,"application/x-www-form-urlencoded").statusCode());}
    String ticket()throws Exception{
        var issued=post(path,"{}");assertEquals(200,issued.statusCode());assertTrue(issued.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
        JsonNode body=json.readTree(issued.body());assertEquals(43,body.path("ticket").asText().length());assertTrue(body.hasNonNull("expiresAt"));return body.path("ticket").asText();
    }
    String completion(String ticket)throws Exception{return json.writeValueAsString(Map.of("ticket",ticket,"token","synthetic-candidate-token"));}
    @Test void routesRequireOwnerAndFreshCsrfBeforeIssuingOrUsingTicket()throws Exception{
        assertEquals(401,request("GET",source,null,false,null).statusCode());login("admin");
        assertEquals(403,post(path,"{}").statusCode());assertEquals(403,post(path+"/complete",completion("a".repeat(43))).statusCode());
        post("/api/v1/auth/logout","{}");login("owner");
        assertEquals(403,request("POST",path,"{}",false,"application/json").statusCode());String ticket=ticket();
        assertEquals(403,request("POST",path+"/complete",completion(ticket),false,"application/json").statusCode());
        assertEquals(200,post(path+"/complete",completion(ticket)).statusCode());assertEquals(1,credentials.get());
    }
    @Test void wrongSessionCannotConsumeTicketAndReplayCannotForwardCredential()throws Exception{
        login("owner");HttpClient first=browser;String ticket=ticket();
        browser=newBrowser();login("owner");
        var wrong=post(path+"/complete",completion(ticket));assertEquals(400,wrong.statusCode());assertTrue(wrong.body().contains("BROWSER_RECONNECT_INVALID"));assertEquals(0,credentials.get());
        browser=first;var accepted=post(path+"/complete",completion(ticket));assertEquals(200,accepted.statusCode());
        assertFalse(accepted.body().contains("never-return-this-secret"));assertFalse(accepted.body().contains("synthetic-candidate-token"));assertFalse(accepted.body().contains(ticket));
        assertTrue(json.readTree(accepted.body()).path("browserReconnectAvailable").asBoolean());
        assertEquals(400,post(path+"/complete",completion(ticket)).statusCode());assertEquals(1,credentials.get());
    }
    @Test void demoAndMissingEndpointRefuseTicketsAndChangedDestinationRefusesCompletion()throws Exception{
        login("owner");assertTrue(json.readTree(request("GET",source,null,false,null).body()).path("browserReconnectAvailable").asBoolean());
        String ticket=ticket();demo=true;
        assertFalse(json.readTree(request("GET",source,null,false,null).body()).path("browserReconnectAvailable").asBoolean());
        assertEquals(409,post(path,"{}").statusCode());assertEquals(409,post(path+"/complete",completion(ticket)).statusCode());assertEquals(0,credentials.get());
        demo=false;endpoint=false;assertEquals(409,post(path,"{}").statusCode());assertEquals(0,credentials.get());
    }
}
