package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import java.util.zip.*;
import org.junit.jupiter.api.*;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class ManheimBffClientTest {
    static {
        if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",
            java.nio.file.Path.of(System.getProperty("java.io.tmpdir"),"auto1-bff-no-unix-"+UUID.randomUUID()).toString());
    }
    private static final String ID="00000000-0000-0000-0000-000000000001";
    private static final String TOKEN="synthetic-bff-test-token";
    private final ObjectMapper mapper=new ObjectMapper();
    private HttpServer server;
    private ExecutorService executor;
    private MockEnvironment env;
    private ManheimBffClient client;
    private final AtomicInteger authCalls=new AtomicInteger(),searchCalls=new AtomicInteger(),redirectCalls=new AtomicInteger();
    private final AtomicInteger authStatus=new AtomicInteger(204),searchStatus=new AtomicInteger(200);
    private volatile String responseBody,authChallenge;
    private volatile JsonNode receivedBody;
    private volatile Map<String,List<String>> authHeaders,searchHeaders;
    private volatile String authQuery,authMethod,searchMethod;

    @BeforeEach void fixture() throws Exception {
        responseBody=envelope("{\"items\":[{\"id\":\"OVE.TEST.1\",\"make\":\"Toyota\"}],\"totalCount\":42}",false);
        server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        executor=Executors.newCachedThreadPool(r->{Thread thread=new Thread(r,"bff-fixture");thread.setDaemon(true);return thread;});
        server.setExecutor(executor);
        server.createContext("/",exchange->{
            try{
                if(exchange.getRequestURI().getPath().equals("/auth")){
                    authCalls.incrementAndGet();authHeaders=copy(exchange.getRequestHeaders());
                    authQuery=exchange.getRequestURI().getQuery();authMethod=exchange.getRequestMethod();
                    if(authChallenge!=null)exchange.getResponseHeaders().add("WWW-Authenticate",authChallenge);
                    if(authStatus.get()==302)exchange.getResponseHeaders().add("Location","/steal");
                    reply(exchange,authStatus.get(),"ignored auth response, not inventory");
                }else if(exchange.getRequestURI().getPath().equals("/graphql")){
                    searchCalls.incrementAndGet();searchHeaders=copy(exchange.getRequestHeaders());searchMethod=exchange.getRequestMethod();
                    receivedBody=mapper.readTree(exchange.getRequestBody().readAllBytes());
                    reply(exchange,searchStatus.get(),responseBody);
                }else{redirectCalls.incrementAndGet();reply(exchange,200,"{}");}
            }catch(IOException ignored){/* Expected when the client enforces response limits. */}
            finally{exchange.close();}
        });
        server.start();
        env=new MockEnvironment().withProperty("MANHEIM_SEARCH_ID",ID)
            .withProperty("MANHEIM_BFF_BASE_URL","http://127.0.0.1:"+server.getAddress().getPort());
        env.setActiveProfiles("fixture");client=new ManheimBffClient(env,mapper);
    }

    @AfterEach void stop(){if(server!=null)server.stop(0);if(executor!=null)executor.shutdownNow();}

    @Test void authorizesThenExecutesExactBoundedSearchContract() throws Exception {
        ManheimClient.Page page=client.fetch(TOKEN,0,20);
        assertEquals(1,authCalls.get());assertEquals(1,searchCalls.get());assertEquals("GET",authMethod);assertEquals("POST",searchMethod);
        assertEquals("environment=prod",authQuery);assertEquals("Bearer "+TOKEN,header(authHeaders,"Authorization"));
        assertEquals("null",header(authHeaders,"x-app-code"));assertNull(header(authHeaders,"Cookie"));
        assertEquals("Bearer "+TOKEN,header(searchHeaders,"Authorization"));assertEquals("production",header(searchHeaders,"x-source-env"));
        assertEquals("null",header(searchHeaders,"x-app-code"));assertNull(header(searchHeaders,"Cookie"));
        assertEquals("application/vnd.manheim.v10+json",header(searchHeaders,"Accept"));
        assertEquals("application/vnd.manheim.v10+json",header(searchHeaders,"Content-Type"));
        assertEquals("getExecuteSearchId",receivedBody.path("operationName").asText());
        assertTrue(receivedBody.path("query").asText().contains("stringifiedJSON"));
        assertEquals("prod",receivedBody.path("variables").path("environment").asText());
        JsonNode payload=mapper.readTree(receivedBody.path("variables").path("payload").asText());
        assertEquals(ID,payload.path("searchId").asText());assertFalse(payload.has("id"));
        assertEquals(0,payload.path("start").asInt());assertEquals(20,payload.path("limit").asInt());
        assertEquals("vinOrder:asc",payload.path("sortOptions").asText());assertFalse(payload.path("includeAllFields").asBoolean());
        assertEquals(mapper.valueToTree(List.of("id","make","models","year","buyNowPrice","odometer","odometerUnits",
            "engineFuelType","transmission","comments","mainImage","disclosureId","pickupLocationCity","pickupLocationState",
            "vin","engineType","engineDisplacement","exteriorColor","interiorColor","conditionGrade","driveTrain","doorCount")),payload.path("fields"));
        assertFalse(payload.path("includeNotes").asBoolean());assertFalse(payload.path("includeTestData").asBoolean());
        assertFalse(payload.has("buyerGroupIds"));assertEquals(42,page.totalCount());assertEquals("OVE.TEST.1",page.items().getFirst().path("id").asText());
    }

    @Test void subsequentPagesSkipWarmupButKeepOffsetAndAuthorizationHeader()throws Exception{
        client.fetch(TOKEN,0,20);client.fetch(TOKEN,20,20);
        assertEquals(1,authCalls.get());assertEquals(2,searchCalls.get());
        JsonNode payload=mapper.readTree(receivedBody.path("variables").path("payload").asText());
        assertEquals(20,payload.path("start").asInt());assertEquals(20,payload.path("limit").asInt());
        assertEquals("Bearer "+TOKEN,header(searchHeaders,"Authorization"));
    }

    @Test void laterPagesStillRejectExpiredOrForbiddenCredentials(){
        client.fetch(TOKEN,0,20);
        for(int status:List.of(401,403)){
            searchStatus.set(status);
            ConnectorProblem problem=assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,20,20));
            assertEquals(status==401?"AUTH_REQUIRED":"PERMISSION_DENIED",problem.code);
            assertEquals(status,problem.upstreamStatus);
        }
        assertEquals(1,authCalls.get());assertEquals(3,searchCalls.get());
    }

    @Test void leanPublishedFieldsPreserveAllNormalizedCardDataAndLocation()throws Exception{
        responseBody=envelope("""
            {"items":[{"id":"OVE.LEAN.1","make":"BMW","models":["X5"],"year":2022,
             "buyNowPrice":19800,"odometer":100,"odometerUnits":"miles","engineFuelType":"Gasoline",
             "transmission":"Automatic","comments":"Fixture vehicle description",
             "mainImage":{"largeUrl":"https://images.example.test/vehicle.jpg"},
             "pickupLocationCity":"DALLAS","pickupLocationState":"TX"}],"totalCount":1}
            """,false);
        var vehicle=new ManheimClient(env,mapper).normalize(client.fetch(TOKEN,0,250).items().getFirst());
        assertEquals("2022 BMW X5",vehicle.title());assertEquals("BMW",vehicle.make());assertEquals("X5",vehicle.model());
        assertEquals(2022,vehicle.year());assertEquals("19800.00",vehicle.price());assertEquals("USD",vehicle.currency());
        assertEquals(161L,vehicle.mileageKm());assertEquals("Gasoline",vehicle.fuelType());assertEquals("Automatic",vehicle.transmission());
        assertEquals("Fixture vehicle description",vehicle.description());assertEquals("DALLAS TX",vehicle.location());
        assertEquals("https://images.example.test/vehicle.jpg",vehicle.imageUrl());
        assertFalse(mapper.readTree(receivedBody.path("variables").path("payload").asText()).path("includeAllFields").asBoolean());
    }

    @Test void locationAliasesDoNotOverwriteExistingLegacyValues()throws Exception{
        responseBody=envelope("""
            {"items":[{"id":"OVE.LOCATION.1","locationCity":"Legacy City","locationState":"GA",
             "pickupLocationCity":"Other City","pickupLocationState":"TX"}],"totalCount":1}
            """,false);
        var item=client.fetch(TOKEN,0,1).items().getFirst();
        assertEquals("Legacy City",item.path("locationCity").asText());assertEquals("GA",item.path("locationState").asText());
    }

    @Test void preservesExplicitVerifiedAppCodeWithoutInventingOne(){
        env.setProperty("MANHEIM_BFF_APP_CODE","APP_TEST");client.fetch(TOKEN,0,1);
        assertEquals("APP_TEST",header(authHeaders,"x-app-code"));assertEquals("APP_TEST",header(searchHeaders,"x-app-code"));
    }

    @Test void routesExplicitOneSearchModeAndRejectsUnknownMode(){
        env.setProperty("MANHEIM_API_MODE","onesearch");
        var routed=new ManheimClient(env,mapper);
        assertTrue(routed.configured());assertEquals(42,routed.fetch(TOKEN,0,1).totalCount());
        assertEquals(1,authCalls.get());assertEquals(1,searchCalls.get());
        env.setProperty("MANHEIM_API_MODE","unrecognized");
        assertFalse(routed.configured());
        assertEquals("CONFIGURATION_REQUIRED",assertThrows(ConnectorProblem.class,()->routed.fetch(TOKEN,0,1)).code);
        assertEquals(1,authCalls.get());assertEquals(1,searchCalls.get());
    }

    @Test void rejectedAuthorizationStopsBeforeSearchAndRetainsOnlySafeDiagnostics(){
        authStatus.set(401);authChallenge="Bearer error=\"invalid_token\", error_description=\"private details must not escape\"";
        ConnectorProblem problem=assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1));
        assertEquals("AUTH_REQUIRED",problem.code);assertEquals(401,problem.upstreamStatus);assertEquals("invalid_token",problem.upstreamAuthError);
        assertEquals(0,searchCalls.get());assertEquals("AUTH_REQUIRED",problem.getMessage());
        assertFalse(problem.toString().contains(TOKEN));assertFalse(problem.toString().contains("private details"));
    }

    @Test void redirectsNeverForwardCredentialAndStatusErrorsStayBounded(){
        for(int status:new int[]{302,403,429,500}){
            authStatus.set(status);
            ConnectorProblem problem=assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1));
            assertEquals(status,problem.upstreamStatus);
            assertEquals(switch(status){case 403->"PERMISSION_DENIED";case 429->"RATE_LIMITED";default->"UPSTREAM_UNAVAILABLE";},problem.code);
        }
        assertEquals(0,searchCalls.get());assertEquals(0,redirectCalls.get());
    }

    @Test void graphqlErrorsRejectPartialDataInsteadOfAcceptingCredential() throws Exception {
        var result=(com.fasterxml.jackson.databind.node.ObjectNode)mapper.readTree(responseBody);
        result.putArray("errors").addObject().put("message","untrusted details");responseBody=mapper.writeValueAsString(result);
        ConnectorProblem problem=assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1));
        assertEquals("INVALID_RESPONSE_GRAPHQL",problem.code);assertFalse(problem.toString().contains("untrusted"));assertEquals(200,problem.upstreamStatus);
    }

    @Test void decodesZlibAndGzipWithThePublishedCompressedEnvelope() throws Exception {
        String page="{\"items\":[{\"id\":\"OVE.COMPRESSED\"}],\"totalCount\":1}";
        for(boolean gzip:new boolean[]{false,true}){
            responseBody=envelope(compress(page,gzip),true);
            assertEquals("OVE.COMPRESSED",client.fetch(TOKEN,0,1).items().getFirst().path("id").asText());
        }
    }

    @Test void compressedExpansionIsBoundedBeforeParsing() throws Exception {
        String tooLarge=" ".repeat(8*1024*1024+1);
        responseBody=envelope(compress(tooLarge,false),true);
        assertEquals("INVALID_RESPONSE_SIZE",assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1)).code);
    }

    @Test void rejectsOversizedWireBodyAndMalformedCompressedBody() throws Exception {
        responseBody=" ".repeat(8*1024*1024+1);
        assertEquals("UPSTREAM_UNAVAILABLE",assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1)).code);
        responseBody=envelope("not base64",true);
        assertEquals("INVALID_RESPONSE_ENCODING",assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1)).code);
    }

    @Test void validatesPageShapeAndHonorsTheRequestedLimit() throws Exception {
        for(var test:List.of(
            Map.entry("{}","INVENTORY_SHAPE"),
            Map.entry("{\"items\":[],\"totalCount\":-1}","INVENTORY_SHAPE"),
            Map.entry("{\"items\":[],\"totalCount\":\"1\"}","INVENTORY_SHAPE"),
            Map.entry("{\"items\":[{\"make\":\"Toyota\"}],\"totalCount\":1}","RECORD"),
            Map.entry("{\"items\":[{\"id\":\"a\"},{\"id\":\"b\"}],\"totalCount\":2}","PAGE_LIMIT"),
            Map.entry("{\"items\":[{\"id\":\"a\"}],\"totalCount\":0}","TOTAL"))){
            responseBody=envelope(test.getKey(),false);
            assertEquals("INVALID_RESPONSE_"+test.getValue(),assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1)).code);
        }
        responseBody=envelope("{\"items\":[],\"totalCount\":0}",false);
        assertEquals(0,client.fetch(TOKEN,0,1).totalCount());
    }

    @Test void distinguishesEnvelopeResultAndInventoryJsonWithoutExposingRawData() throws Exception {
        for(var test:List.of(Map.entry("private-invalid-envelope","ENVELOPE"),Map.entry("[]","ENVELOPE"),
            Map.entry("{\"data\":{\"getExecuteSearchId\":null}}","RESULT"),
            Map.entry(envelope("private-invalid-inner-json",false),"INVENTORY_JSON"))){
            responseBody=test.getKey();
            var problem=assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1));
            assertEquals("INVALID_RESPONSE_"+test.getValue(),problem.code);assertEquals(200,problem.upstreamStatus);
            assertFalse(problem.toString().contains("private"));assertFalse(problem.toString().contains(TOKEN));
        }
    }

    @Test void originProfileAndInputBoundariesFailBeforeCredentialTransmission(){
        assertTrue(client.configured());
        assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN+"\r\nInjected: value",0,1));
        assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,-1,1));
        assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,501));
        for(String origin:List.of("https://onesearch-api.manheim.com","https://onesearch-api.manheim.com.attacker.invalid",
            "http://localhost:9000","http://127.0.0.1:9000/path","http://user@127.0.0.1:9000/","http://127.0.0.1:9000/?q=x","http://127.0.0.1:9000/#x")){
            env.setProperty("MANHEIM_BFF_BASE_URL",origin);assertFalse(client.configured());
            assertThrows(ConnectorProblem.class,()->client.fetch(TOKEN,0,1));
        }
        env.setActiveProfiles("database");env.setProperty("MANHEIM_BFF_BASE_URL","http://127.0.0.1:9000");assertFalse(client.configured());
        env.setProperty("MANHEIM_BFF_BASE_URL","https://onesearch-api.manheim.com");assertTrue(client.configured());
        env.setProperty("MANHEIM_BFF_APP_CODE","bad\r\nvalue");assertFalse(client.configured());
        assertEquals(0,authCalls.get());assertEquals(0,searchCalls.get());
    }

    private String envelope(String data,boolean compressed) throws Exception {
        return mapper.writeValueAsString(Map.of("data",Map.of("getExecuteSearchId",Map.of("compressed",compressed,"stringifiedJSON",data))));
    }
    private static String compress(String value,boolean gzip) throws Exception {
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(OutputStream stream=gzip?new GZIPOutputStream(bytes):new DeflaterOutputStream(bytes)){stream.write(value.getBytes(StandardCharsets.UTF_8));}
        return Base64.getEncoder().encodeToString(bytes.toByteArray());
    }
    private static Map<String,List<String>> copy(Headers headers){return new HashMap<>(headers);}
    private static String header(Map<String,List<String>> headers,String name){
        return headers.entrySet().stream().filter(e->e.getKey().equalsIgnoreCase(name)).findFirst().map(e->e.getValue().getFirst()).orElse(null);
    }
    private static void reply(HttpExchange exchange,int status,String body) throws IOException {
        if(status==204){exchange.sendResponseHeaders(status,-1);return;}
        byte[] bytes=body.getBytes(StandardCharsets.UTF_8);exchange.sendResponseHeaders(status,bytes.length);exchange.getResponseBody().write(bytes);
    }
}
