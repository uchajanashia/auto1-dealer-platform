package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.BiFunction;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.transaction.PlatformTransactionManager;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest @AutoConfigureMockMvc @ActiveProfiles({"database","fixture"})
class ManheimWorkflowTest {
    static final String SERVICE="fixture-service-key-longer-than-thirty-two";
    static final String TOKEN="synthetic-fixture-token";
    static final ObjectMapper JSON=new ObjectMapper();
    static final AtomicInteger requests=new AtomicInteger(), upstreamStatus=new AtomicInteger(200);
    static final AtomicInteger loginRequests=new AtomicInteger();
    static volatile String titleMake="Toyota";
    static volatile String paginationMode="normal";
    static volatile String authHeader;
    static final HttpServer upstream;
    static {
        if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+UUID.randomUUID()).toString());
        try{
            upstream=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
            upstream.createContext("/searches/execute/id/",exchange->{
                requests.incrementAndGet();
                int code=upstreamStatus.get();
                if(!("Bearer "+TOKEN).equals(exchange.getRequestHeaders().getFirst("Authorization")))code=401;
                JsonNode body=JSON.readTree(exchange.getRequestBody());
                int start=body.path("start").asInt(),limit=body.path("limit").asInt();
                List<Object> records=new ArrayList<>();
                for(int index=start;index<Math.min(3,start+limit);index++){
                    Map<String,Object> row=new LinkedHashMap<>();
                    int identity="repeat".equals(paginationMode)&&start>0?index-start:"duplicate".equals(paginationMode)?0:index;
                    row.put("id","OVE.FIXTURE."+identity);row.put("year","2022");row.put("make",titleMake);row.put("models",List.of("Camry"));
                    row.put("buyNowPrice",15000+index);row.put("odometer",100);row.put("odometerUnits","miles");
                    row.put("engineFuelType","Gasoline");row.put("transmission","Automatic");row.put("images",List.of());
                    records.add(row);
                }
                boolean shrinking="shrinking".equals(paginationMode)&&start>0;
                if(shrinking)records.clear();
                byte[] result=JSON.writeValueAsBytes(Map.of("items",records,"totalCount",shrinking?2:3));
                exchange.getResponseHeaders().set("Content-Type","application/json");
                if(authHeader!=null)exchange.getResponseHeaders().set("WWW-Authenticate",authHeader);
                exchange.sendResponseHeaders(code,result.length);exchange.getResponseBody().write(result);exchange.close();
            });
            upstream.createContext("/oauth2/token.oauth2",exchange->{
                loginRequests.incrementAndGet();
                Map<String,String> form=new HashMap<>();
                for(String pair:new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8).split("&")){
                    String[] parts=pair.split("=",2);form.put(URLDecoder.decode(parts[0],StandardCharsets.UTF_8),URLDecoder.decode(parts.length>1?parts[1]:"",StandardCharsets.UTF_8));
                }
                boolean authorized=("Basic "+Base64.getEncoder().encodeToString("fixture-client:fixture-secret".getBytes(StandardCharsets.UTF_8))).equals(exchange.getRequestHeaders().getFirst("Authorization"));
                boolean valid="password".equals(form.get("grant_type"))&&"fixture-owner".equals(form.get("username"))&&"fixture-password".equals(form.get("password"));
                byte[] result=JSON.writeValueAsBytes(!authorized?Map.of("error","invalid_client"):valid?Map.of("access_token",TOKEN,"token_type","bearer","expires_in",3600):Map.of("error","invalid_grant"));
                exchange.getResponseHeaders().set("Content-Type","application/json");
                exchange.sendResponseHeaders(authorized&&valid?200:400,result.length);exchange.getResponseBody().write(result);exchange.close();
            });upstream.start();
        }catch(Exception e){throw new ExceptionInInitializerError(e);}
    }
    @DynamicPropertySource static void properties(DynamicPropertyRegistry props){
        props.add("DATABASE_URL",()->"jdbc:h2:mem:manheim;MODE=MySQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE");
        props.add("DATABASE_USERNAME",()->"sa");props.add("DATABASE_PASSWORD",()->"");
        props.add("MANHEIM_SERVICE_KEY",()->SERVICE);
        props.add("MANHEIM_TOKEN_KEY_BASE64",()->Base64.getEncoder().encodeToString(new byte[32]));
        props.add("MANHEIM_SEARCH_ID",()->"00000000-0000-0000-0000-000000000001");
        props.add("MANHEIM_API_BASE_URL",()->"http://127.0.0.1:"+upstream.getAddress().getPort());
        props.add("MANHEIM_PAGE_SIZE",()->"2");
        props.add("MANHEIM_OAUTH_CLIENT_ID",()->"fixture-client");props.add("MANHEIM_OAUTH_CLIENT_SECRET",()->"fixture-secret");
        props.add("MANHEIM_SCHEDULE_INITIAL_DELAY_MS",()->"3600000");
    }
    @Autowired MockMvc mvc;@Autowired JdbcTemplate db;@Autowired ManheimService service;@Autowired TokenCipher cipher;
    @Autowired ManheimClient normalizer;@Autowired ManheimLoginClient login;@Autowired PlatformTransactionManager transactions;
    @BeforeEach void reset(){
        db.update("DELETE FROM source_change");db.update("DELETE FROM source_listing");db.update("DELETE FROM sync_run");db.update("DELETE FROM manheim_account_binding");
        db.update("UPDATE manheim_control SET state='UNCONFIGURED',credential_ciphertext=NULL,credential_version=0,last_validated_at=NULL,auth_expires_at=NULL,schedule_enabled=FALSE,interval_minutes=15,next_run_at=NULL");
        requests.set(0);loginRequests.set(0);upstreamStatus.set(200);titleMake="Toyota";authHeader=null;paginationMode="normal";
    }
    @AfterAll static void shutdown(){upstream.stop(0);}
    private void historyRow(String id,String scope,String time,String state){
        db.update("INSERT INTO sync_run(id,account_scope,scope_version,state,started_at,seen,stored_count,error_code,checkpoint) VALUES(?,?,1,?,?,251,200,?,?)",
            id,scope,state,java.sql.Timestamp.from(java.time.Instant.parse(time)),state.equals("PARTIAL")?"INCOMPLETE_RESPONSE":null,"{\"token\":\"private-checkpoint\"}");
    }
    @Test void historyPaginatesEqualMicrosecondTimesWithoutSkippingOrRepeatingWhenNewRunsArrive(){
        String a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
        String time="2026-11-06T12:00:00.123456Z";
        historyRow(a,"default",time,"COMPLETED");historyRow(b,"default",time,"PARTIAL");historyRow(c,"default",time,"FAILED");
        historyRow(UUID.randomUUID().toString(),"another-account","2026-11-06T13:00:00Z","COMPLETED");
        var first=service.history(2,"");assertEquals(List.of(c,b),first.items().stream().map(ManheimService.Run::id).toList());assertNotNull(first.nextCursor());
        String newer=UUID.randomUUID().toString();historyRow(newer,"default","2026-11-06T14:00:00Z","RUNNING");
        var older=service.history(2,first.nextCursor());assertEquals(List.of(a),older.items().stream().map(ManheimService.Run::id).toList());assertNull(older.nextCursor());
        assertEquals(newer,service.history(2,"").items().getFirst().id());
        assertEquals("INCOMPLETE_RESPONSE",first.items().get(1).errorCode());assertEquals(251,first.items().get(1).seen());
        assertEquals(0,requests.get(),"History never contacts the provider");
    }
    @Test void historyIsPrivateBoundedAndExcludesRawCheckpointData()throws Exception{
        assertTrue(service.history(20,"").items().isEmpty());assertNull(service.history(20,"").nextCursor());
        historyRow(UUID.randomUUID().toString(),"default","2026-11-06T12:00:00Z","PARTIAL");
        mvc.perform(get("/internal/v1/manheim/runs")).andExpect(status().isUnauthorized());
        String body=mvc.perform(get("/internal/v1/manheim/runs").header("X-Service-Key",SERVICE)).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control","no-store")).andExpect(jsonPath("$.items[0].state").value("PARTIAL")).andReturn().getResponse().getContentAsString();
        assertFalse(body.contains("private-checkpoint"));assertFalse(body.contains("checkpoint"));assertFalse(body.contains("account_scope"));
        for(String query:List.of("limit=0","limit=101","before=unsafe%26limit%3D999","before=YWJj"))mvc.perform(get("/internal/v1/manheim/runs?"+query).header("X-Service-Key",SERVICE)).andExpect(status().isBadRequest());
        assertEquals(0,requests.get());
    }
    @Test void statusDoesNotCallUpstreamAndServiceKeyRequired()throws Exception {
        mvc.perform(get("/internal/v1/manheim/status")).andExpect(status().isUnauthorized());
        mvc.perform(get("/internal/v1/manheim/status").header("X-Service-Key",SERVICE))
            .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("UNCONFIGURED")).andExpect(jsonPath("$.credentialConfigured").value(false));
        assertEquals(0,requests.get());
    }
    @Test void encryptedCandidateValidationPreservesActiveCredentialOnFailure()throws Exception{
        service.credential(TOKEN);
        String encrypted=db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class);
        assertFalse(encrypted.contains(TOKEN));assertEquals(TOKEN,cipher.decrypt(encrypted));
        assertNotEquals(encrypted,cipher.encrypt(TOKEN));
        mvc.perform(post("/internal/v1/manheim/credential").header("X-Service-Key",SERVICE).contentType("application/json").content("{\"token\":\"invalid-fixture-token\"}"))
            .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("AUTH_REQUIRED"));
        assertEquals(encrypted,db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class));
        assertEquals(1L,service.status().credentialVersion());assertEquals("READY",service.status().state());
        String response=mvc.perform(get("/internal/v1/manheim/status").header("X-Service-Key",SERVICE)).andReturn().getResponse().getContentAsString();
        assertFalse(response.contains(TOKEN));assertFalse(response.contains(encrypted));
    }
    @Test void paginationPersistsOrderedChangesAndDuplicatesAreNoOp()throws Exception{
        service.credential(TOKEN);
        var first=await(service.start().id());assertEquals("COMPLETED",first.state());assertEquals(3,first.stored());assertEquals(3,first.seen());
        var changes=service.changes(0,100);assertEquals(3,changes.items().size());
        assertEquals(161,changes.items().get(0).data().path("mileageKm").asInt());
        assertEquals("15000.00",changes.items().get(0).data().path("price").asText());
        long cursor=changes.nextCursor();
        assertEquals(0,await(service.start().id()).stored());assertTrue(service.changes(cursor,100).items().isEmpty());
        titleMake="Honda";
        assertEquals(3,await(service.start().id()).stored());
        var changed=service.changes(cursor,100);assertEquals(3,changed.items().size());assertEquals(2,changed.items().get(0).revision());
        assertEquals(changes.items().get(0).sourceId(),changed.items().get(0).sourceId());
    }
    @Test void repeatedPageAtReportedEndRemainsPartialInsteadOfCountingDuplicatesAsComplete()throws Exception{
        service.credential(TOKEN);paginationMode="repeat";
        var result=await(service.start().id());
        assertEquals("PARTIAL",result.state());assertEquals("INCOMPLETE_RESPONSE",result.errorCode());
        assertEquals(3,result.seen());assertEquals(2,result.stored());
        assertEquals(2L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
        assertEquals(2,service.changes(0,100).items().size());
    }
    @Test void duplicateWithinPageKeepsFirstNovelRecordAndReportsShortfallAtEnd()throws Exception{
        service.credential(TOKEN);paginationMode="duplicate";
        var result=await(service.start().id());
        assertEquals("PARTIAL",result.state());assertEquals("INCOMPLETE_RESPONSE",result.errorCode());assertEquals(3,result.seen());assertEquals(1,result.stored());
        assertEquals(1L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
    }
    @Test void shrinkingTotalCannotTurnMissingTailIntoSuccessfulCompletion()throws Exception{
        service.credential(TOKEN);paginationMode="shrinking";
        var result=await(service.start().id());
        assertEquals("PARTIAL",result.state());assertEquals("INCOMPLETE_RESPONSE",result.errorCode());
        assertEquals(2,result.seen());assertEquals(2L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
        assertFalse(db.queryForObject("SELECT complete_snapshot FROM sync_run WHERE id=?",Boolean.class,result.id()));
    }
    @Test void connectionDiagnosticsAreSanitizedTransientAndDoNotReplaceCredentials()throws Exception{
        service.credential(TOKEN);
        var validated=service.status().lastConnectionAttempt();
        assertEquals("VALIDATED",validated.outcome());assertEquals(200,validated.upstreamStatus());assertNull(validated.errorCode());
        String encrypted=db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class);
        upstreamStatus.set(401);authHeader="Bearer realm=\"private\", error=\"invalid_token\", error_description=\"do-not-expose-description\"";
        assertEquals("AUTH_REQUIRED",assertThrows(ConnectorProblem.class,()->service.credential("rejected-synthetic-candidate")).code);
        var rejected=service.status().lastConnectionAttempt();
        assertEquals("REJECTED",rejected.outcome());assertEquals("AUTH_REQUIRED",rejected.errorCode());assertEquals(401,rejected.upstreamStatus());
        assertEquals("invalid_token",rejected.upstreamAuthError());assertFalse(rejected.attemptedAt().isBefore(validated.attemptedAt()));
        assertEquals(encrypted,db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class));assertEquals(1L,service.status().credentialVersion());
        String response=mvc.perform(get("/internal/v1/manheim/status").header("X-Service-Key",SERVICE)).andReturn().getResponse().getContentAsString();
        assertFalse(response.contains("do-not-expose"));assertFalse(response.contains("rejected-synthetic"));assertFalse(response.contains(encrypted));
        // Import failures have their own durable run diagnostics and must not overwrite connection attempts.
        await(service.start().id());assertEquals(rejected,service.status().lastConnectionAttempt());
        upstreamStatus.set(403);authHeader="Bearer error=\"unknown-sensitive-error\"";
        assertThrows(ConnectorProblem.class,()->service.connect("fixture-owner","fixture-password"));
        assertEquals("PERMISSION_DENIED",service.status().lastConnectionAttempt().errorCode());
        assertEquals(403,service.status().lastConnectionAttempt().upstreamStatus());assertNull(service.status().lastConnectionAttempt().upstreamAuthError());
        assertEquals(encrypted,db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class));
        upstreamStatus.set(200);service.credential(TOKEN);assertEquals("VALIDATED",service.status().lastConnectionAttempt().outcome());
    }
    @Test void authenticationFailureNeverDeletesInventory()throws Exception{
        service.credential(TOKEN);await(service.start().id());
        upstreamStatus.set(401);var failed=await(service.start().id());
        assertEquals("AUTH_REQUIRED",failed.state());assertEquals("AUTH_REQUIRED",service.status().state());
        assertEquals(3L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
        assertEquals(3,service.changes(0,100).items().size());
        assertThrows(ConnectorProblem.class,()->service.start());
        upstreamStatus.set(200);service.credential(TOKEN);assertEquals("COMPLETED",await(service.start().id()).state());
    }
    @Test void failedRequestCanRetryAndSuccessRestoresReady()throws Exception{
        service.credential(TOKEN);
        upstreamStatus.set(503);assertEquals("FAILED",await(service.start().id()).state());
        assertEquals("ERROR",service.status().state());
        upstreamStatus.set(200);assertEquals("COMPLETED",await(service.start().id()).state());
        assertEquals("READY",service.status().state());
    }
    @Test void invalidInputsAndPagingRejected()throws Exception{
        assertThrows(ConnectorProblem.class,()->service.credential("bad token"));
        assertThrows(ConnectorProblem.class,()->service.changes(-1,100));
        assertThrows(ConnectorProblem.class,()->service.changes(0,501));
    }
    @Test void passwordLoginStoresOnlyValidatedEncryptedAccessAndPreservesOnFailure()throws Exception{
        mvc.perform(post("/internal/v1/manheim/connect").header("X-Service-Key",SERVICE).contentType("application/json")
            .content("{\"username\":\"fixture-owner\",\"password\":\"fixture-password\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.loginAvailable").value(true)).andExpect(jsonPath("$.loginMode").value("PASSWORD"))
            .andExpect(jsonPath("$.demoMode").value(true)).andExpect(jsonPath("$.connected").value(true)).andExpect(jsonPath("$.authExpiresAt").isNotEmpty());
        assertEquals(1,loginRequests.get());assertEquals(1,requests.get());
        String encrypted=db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class);
        assertEquals(TOKEN,cipher.decrypt(encrypted));
        assertEquals("LOGIN_FAILED",assertThrows(ConnectorProblem.class,()->service.connect("fixture-owner","wrong")).code);
        assertEquals(encrypted,db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class));
        upstreamStatus.set(403);
        assertEquals("PERMISSION_DENIED",assertThrows(ConnectorProblem.class,()->service.connect("fixture-owner","fixture-password")).code);
        assertEquals(1L,service.status().credentialVersion());assertTrue(service.status().connected());
        String result=mvc.perform(get("/internal/v1/manheim/status").header("X-Service-Key",SERVICE)).andReturn().getResponse().getContentAsString();
        assertFalse(result.contains("fixture-password"));assertFalse(result.contains(TOKEN));assertFalse(result.contains("fixture-secret"));
    }
    @Test void persistedScheduleRunsWhenDueAndDisconnectPreservesInventory()throws Exception{
        service.connect("fixture-owner","fixture-password");
        assertEquals("INVALID_SCHEDULE",assertThrows(ConnectorProblem.class,()->service.schedule(true,4)).code);
        service.schedule(true,5);service.scheduledTick();
        assertEquals(0L,db.queryForObject("SELECT COUNT(*) FROM sync_run",Long.class));
        db.update("UPDATE manheim_control SET next_run_at=? WHERE id=1",java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(1)));
        service.scheduledTick();
        assertEquals("COMPLETED",await(service.status().lastRun().id()).state());
        service.scheduledTick();assertEquals(1L,db.queryForObject("SELECT COUNT(*) FROM sync_run",Long.class));
        assertTrue(service.status().schedule().nextRunAt().isAfter(java.time.Instant.now()));
        var disconnected=service.disconnect();assertFalse(disconnected.connected());assertFalse(disconnected.schedule().enabled());
        assertNull(db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class));
        service.scheduledTick();assertEquals(1L,db.queryForObject("SELECT COUNT(*) FROM sync_run",Long.class));
        assertEquals(3L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
        assertEquals("CREDENTIAL_REQUIRED",assertThrows(ConnectorProblem.class,()->service.start()).code);
    }
    @Test void expiredConnectionPausesScheduleAndActiveRunProtectsDisconnect()throws Exception{
        service.connect("fixture-owner","fixture-password");service.schedule(true,5);
        String id=UUID.randomUUID().toString();
        db.update("INSERT INTO sync_run(id,account_scope,scope_version,state,started_at) VALUES(?,'default',1,'QUEUED',CURRENT_TIMESTAMP(6))",id);
        assertEquals("SYNC_BUSY",assertThrows(ConnectorProblem.class,()->service.disconnect()).code);
        assertEquals("SYNC_BUSY",assertThrows(ConnectorProblem.class,()->service.connect("fixture-owner","fixture-password")).code);
        db.update("DELETE FROM sync_run WHERE id=?",id);
        db.update("UPDATE manheim_control SET auth_expires_at=?,next_run_at=? WHERE id=1",java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(1)),java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(1)));
        assertEquals("AUTH_REQUIRED",service.status().state());assertFalse(service.status().connected());assertNull(service.status().schedule().nextRunAt());
        int oldRequests=requests.get();service.scheduledTick();assertEquals(oldRequests,requests.get());
        assertEquals(0L,db.queryForObject("SELECT COUNT(*) FROM sync_run",Long.class));
    }
    @Test void unreadableStoredCredentialRequiresReconnectInsteadOfRecurringFailure()throws Exception{
        service.connect("fixture-owner","fixture-password");service.schedule(true,5);
        db.update("UPDATE manheim_control SET credential_ciphertext='not-valid-encrypted-data' WHERE id=1");
        assertEquals("AUTH_REQUIRED",await(service.start().id()).state());
        assertFalse(service.status().connected());assertNull(service.status().schedule().nextRunAt());
        service.connect("fixture-owner","fixture-password");assertTrue(service.status().connected());
    }
    record Attempt(long offset,int size) {}
    ManheimService adaptive(int size,int pages,List<Attempt> calls,BiFunction<Long,Integer,ManheimClient.Page> response){
        return adaptive(size,pages,1,calls,response);
    }
    ManheimService adaptive(int size,int pages,int concurrency,List<Attempt> calls,BiFunction<Long,Integer,ManheimClient.Page> response){
        return adaptive(size,pages,concurrency,0,calls,response);
    }
    ManheimService adaptive(int size,int pages,int concurrency,int overlap,List<Attempt> calls,BiFunction<Long,Integer,ManheimClient.Page> response){
        ManheimClient client=mock(ManheimClient.class);when(client.configured()).thenReturn(true);
        when(client.fetch(anyString(),anyLong(),anyInt())).thenAnswer(invocation->{
            long start=invocation.getArgument(1);int limit=invocation.getArgument(2);calls.add(new Attempt(start,limit));return response.apply(start,limit);
        });
        when(client.normalize(any(JsonNode.class))).thenAnswer(invocation->normalizer.normalize(invocation.getArgument(0)));
        return new ManheimService(db,client,login,cipher,JSON,new MockEnvironment().withProperty("MANHEIM_PAGE_SIZE",""+size).withProperty("MANHEIM_MAX_PAGES",""+pages).withProperty("MANHEIM_FETCH_CONCURRENCY",""+concurrency).withProperty("MANHEIM_PAGE_OVERLAP",""+overlap),transactions);
    }
    ManheimClient.Page syntheticPage(long start,int size,int total){
        List<JsonNode> items=new ArrayList<>();
        for(long index=start;index<Math.min(total,start+size);index++){
            var item=JSON.createObjectNode();item.put("id","OVE.ADAPTIVE."+index).put("year",2022).put("make","Toyota").put("model","Camry");items.add(item);
        }
        return new ManheimClient.Page(items,total);
    }
    ManheimClient.Page identities(int total,long... ids){
        List<JsonNode> items=new ArrayList<>();for(long id:ids)items.addAll(syntheticPage(id,1,(int)id+1).items());
        return new ManheimClient.Page(items,total);
    }
    JsonNode checkpoint(String id)throws Exception{
        JsonNode value=JSON.readTree(db.queryForObject("SELECT checkpoint FROM sync_run WHERE id=?",String.class,id));return value.isTextual()?JSON.readTree(value.asText()):value;
    }
    @Test void fourConcurrentFetchesWaitForFirstPageAndCommitInOffsetOrder()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();AtomicInteger active=new AtomicInteger(),peak=new AtomicInteger();
        CountDownLatch wave=new CountDownLatch(4);
        var importer=adaptive(2,10,4,calls,(start,size)->{
            int current=active.incrementAndGet();peak.accumulateAndGet(current,Math::max);
            try{
                assertTrue(Thread.currentThread().getName().startsWith("manheim-fetch-"),"Even page zero uses the bounded fetch pool");
                if(start==0){assertEquals(1,current);assertEquals(1,calls.size());}
                else{
                    assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class),"First page must be committed before the wave starts");
                    wave.countDown();assertTrue(wave.await(2,TimeUnit.SECONDS),"Four fetches should execute concurrently");
                    if(start==2)Thread.sleep(100); // Later offsets finish first, but must never commit first.
                }
                return syntheticPage(start,size,10);
            }catch(InterruptedException interrupted){Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");}
            finally{active.decrementAndGet();}
        });
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(10,result.stored());assertEquals(4,peak.get());assertEquals(5,calls.size());
            assertEquals(java.util.stream.IntStream.range(0,10).mapToObj(i->"OVE.ADAPTIVE."+i).toList(),importer.changes(0,100).items().stream().map(item->item.data().path("externalListingId").asText()).toList());
        }finally{importer.stop();}
    }
    @Test void shortPageDiscardsSpeculativeTailAndRebuildsFromActualOffsetWithoutGaps()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(3,10,2,calls,(start,size)->syntheticPage(start,start==3?1:size,9));
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(9,result.seen());assertEquals(9,result.stored());
            assertEquals(List.of(0L,3L,4L,6L,7L),calls.stream().map(Attempt::offset).sorted().toList());
            assertEquals(java.util.stream.IntStream.range(0,9).mapToObj(i->"OVE.ADAPTIVE."+i).toList(),importer.changes(0,100).items().stream().map(item->item.data().path("externalListingId").asText()).toList());
            assertEquals(0,checkpoint(result.id()).path("duplicates").asInt());
        }finally{importer.stop();}
    }
    @Test void waveSizeFailureHalvesSameOffsetAndDiscardsTailWithoutConsumingCommitBudget()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(4,4,2,calls,(start,size)->{if(start==4&&size==4)throw new ConnectorProblem(422,"INVALID_RESPONSE_SIZE");return syntheticPage(start,size,10);});
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(10,result.stored());assertEquals(10,result.seen());
            assertEquals(Set.of(new Attempt(0,4),new Attempt(4,4),new Attempt(8,4),new Attempt(4,2),new Attempt(6,2),new Attempt(8,2)),new HashSet<>(calls));assertEquals(6,calls.size());
            assertEquals(java.util.stream.IntStream.range(0,10).mapToObj(i->"OVE.ADAPTIVE."+i).toList(),importer.changes(0,100).items().stream().map(item->item.data().path("externalListingId").asText()).toList());
            assertEquals(2,checkpoint(result.id()).path("pageSize").asInt());
        }finally{importer.stop();}
    }
    @Test void laterRateLimitCancelsSlowHeadAndDoesNotLaunchAnotherWave()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();CountDownLatch slowStarted=new CountDownLatch(1),cancelled=new CountDownLatch(1);
        var importer=adaptive(2,10,2,calls,(start,size)->{
            if(start==0)return syntheticPage(start,size,10);
            try{
                if(start==2){slowStarted.countDown();new CountDownLatch(1).await(3,TimeUnit.SECONDS);throw new AssertionError("Slow fetch should have been interrupted");}
                assertTrue(slowStarted.await(1,TimeUnit.SECONDS));throw new ConnectorProblem(422,"RATE_LIMITED");
            }catch(InterruptedException interrupted){cancelled.countDown();Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");}
        });
        try{
            var result=await(importer.start().id());assertEquals("RATE_LIMITED",result.state());assertTrue(cancelled.await(1,TimeUnit.SECONDS));
            assertEquals(List.of(0L,2L,4L),calls.stream().map(Attempt::offset).sorted().toList());assertEquals(2,result.seen());assertEquals(2,result.stored());
        }finally{importer.stop();}
    }
    @Test void secondWaveSlotSizeFailureCommitsEarlierPrefixAndRebuildsOnlyUncommittedTail()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(4,7,4,calls,(start,size)->{
            if(start==8&&size==4)throw new ConnectorProblem(422,"INVALID_RESPONSE_SIZE");
            if(start==8&&size==2)assertEquals(8,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class),"Earlier page in the wave must already be committed");
            return syntheticPage(start,size,18);
        });
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(18,result.seen());assertEquals(18,result.stored());
            assertTrue(calls.containsAll(List.of(new Attempt(8,4),new Attempt(8,2),new Attempt(12,4),new Attempt(12,2),new Attempt(16,4),new Attempt(16,2))));assertEquals(10,calls.size());
            assertEquals(java.util.stream.IntStream.range(0,18).mapToObj(i->"OVE.ADAPTIVE."+i).toList(),importer.changes(0,100).items().stream().map(item->item.data().path("externalListingId").asText()).toList());
        }finally{importer.stop();}
    }
    @Test void concurrentLookaheadRespectsRemainingSuccessfulPageBudgetAndHardConcurrencyCap()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,2,4,calls,(start,size)->syntheticPage(start,size,10));
        try{
            var result=await(importer.start().id());assertEquals("LIMIT_REACHED",result.state());assertEquals(4,result.seen());assertEquals(List.of(new Attempt(0,2),new Attempt(2,2)),calls);
        }finally{importer.stop();}
        assertEquals("CONFIGURATION_REQUIRED",assertThrows(ConnectorProblem.class,()->new ManheimFetchWindow(5,normalizer)).code);
        assertEquals("CONFIGURATION_REQUIRED",assertThrows(ConnectorProblem.class,()->new ManheimFetchWindow(0,normalizer)).code);
    }
    @Test void overlappingPagesKeepNovelVehiclesContinueAndReportUniqueShortfallAsPartial()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,10,calls,(start,size)->switch(start.intValue()){
            case 0->identities(6,0,1);case 2->identities(6,1,2);case 4->identities(6,3,4);default->throw new AssertionError("Unexpected offset");});
        try{
            var result=await(importer.start().id());assertEquals("PARTIAL",result.state());assertEquals("INCOMPLETE_RESPONSE",result.errorCode());
            assertEquals(6,result.seen());assertEquals(5,result.stored());assertEquals(5,importer.changes(0,100).items().size());
            assertEquals(List.of(new Attempt(0,2),new Attempt(2,2),new Attempt(4,2)),calls);
            JsonNode progress=checkpoint(result.id());assertEquals(6,progress.path("start").asInt());assertEquals(5,progress.path("unique").asInt());assertEquals(1,progress.path("duplicates").asInt());assertEquals(6,progress.path("highestObservedTotal").asInt());
            assertFalse(db.queryForObject("SELECT complete_snapshot FROM sync_run WHERE id=?",Boolean.class,result.id()));
        }finally{importer.stop();}
    }
    @Test void knownPagesContinueToLaterNovelPagesWithoutClaimingCompleteness()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,10,calls,(start,size)->switch(start.intValue()){
            case 0,2->identities(8,0,1);case 4->identities(8,2,3);case 6->identities(8,5,6);
            default->throw new AssertionError("Unexpected offset");});
        // Size-two pages have no overlap (the implementation caps overlap at size / 4).
        try{
            var result=await(importer.start().id());assertEquals("PARTIAL",result.state());assertEquals("INCOMPLETE_RESPONSE",result.errorCode());assertEquals(8,result.seen());assertEquals(6,result.stored());
            assertEquals(List.of(new Attempt(0,2),new Attempt(2,2),new Attempt(4,2),new Attempt(6,2)),calls);assertEquals(6,importer.changes(0,100).items().size());
            assertEquals(2,checkpoint(result.id()).path("duplicates").asInt());assertEquals(6,checkpoint(result.id()).path("unique").asInt());
            assertEquals(0,checkpoint(result.id()).path("consecutiveKnownPages").asInt());
            assertFalse(db.queryForObject("SELECT complete_snapshot FROM sync_run WHERE id=?",Boolean.class,result.id()));
        }finally{importer.stop();}
    }
    @Test void laterNovelPagesResetKnownPageMetricAndRemainCommittedWithoutClaimingCompleteness()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,10,calls,(start,size)->switch(start.intValue()){
            case 0,2,4->identities(14,0,1);case 6,8,10->identities(14,2,3);case 12->identities(14,4,5);
            default->throw new AssertionError("Unexpected offset");});
        try{
            var result=await(importer.start().id());assertEquals("PARTIAL",result.state());assertEquals("INCOMPLETE_RESPONSE",result.errorCode());
            assertEquals(14,result.seen());assertEquals(6,result.stored());assertEquals(7,calls.size());
            assertEquals(6,importer.changes(0,100).items().size());
            JsonNode progress=checkpoint(result.id());assertEquals(6,progress.path("unique").asInt());assertEquals(8,progress.path("duplicates").asInt());assertEquals(0,progress.path("consecutiveKnownPages").asInt());
            assertFalse(db.queryForObject("SELECT complete_snapshot FROM sync_run WHERE id=?",Boolean.class,result.id()));
        }finally{importer.stop();}
    }
    @Test void knownPageAllowanceStillHonorsPageBudget()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,2,calls,(start,size)->identities(100,0,1));
        try{
            var result=await(importer.start().id());assertEquals("LIMIT_REACHED",result.state());assertEquals(4,result.seen());assertEquals(2,result.stored());
            assertEquals(List.of(new Attempt(0,2),new Attempt(2,2)),calls);
        }finally{importer.stop();}
    }
    @Test void authFailureAfterKnownPageStopsWithoutRetry()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,10,calls,(start,size)->{if(start==4)throw new ConnectorProblem(422,"AUTH_REQUIRED");return identities(100,0,1);});
        try{
            var result=await(importer.start().id());assertEquals("AUTH_REQUIRED",result.state());assertEquals(4,result.seen());assertEquals(2,result.stored());
            assertEquals(List.of(new Attempt(0,2),new Attempt(2,2),new Attempt(4,2)),calls);
        }finally{importer.stop();}
    }
    @Test void withinPageDuplicatesAtReportedEndDoNotClaimFullCompletion()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,10,calls,(start,size)->identities(2,0,0));
        try{
            var result=await(importer.start().id());assertEquals("PARTIAL",result.state());assertEquals("INCOMPLETE_RESPONSE",result.errorCode());assertEquals(2,result.seen());assertEquals(1,result.stored());assertEquals(1,calls.size());
            assertEquals(1,importer.changes(0,100).items().size());assertEquals(1,checkpoint(result.id()).path("duplicates").asInt());
        }finally{importer.stop();}
    }
    @Test void oversizedPageHalvesAtSameOffsetAndRetriesDoNotConsumeSuccessfulPageBudget()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var adaptive=adaptive(8,2,calls,(start,size)->{if(size>2)throw new ConnectorProblem(422,"INVALID_RESPONSE_SIZE");return syntheticPage(start,size,4);});
        try{
            var result=await(adaptive.start().id());assertEquals("COMPLETED",result.state());assertEquals(4,result.seen());assertEquals(4,result.stored());
            assertEquals(List.of(new Attempt(0,8),new Attempt(0,4),new Attempt(0,2),new Attempt(2,2)),calls);
            assertEquals(4,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));assertEquals(4,adaptive.changes(0,100).items().size());
            String checkpoint=db.queryForObject("SELECT checkpoint FROM sync_run WHERE id=?",String.class,result.id());JsonNode parsed=JSON.readTree(checkpoint);if(parsed.isTextual())parsed=JSON.readTree(parsed.asText());
            assertEquals(4,parsed.path("start").asInt());assertEquals(2,parsed.path("pageSize").asInt());
        }finally{adaptive.stop();}
    }
    @Test void laterOversizePreservesCommittedOffsetAndOriginalTrackedCapacity()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var adaptive=adaptive(8,2,calls,(start,size)->{if(start==8&&size>4)throw new ConnectorProblem(422,"INVALID_RESPONSE_SIZE");return syntheticPage(start,size,12);});
        try{
            var result=await(adaptive.start().id());assertEquals("COMPLETED",result.state());assertEquals(12,result.seen());assertEquals(12,result.stored());
            assertEquals(List.of(new Attempt(0,8),new Attempt(8,8),new Attempt(8,4)),calls);
            assertEquals(12,adaptive.changes(0,100).items().size(),"Shrinking must not reduce original 8 x 2 identity capacity or duplicate first-page changes");
        }finally{adaptive.stop();}
    }
    @Test void adaptivePagesStillStopAtSuccessfulPageCap()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var adaptive=adaptive(8,2,calls,(start,size)->{if(size>2)throw new ConnectorProblem(422,"INVALID_RESPONSE_SIZE");return syntheticPage(start,size,5);});
        try{
            var result=await(adaptive.start().id());assertEquals("LIMIT_REACHED",result.state());assertEquals(4,result.seen());assertEquals(4,result.stored());assertEquals(4,calls.size());
            assertEquals(4,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
        }finally{adaptive.stop();}
    }
    @Test void oversizedSingleRecordTerminatesWithoutUnboundedRetry()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var adaptive=adaptive(8,10,calls,(start,size)->{throw new ConnectorProblem(422,"INVALID_RESPONSE_SIZE");});
        try{
            var result=await(adaptive.start().id());assertEquals("FAILED",result.state());assertEquals("INVALID_RESPONSE_SIZE",result.errorCode());assertEquals(0,result.seen());
            assertEquals(List.of(new Attempt(0,8),new Attempt(0,4),new Attempt(0,2),new Attempt(0,1)),calls);assertTrue(adaptive.changes(0,100).items().isEmpty());
        }finally{adaptive.stop();}
    }
    @ParameterizedTest @ValueSource(strings={"AUTH_REQUIRED","PERMISSION_DENIED","RATE_LIMITED","UPSTREAM_UNAVAILABLE","INVALID_RESPONSE"})
    void adaptiveImportDoesNotRetryOtherFailures(String code)throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var adaptive=adaptive(8,10,calls,(start,size)->{throw new ConnectorProblem(422,code);});
        try{
            var result=await(adaptive.start().id());assertEquals(code,result.errorCode());assertEquals(List.of(new Attempt(0,8)),calls);assertEquals(0,result.seen());assertTrue(adaptive.changes(0,100).items().isEmpty());
        }finally{adaptive.stop();}
    }
    @Test void overlappingWindowRecoversBoundaryReorderingWithoutDuplicateChanges()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(4,10,2,1,calls,(start,size)->switch(start.intValue()){
            case 0->identities(10,0,1,2,3);
            case 3->identities(10,4,3,5,6); // Item 4 would be skipped by the old next offset 4.
            case 6->identities(10,6,7,8,9);
            default->throw new AssertionError("Unexpected overlap offset");
        });
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(10,result.stored());assertEquals(12,result.seen());
            assertEquals(List.of(0L,3L,6L),calls.stream().map(Attempt::offset).sorted().toList());
            assertEquals(10,checkpoint(result.id()).path("unique").asInt());assertEquals(2,checkpoint(result.id()).path("duplicates").asInt());
            assertEquals(1,checkpoint(result.id()).path("pageOverlap").asInt());
            assertFalse(db.queryForObject("SELECT complete_snapshot FROM sync_run WHERE id=?",Boolean.class,result.id()));
        }finally{importer.stop();}
    }
    @Test void firstPageProviderCapIsLearnedBeforeSchedulingSpeculativeOffsets()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(500,10,4,25,calls,(start,size)->syntheticPage(start,Math.min(size,250),1000));
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(1000,result.stored());
            assertEquals(new Attempt(0,500),calls.getFirst());
            assertEquals(List.of(225L,450L,675L,900L),calls.subList(1,calls.size()).stream().map(Attempt::offset).sorted().toList());
            assertTrue(calls.subList(1,calls.size()).stream().allMatch(call->call.size()==250));
            assertEquals(250,checkpoint(result.id()).path("pageSize").asInt());
        }finally{importer.stop();}
    }
    @Test void transientEmptyPageRetriesSameOffsetAndThenContinues()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();AtomicInteger empty=new AtomicInteger();
        var importer=adaptive(2,5,calls,(start,size)->start==2&&empty.getAndIncrement()==0?identities(4):syntheticPage(start,size,4));
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(4,result.stored());
            assertEquals(List.of(0L,2L,2L),calls.stream().map(Attempt::offset).toList());assertEquals(1,checkpoint(result.id()).path("emptyPageRetries").asInt());
        }finally{importer.stop();}
    }
    @Test void overlapShortPageRebuildsLookaheadWithoutSkippingRecords()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(4,10,2,1,calls,(start,size)->syntheticPage(start,start==3?2:size,10));
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(10,result.stored());
            assertEquals(List.of(0L,3L,4L,6L,7L),calls.stream().map(Attempt::offset).sorted().toList());
        }finally{importer.stop();}
    }
    @Test void overlapAdaptsToSmallerPageAndNeverConsumesWholePage()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(8,15,2,100,calls,(start,size)->{if(start==6&&size==8)throw new ConnectorProblem(422,"INVALID_RESPONSE_SIZE");return syntheticPage(start,size,14);});
        try{
            var result=await(importer.start().id());assertEquals("COMPLETED",result.state());assertEquals(14,result.stored());
            assertTrue(calls.contains(new Attempt(6,4)));assertTrue(calls.contains(new Attempt(9,4)));
            assertEquals(1,checkpoint(result.id()).path("pageOverlap").asInt());
        }finally{importer.stop();}
    }
    @Test void permanentlyEmptyTailIsBoundedAndNeverSuccessful()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();
        var importer=adaptive(2,100,calls,(start,size)->start==0?identities(4,0,1):identities(4));
        try{
            var result=await(importer.start().id());assertEquals("PARTIAL",result.state());assertEquals(2,result.stored());
            assertEquals(List.of(0L,2L,2L,2L),calls.stream().map(Attempt::offset).toList());
            assertEquals(2,checkpoint(result.id()).path("emptyPageRetries").asInt());
        }finally{importer.stop();}
    }
    @Test void emptyPageRetryStillStopsImmediatelyOnAuthenticationFailure()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();AtomicInteger tail=new AtomicInteger();
        var importer=adaptive(2,10,calls,(start,size)->{if(start==0)return identities(4,0,1);if(tail.getAndIncrement()==0)return identities(4);throw new ConnectorProblem(422,"AUTH_REQUIRED");});
        try{var result=await(importer.start().id());assertEquals("AUTH_REQUIRED",result.state());assertEquals(3,calls.size());assertEquals(2,result.stored());}
        finally{importer.stop();}
    }
    @Test void pageBatchPreservesIdentityRevisionAccountIsolationAndMixedChangeOrder(){
        var store=new ManheimPageStore(db,JSON);var transaction=new org.springframework.transaction.support.TransactionTemplate(transactions);
        var first=syntheticPage(0,250,250).items().stream().map(normalizer::normalize).toList();
        assertEquals(250,transaction.<Long>execute(s->store.store("default",first)));
        var ids=db.queryForList("SELECT id FROM source_listing ORDER BY id",String.class);
        assertEquals(0,transaction.<Long>execute(s->store.store("default",first)));
        assertEquals(ids,db.queryForList("SELECT id FROM source_listing ORDER BY id",String.class));
        assertEquals(250,db.queryForObject("SELECT COUNT(*) FROM source_change",Integer.class));
        var changed=syntheticPage(0,1,1).items().getFirst().deepCopy();((com.fasterxml.jackson.databind.node.ObjectNode)changed).put("make","BMW");
        var fresh=normalizer.normalize(syntheticPage(250,1,251).items().getFirst());
        assertEquals(2,transaction.<Long>execute(s->store.store("default",List.of(fresh,normalizer.normalize(changed),first.get(1)))));
        assertEquals(List.of("OVE.ADAPTIVE.250","OVE.ADAPTIVE.0"),db.queryForList("SELECT normalized_data FROM source_change ORDER BY sequence_id DESC LIMIT 2",String.class).reversed().stream().map(value->{try{JsonNode n=JSON.readTree(value);if(n.isTextual())n=JSON.readTree(n.asText());return n.path("externalListingId").asText();}catch(Exception e){throw new RuntimeException(e);}}).toList());
        assertEquals(2,db.queryForObject("SELECT revision FROM source_listing WHERE external_listing_id='OVE.ADAPTIVE.0'",Integer.class));
        assertEquals(250,transaction.<Long>execute(s->store.store("other-account",first)));
        assertEquals(501,db.queryForObject("SELECT COUNT(*) FROM source_listing",Integer.class));
    }
    @Test void pageBatchAndChangesRollBackTogetherOnFailure(){
        var transaction=new org.springframework.transaction.support.TransactionTemplate(transactions);
        var tracked=spy(db);doThrow(new org.springframework.dao.DataIntegrityViolationException("fixture failure"))
            .when(tracked).batchUpdate(startsWith("INSERT INTO source_change"),anyList());
        var store=new ManheimPageStore(tracked,JSON);
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->transaction.<Long>execute(s->store.store("default",syntheticPage(0,3,3).items().stream().map(normalizer::normalize).toList())));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM source_listing",Integer.class));assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM source_change",Integer.class));
    }
    @Test void unchangedPageUsesOneLookupAndOneTimestampWriteInsteadOfPerVehicleQueries(){
        var transaction=new org.springframework.transaction.support.TransactionTemplate(transactions);
        var vehicles=syntheticPage(0,250,250).items().stream().map(normalizer::normalize).toList();
        transaction.executeWithoutResult(s->new ManheimPageStore(db,JSON).store("default",vehicles));
        var tracked=spy(db);var store=new ManheimPageStore(tracked,JSON);
        assertEquals(0L,transaction.<Long>execute(s->store.store("default",vehicles)));
        verify(tracked,times(1)).query(startsWith("SELECT id,external_listing_id"),any(org.springframework.jdbc.core.RowCallbackHandler.class),any(Object[].class));
        verify(tracked,times(1)).update(startsWith("UPDATE source_listing SET observed_at"),any(Object[].class));
        verify(tracked,never()).batchUpdate(anyString(),anyList());
    }
    @Test void stopPreservesCommittedPagesAndRetryStartsFreshLinkedScan()throws Exception{
        service.credential(TOKEN);List<Attempt> calls=new CopyOnWriteArrayList<>();CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);AtomicInteger delayed=new AtomicInteger();
        var importer=adaptive(2,10,calls,(offset,size)->{
            if(offset==2&&delayed.getAndIncrement()==0){entered.countDown();try{if(!release.await(3,TimeUnit.SECONDS))throw new AssertionError("Stop test release timed out");}catch(InterruptedException e){Thread.currentThread().interrupt();throw new RuntimeException(e);}}
            return syntheticPage(offset,size,4);
        });
        try{
            String original=importer.start().id();assertTrue(entered.await(3,TimeUnit.SECONDS));
            importer.requestStop(original);release.countDown();assertEquals("INTERRUPTED",await(original).state());
            assertEquals(2,service.get(original).seen());assertEquals(2L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
            assertEquals("INTERRUPTED",importer.requestStop(original).state());
            String retry=importer.retry(original).id();assertNotEquals(original,retry);assertEquals("COMPLETED",await(retry).state());
            assertEquals(original,db.queryForObject("SELECT retry_of FROM sync_run WHERE id=?",String.class,retry));
            assertEquals(List.of(0L,2L,0L,2L),calls.stream().map(Attempt::offset).toList());
            assertEquals(4L,db.queryForObject("SELECT COUNT(*) FROM source_listing",Long.class));
            assertEquals(4L,db.queryForObject("SELECT COUNT(*) FROM source_change",Long.class));
            assertEquals("RUN_NOT_RETRYABLE",assertThrows(ConnectorProblem.class,()->importer.retry(retry)).code);
        }finally{release.countDown();importer.stop();}
    }
    @Test void runActionsCannotCrossConfiguredAccountScope(){
        String id=UUID.randomUUID().toString();historyRow(id,"different-account","2026-11-06T12:00:00Z","PARTIAL");
        assertNull(service.status().lastRun());
        assertEquals("RUN_NOT_FOUND",assertThrows(ConnectorProblem.class,()->service.get(id)).code);
        assertEquals("RUN_NOT_FOUND",assertThrows(ConnectorProblem.class,()->service.requestStop(id)).code);
    }
    @Test void acceptedPrincipalBindingRejectsDifferentAccountAndPreservesActiveCredential()throws Exception{
        var importer=adaptive(2,10,new CopyOnWriteArrayList<>(),(start,size)->syntheticPage(start,size,1));
        String first=acceptedJwt("owner-one",java.time.Instant.now().plusSeconds(3600).getEpochSecond());
        try{
            importer.credential(first);String ciphertext=db.queryForObject("SELECT credential_ciphertext FROM manheim_control",String.class);long version=importer.status().credentialVersion();
            assertNotNull(importer.status().authExpiresAt());assertEquals(1L,db.queryForObject("SELECT COUNT(*) FROM manheim_account_binding",Long.class));
            assertEquals("ACCOUNT_SCOPE_MISMATCH",assertThrows(ConnectorProblem.class,()->importer.credential(acceptedJwt("owner-two",java.time.Instant.now().plusSeconds(3600).getEpochSecond()))).code);
            assertEquals(ciphertext,db.queryForObject("SELECT credential_ciphertext FROM manheim_control",String.class));assertEquals(version,importer.status().credentialVersion());
            importer.credential(acceptedJwt("owner-one",java.time.Instant.now().plusSeconds(7200).getEpochSecond()));assertEquals(version+1,importer.status().credentialVersion());
            assertEquals("AUTH_REQUIRED",assertThrows(ConnectorProblem.class,()->importer.credential(acceptedJwt("owner-one",1))).code);
        }finally{importer.stop();}
    }
    private String acceptedJwt(String subject,long expires){
        try{return "fixture."+Base64.getUrlEncoder().withoutPadding().encodeToString(JSON.writeValueAsBytes(Map.of("iss","https://fixture-issuer.example.test","sub",subject,"exp",expires)))+".fixture";}catch(Exception e){throw new RuntimeException(e);}
    }
    private ManheimService.Run await(String id)throws Exception{
        for(int i=0;i<100;i++){var run=service.get(id);if(!Set.of("RUNNING","QUEUED").contains(run.state()))return run;Thread.sleep(50);}
        throw new AssertionError("Import did not finish");
    }
}
