package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.*;
import static org.junit.jupiter.api.Assertions.*;

/** H2 + real HTTP connector fixture. This does not claim live Manheim access. */
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
 "spring.datasource.url=jdbc:h2:mem:manheim_core;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
 "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver",
 "AUTO1_BOOTSTRAP_USERNAME=fixture-owner","AUTO1_BOOTSTRAP_PASSWORD=fixture-owner-password",
 "MANHEIM_SERVICE_KEY=fixture-service-key-long-enough-for-local-tests",
 "MANHEIM_ALLOW_INSECURE_INTERNAL=true","MANHEIM_POLL_INITIAL_DELAY_MS=3600000",
 "MANHEIM_POLL_MAX_BATCHES=3","MANHEIM_POLL_BUDGET_MS=10000",
 "spring.session.jdbc.cleanup-cron=-"
})
@ActiveProfiles("database")
class ManheimIntegrationTest {
    static final HttpServer fixture;
    static volatile String feed="{\"items\":[],\"nextCursor\":0}";
    static volatile String submittedToken="";
    static volatile boolean fixtureFailure=false;
    static volatile Map<Long,String> cursorFeeds=null;
    static volatile Runnable beforeFeed=null;
    static final List<Long> requestedCursors=new CopyOnWriteArrayList<>();
    static {
        if(System.getProperty("os.name").startsWith("Windows"))
            System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+UUID.randomUUID()).toString());
        try{
            fixture=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
            fixture.createContext("/internal/v1/manheim/",exchange->{
                String path=exchange.getRequestURI().getPath(),reply;
                int status=200;
                if(!"fixture-service-key-long-enough-for-local-tests".equals(exchange.getRequestHeaders().getFirst("X-Service-Key"))){status=401;reply="{}";}
                else if(fixtureFailure){status=500;reply="{\"message\":\"secret-upstream-error\"}";}
                else if(path.endsWith("/changes")){
                    long after=Long.parseLong(exchange.getRequestURI().getQuery().split("&")[0].substring("after=".length()));
                    requestedCursors.add(after);Runnable hook=beforeFeed;beforeFeed=null;if(hook!=null)hook.run();
                    reply=cursorFeeds==null?feed:cursorFeeds.getOrDefault(after,"{\"items\":[],\"nextCursor\":"+after+"}");
                }
                else if(path.endsWith("/runs"))reply="{\"items\":[],\"nextCursor\":null}";
                else{
                    if(path.endsWith("/credential"))submittedToken=new ObjectMapper().readTree(exchange.getRequestBody()).path("token").asText();
                    reply="{\"state\":\"READY\",\"credentialConfigured\":true,\"credentialVersion\":1,\"lastValidatedAt\":\"2026-11-05T10:00:00Z\",\"endpointConfigured\":true,\"lastRun\":null,\"token\":\"secret-that-must-not-leak\"}";
                }
                byte[] bytes=reply.getBytes(StandardCharsets.UTF_8);exchange.getResponseHeaders().set("Content-Type","application/json");
                exchange.sendResponseHeaders(status,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
            });fixture.start();
        }catch(Exception ex){throw new ExceptionInInitializerError(ex);}
    }
    @DynamicPropertySource static void properties(DynamicPropertyRegistry registry){registry.add("MANHEIM_CONNECTOR_URL",()->"http://127.0.0.1:"+fixture.getAddress().getPort());}
    @AfterAll static void stop(){fixture.stop(0);}
    @LocalServerPort int port;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    @Autowired PasswordEncoder passwords;
    @Autowired SourceInventoryService inventory;
    @Autowired ListingService listings;
    HttpClient browser;
    @BeforeEach void before(){
        fixtureFailure=false;submittedToken="";cursorFeeds=null;beforeFeed=null;requestedCursors.clear();
        db.update("DELETE FROM audit_log");db.update("DELETE FROM public_listing");db.update("DELETE FROM source_projection");
        db.update("DELETE FROM event_inbox");db.update("UPDATE connector_cursor SET last_sequence=0 WHERE source='manheim'");
        browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username='fixture-analyst'",Long.class)==0)
            db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,'ANALYST')",UUID.randomUUID().toString(),"fixture-analyst",passwords.encode("fixture-analyst-password"));
    }
    @Test void historyRequiresSessionAllowsReadRolesAndCannotStartImports()throws Exception{
        String path="/api/v1/admin/sources/manheim/runs";
        assertEquals(401,get(path).statusCode());
        for(String role:List.of("owner","admin","manager","analyst")){
            if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username=?",Long.class,"fixture-"+role)==0)
                db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,?)",fresh(),"fixture-"+role,passwords.encode("fixture-"+role+"-password"),role.toUpperCase(Locale.ROOT));
            browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();login(role);
            var response=get(path+"?limit=20");assertEquals(200,response.statusCode());
            assertEquals("no-store",response.headers().firstValue("Cache-Control").orElse(""));
            assertTrue(json.readTree(response.body()).path("items").isEmpty());
            assertEquals(400,get(path+"?limit=101").statusCode());
            assertEquals(403,post(path,"{}").statusCode());
        }
        fixtureFailure=true;assertEquals(503,get(path).statusCode());
    }
    HttpResponse<String> request(String method,String path,String body,boolean csrf,String type)throws Exception{
        HttpRequest.Builder builder=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
        if(csrf){JsonNode token=json.readTree(request("GET","/api/v1/auth/csrf",null,false,null).body());builder.header(token.path("headerName").asText(),token.path("token").asText());}
        if(type!=null)builder.header("Content-Type",type);
        return browser.send(builder.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
    }
    HttpResponse<String> get(String path)throws Exception{return request("GET",path,null,false,null);}
    HttpResponse<String> post(String path,String body)throws Exception{return request("POST",path,body,true,"application/json");}
    void login(String role)throws Exception{assertEquals(200,request("POST","/api/v1/auth/login","username=fixture-"+role+"&password=fixture-"+role+"-password",true,"application/x-www-form-urlencoded").statusCode());}
    ObjectNode event(long sequence,String eventId,String sourceId,long revision,String title){
        ObjectNode item=json.createObjectNode();item.put("sequence",sequence).put("eventId",eventId).put("sourceId",sourceId).put("revision",revision);
        ObjectNode data=item.putObject("data");data.put("externalListingId","LOT-"+sourceId).put("title",title).put("make","Toyota").put("model","Camry")
          .put("year",2022).put("price","12000.50").put("currency","USD").put("mileageKm",5000).put("fuelType","Petrol").put("transmission","Automatic")
          .put("location","US").put("description","Synthetic fixture").putNull("imageUrl").put("sourceState","ACTIVE");
        return item;
    }
    void supply(long cursor,ObjectNode... events){ObjectNode page=json.createObjectNode();ArrayNode items=page.putArray("items");for(ObjectNode event:events)items.add(event);page.put("nextCursor",cursor);feed=page.toString();}
    String fresh(){return UUID.randomUUID().toString();}
    @Test void tokenProxyRequiresOwnerAndCsrfAndNeverReturnsSecrets()throws Exception{
        assertEquals(401,get("/api/v1/admin/sources/manheim").statusCode());
        login("analyst");
        assertEquals(200,get("/api/v1/admin/source-listings").statusCode());
        assertEquals(403,request("PUT","/api/v1/admin/sources/manheim/credential","{\"token\":\"candidate-secret\"}",true,"application/json").statusCode());
        post("/api/v1/auth/logout","");login("owner");
        assertEquals(403,request("PUT","/api/v1/admin/sources/manheim/credential","{\"token\":\"candidate-secret\"}",false,"application/json").statusCode());
        var result=request("PUT","/api/v1/admin/sources/manheim/credential","{\"token\":\"candidate-secret\"}",true,"application/json");
        assertEquals(200,result.statusCode());assertEquals("candidate-secret",submittedToken);
        assertFalse(result.body().contains("secret"));assertFalse(result.body().contains("\"token\""));
    }
    @Test void inventoryRequiresExplicitPublicationAndPublicationIsUnique()throws Exception{
        String id=fresh();supply(1,event(1,fresh(),id,1,"Source vehicle"));inventory.pullOnce();
        assertEquals(0,listings.catalog().total());assertEquals(1,inventory.list(0,20,"","manheim").total());
        login("owner");
        assertEquals(409,post("/api/v1/admin/source-listings/"+id+"/publish","{\"revision\":2}").statusCode());
        JsonNode published=json.readTree(post("/api/v1/admin/source-listings/"+id+"/publish","{\"revision\":1}").body());
        assertEquals("PUBLISHED",published.path("status").asText());assertEquals(1,listings.catalog().total());
        JsonNode repeated=json.readTree(post("/api/v1/admin/source-listings/"+id+"/publish","{\"revision\":1}").body());
        assertEquals(published.path("id").asText(),repeated.path("id").asText());
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM public_listing",Long.class));
    }
    @Test void sourceUpdatesPreserveDealerEditsAndDeletedSuppression()throws Exception{
        String id=fresh();supply(1,event(1,fresh(),id,1,"Original"));inventory.pullOnce();
        var p=inventory.publish(id,1L,"fixture-owner");
        supply(2,event(2,fresh(),id,2,"Source changed"));inventory.pullOnce();p=listings.get(p.id());assertEquals("Source changed",p.title());
        p=listings.update(p.id(),new ListingService.Input("Dealer override",p.make(),p.model(),p.year(),p.price(),p.currency(),p.mileageKm(),p.fuelType(),p.transmission(),p.location(),p.description(),p.imageUrl(),p.revision()),"fixture-owner");
        supply(3,event(3,fresh(),id,3,"Another source change"));inventory.pullOnce();assertEquals("Dealer override",listings.get(p.id()).title());
        p=listings.transition(p.id(),"delete",p.revision(),"fixture-owner");
        supply(4,event(4,fresh(),id,4,"Source reimport"));inventory.pullOnce();
        assertEquals("DELETED",listings.get(p.id()).status());assertTrue(db.queryForObject("SELECT suppressed FROM public_listing WHERE id=?",Boolean.class,p.id()));
        assertThrows(ApiProblem.class,()->inventory.publish(id,4L,"fixture-owner"));
        assertEquals(0,listings.catalog().total());
    }
    @Test void staleDuplicateAndMalformedFeedsDoNotCorruptProjection(){
        String id=fresh(),eventId=fresh();supply(1,event(1,eventId,id,2,"Latest"));inventory.pullOnce();
        supply(3,event(2,eventId,id,3,"Duplicate"),event(3,fresh(),id,1,"Stale"));inventory.pullOnce();
        assertEquals("Latest",inventory.get(id).title());assertEquals(2,inventory.get(id).revision());
        ObjectNode bad=event(5,fresh(),fresh(),1,"Bad");bad.withObject("/data").put("imageUrl","javascript:bad");
        supply(5,event(4,fresh(),fresh(),1,"Must rollback"),bad);
        assertThrows(ApiProblem.class,()->inventory.pullOnce());
        assertEquals(1,inventory.list(0,20,"","manheim").total());
        assertEquals(3,db.queryForObject("SELECT last_sequence FROM connector_cursor WHERE source='manheim'",Long.class));
        for(String field:List.of("sequence","revision")){
            ObjectNode fractional=event(4,fresh(),id,3,"Invalid fractional metadata");fractional.put(field,4.5);
            supply(4,fractional);assertThrows(ApiProblem.class,()->inventory.pullOnce());
        }
        ObjectNode fractionalCursor=json.createObjectNode();fractionalCursor.putArray("items");fractionalCursor.put("nextCursor",3.5);
        feed=fractionalCursor.toString();assertThrows(ApiProblem.class,()->inventory.pullOnce());
        assertEquals(3,db.queryForObject("SELECT last_sequence FROM connector_cursor WHERE source='manheim'",Long.class));
    }
    @Test void unavailableConnectorDoesNotRemoveOrExposeRawErrors()throws Exception{
        String id=fresh();supply(1,event(1,fresh(),id,1,"Existing"));inventory.pullOnce();fixtureFailure=true;
        assertThrows(ApiProblem.class,()->inventory.pullOnce());assertEquals(1,inventory.list(0,20,"","manheim").total());
        login("owner");var result=get("/api/v1/admin/sources/manheim");assertEquals(503,result.statusCode());assertFalse(result.body().contains("secret-upstream-error"));
    }
    ObjectNode batch(long after,int count){
        ObjectNode page=json.createObjectNode();var items=page.putArray("items");
        for(int i=1;i<=count;i++)items.add(event(after+i,fresh(),fresh(),1,"Catch-up "+(after+i)));
        page.put("nextCursor",after+count);return page;
    }
    @Test void catchUpDrainsFullPagesAndStopsAtShortOrEmptyPage(){
        cursorFeeds=Map.of(0L,batch(0,100).toString(),100L,batch(100,100).toString(),200L,batch(200,17).toString());
        assertEquals(3,inventory.drainAvailable(()->0L));assertEquals(List.of(0L,100L,200L),requestedCursors);
        assertEquals(217,inventory.list(0,20,"","manheim").total());assertEquals(0,listings.catalog().total());
        requestedCursors.clear();assertEquals(1,inventory.drainAvailable(()->0L));assertEquals(List.of(217L),requestedCursors);
        assertEquals(217,db.queryForObject("SELECT last_sequence FROM connector_cursor WHERE source='manheim'",Long.class));
    }
    @Test void catchUpYieldsAtBatchCapAndTimeBudgetThenResumesFromCommittedCursor(){
        cursorFeeds=Map.of(0L,batch(0,100).toString(),100L,batch(100,100).toString(),200L,batch(200,100).toString(),300L,batch(300,100).toString(),400L,batch(400,2).toString());
        assertEquals(3,inventory.drainAvailable(()->0L));assertEquals(List.of(0L,100L,200L),requestedCursors);
        requestedCursors.clear();AtomicInteger reads=new AtomicInteger();
        assertEquals(1,inventory.drainAvailable(()->reads.getAndIncrement()<2?0L:10_000_000_000L));assertEquals(List.of(300L),requestedCursors);
        requestedCursors.clear();assertEquals(1,inventory.drainAvailable(()->0L));assertEquals(List.of(400L),requestedCursors);
        assertEquals(402,inventory.list(0,20,"","manheim").total());
    }
    @Test void malformedLaterBatchRollsBackOnlyThatBatchAndDoesNotBusyLoopOrRemove(){
        ObjectNode first=batch(0,100),second=batch(100,2);
        second.withArray("items").get(1).withObject("/data").put("imageUrl","javascript:bad");
        cursorFeeds=Map.of(0L,first.toString(),100L,second.toString());
        assertThrows(ApiProblem.class,()->inventory.drainAvailable(()->0L));assertEquals(List.of(0L,100L),requestedCursors);
        assertEquals(100,inventory.list(0,20,"","manheim").total());assertEquals(100,db.queryForObject("SELECT last_sequence FROM connector_cursor WHERE source='manheim'",Long.class));
        String id=first.path("items").get(0).path("sourceId").asText();inventory.visibility(id,1L,1L,true,"fixture-owner");
        ObjectNode updated=batch(100,1);updated.withArray("items").set(0,event(101,fresh(),id,2,"Updated excluded vehicle"));
        cursorFeeds=Map.of(100L,updated.toString());inventory.poll();assertEquals("READY",inventory.pollState());assertTrue(inventory.get(id).excluded());
        fixtureFailure=true;inventory.poll();assertEquals("ERROR",inventory.pollState());assertEquals(99,inventory.list(0,20,"","manheim").total());
        assertEquals(100,inventory.list(0,20,"","manheim","","",null,null,"all").total());
    }
    @Test void repeatedOrConcurrentlyAdvancedCursorStopsWithoutRepeatedFetch(){
        ObjectNode first=batch(0,100);cursorFeeds=Map.of(0L,first.toString(),100L,batch(100,100).toString());
        // Another replica commits this fetched page before this poll acquires the cursor lock.
        beforeFeed=()->assertTrue(inventory.applyPage(first,0));
        assertEquals(1,inventory.drainAvailable(()->0L));assertEquals(List.of(0L),requestedCursors);
        assertEquals(100,inventory.list(0,20,"","manheim").total());
        requestedCursors.clear();cursorFeeds=Map.of(100L,first.toString());
        assertThrows(ApiProblem.class,()->inventory.drainAvailable(()->0L));assertEquals(List.of(100L),requestedCursors);
        assertEquals(100,db.queryForObject("SELECT last_sequence FROM connector_cursor WHERE source='manheim'",Long.class));
    }
    @Test void startupYearBackfillOnlyRepairsMissingIndexes()throws Exception{
        String missing=fresh(),existing=fresh(),unknown=fresh();
        ObjectNode noYear=event(3,fresh(),unknown,1,"Unknown year");noYear.withObject("/data").putNull("year");
        supply(3,event(1,fresh(),missing,1,"Missing index"),event(2,fresh(),existing,1,"Existing index"),noYear);inventory.pullOnce();
        db.update("UPDATE source_projection SET inventory_year=NULL WHERE id=?",missing);
        db.update("UPDATE source_projection SET inventory_year=2020 WHERE id=?",existing);
        inventory.indexExistingSourceYears().run(null);
        assertEquals(2022,db.queryForObject("SELECT inventory_year FROM source_projection WHERE id=?",Integer.class,missing));
        assertEquals(2020,db.queryForObject("SELECT inventory_year FROM source_projection WHERE id=?",Integer.class,existing));
        assertNull(db.queryForObject("SELECT inventory_year FROM source_projection WHERE id=?",Integer.class,unknown));
    }
}
