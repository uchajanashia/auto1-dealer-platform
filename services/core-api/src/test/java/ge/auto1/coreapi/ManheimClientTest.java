package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class ManheimClientTest {
    static {
        if(System.getProperty("os.name").startsWith("Windows"))
            System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+UUID.randomUUID()).toString());
    }
    ManheimClient client(HttpServer server){
        return new ManheimClient(new MockEnvironment()
            .withProperty("MANHEIM_CONNECTOR_URL","http://127.0.0.1:"+server.getAddress().getPort())
            .withProperty("MANHEIM_ALLOW_INSECURE_INTERNAL","true")
            .withProperty("MANHEIM_SERVICE_KEY","fixture-service-key-long-enough-for-local-tests"),new ObjectMapper());
    }
    @Test void historyProxyPreservesPaginationAndStripsSecretsAndUnknownErrors()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        var payload=new java.util.concurrent.atomic.AtomicReference<>("""
            {"items":[{"id":"00000000-0000-4000-8000-000000000001","state":"PARTIAL","seen":251,"stored":200,
            "errorCode":"INCOMPLETE_RESPONSE","startedAt":"2026-11-06T12:00:00Z","completedAt":"2026-11-06T12:00:30Z",
            "token":"never-forward","checkpoint":{"token":"never-forward"}}],"nextCursor":"opaque_cursor","token":"never-forward"}
            """);
        var path=new java.util.concurrent.atomic.AtomicReference<String>();
        try{
            server.createContext("/",exchange->{path.set(exchange.getRequestURI().toString());byte[] bytes=payload.get().getBytes(java.nio.charset.StandardCharsets.UTF_8);exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();});server.start();
            var page=client(server).history(20,"previous_cursor");assertEquals("/internal/v1/manheim/runs?limit=20&before=previous_cursor",path.get());
            assertEquals(2,page.size());assertEquals(7,page.path("items").get(0).size());assertEquals("opaque_cursor",page.path("nextCursor").asText());assertFalse(page.toString().contains("never-forward"));
            payload.set(payload.get().replace("INCOMPLETE_RESPONSE","never-forward"));
            assertEquals("IMPORT_FAILED",client(server).history(20,"").path("items").get(0).path("errorCode").asText());
            payload.set("{\"items\":[],\"nextCursor\":null}");assertTrue(client(server).history(20,"").path("items").isEmpty());
        }finally{server.stop(0);}
    }
    @Test void historyRejectsInvalidInputAndMalformedConnectorPages()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        var payload=new java.util.concurrent.atomic.AtomicReference<>("{}");var calls=new java.util.concurrent.atomic.AtomicInteger();
        try{
            server.createContext("/",exchange->{calls.incrementAndGet();byte[] bytes=payload.get().getBytes(java.nio.charset.StandardCharsets.UTF_8);exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();});server.start();
            for(int limit:new int[]{0,101})assertEquals(400,assertThrows(ApiProblem.class,()->client(server).history(limit,"")).status);
            assertEquals(400,assertThrows(ApiProblem.class,()->client(server).history(20,"cursor&limit=999")).status);assertEquals(0,calls.get());
            for(String body:java.util.List.of("{}","{\"items\":{},\"nextCursor\":null}","{\"items\":[],\"nextCursor\":\"unsafe&value\"}","{\"items\":[{}],\"nextCursor\":null}")){
                payload.set(body);assertEquals(503,assertThrows(ApiProblem.class,()->client(server).history(20,"")).status);
            }
        }finally{server.stop(0);}
    }
    @Test void bodySizeLimitRejectsBeforeBufferingAnUnboundedResponse()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        try{
            server.createContext("/",exchange->{
                try{
                    exchange.sendResponseHeaders(200,0);
                    byte[] chunk=new byte[16384];
                    for(int i=0;i<300;i++)exchange.getResponseBody().write(chunk);
                }catch(java.io.IOException expectedCancellation){}finally{exchange.close();}
            });server.start();
            ApiProblem error=assertTimeoutPreemptively(Duration.ofSeconds(10),()->assertThrows(ApiProblem.class,()->client(server).status()));
            assertEquals(503,error.status);assertEquals("CONNECTOR_UNAVAILABLE",error.code);
        }finally{server.stop(0);}
    }
    @Test void recoveryUsesValidatedRunPathsAndOnlySafeResponseFields()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        String id="00000000-0000-4000-8000-000000000001";
        var calls=new java.util.concurrent.atomic.AtomicInteger();var path=new java.util.concurrent.atomic.AtomicReference<String>();
        var code=new java.util.concurrent.atomic.AtomicReference<String>();
        try{
            server.createContext("/",exchange->{
                calls.incrementAndGet();path.set(exchange.getRequestMethod()+" "+exchange.getRequestURI());
                String body=code.get()==null?"{\"id\":\""+id+"\",\"state\":\"RUNNING\",\"seen\":2,\"stored\":2,\"errorCode\":null,\"startedAt\":null,\"completedAt\":null,\"token\":\"never-forward\"}":"{\"code\":\""+code.get()+"\",\"token\":\"never-forward\"}";
                byte[] bytes=body.getBytes(java.nio.charset.StandardCharsets.UTF_8);exchange.sendResponseHeaders(code.get()==null?202:409,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
            });server.start();ManheimClient client=client(server);
            var stopped=client.stop(id);assertEquals("POST /internal/v1/manheim/runs/"+id+"/stop",path.get());assertEquals(7,stopped.size());assertFalse(stopped.toString().contains("never-forward"));
            client.retry(id);assertEquals("POST /internal/v1/manheim/runs/"+id+"/retry",path.get());
            for(String invalid:java.util.List.of("1-1-1-1-1",id+"/stop","../sync","not-a-run")){
                assertEquals("INVALID_RUN",assertThrows(ApiProblem.class,()->client.stop(invalid)).code);
                assertEquals("INVALID_RUN",assertThrows(ApiProblem.class,()->client.retry(invalid)).code);
            }
            assertEquals(2,calls.get());
            for(String safe:java.util.List.of("RUN_NOT_FOUND","RUN_NOT_RETRYABLE","ACCOUNT_SCOPE_MISMATCH")){
                code.set(safe);var error=assertThrows(ApiProblem.class,()->client.retry(id));assertEquals(safe,error.code);assertEquals(409,error.status);
            }
            code.set("never-forward");assertEquals("CONNECTOR_UNAVAILABLE",assertThrows(ApiProblem.class,()->client.stop(id)).code);
        }finally{server.stop(0);}
    }
    @Test void connectionAttemptProxyCopiesOnlySafeDiagnosticValues()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        var body=new java.util.concurrent.atomic.AtomicReference<>("""
            {"lastConnectionAttempt":{"attemptedAt":"2026-11-06T12:00:00Z","outcome":"REJECTED","errorCode":"AUTH_REQUIRED",
            "upstreamStatus":401,"upstreamAuthError":"invalid_token","token":"never-forward","rawHeader":"never-forward","body":"never-forward"}}
            """);
        try{
            server.createContext("/",exchange->{byte[] bytes=body.get().getBytes(java.nio.charset.StandardCharsets.UTF_8);exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();});server.start();
            var attempt=client(server).status().path("lastConnectionAttempt");
            assertEquals(5,attempt.size());assertEquals(401,attempt.path("upstreamStatus").asInt());assertEquals("invalid_token",attempt.path("upstreamAuthError").asText());
            assertFalse(attempt.toString().contains("never-forward"));
            body.set("""
                {"lastConnectionAttempt":{"attemptedAt":"2026-11-06T12:00:00Z","outcome":"REJECTED","errorCode":"never-forward",
                "upstreamStatus":4294967697,"upstreamAuthError":"invalid_token, secret=never-forward"}}
                """);
            attempt=client(server).status().path("lastConnectionAttempt");
            assertTrue(attempt.path("upstreamStatus").isNull());assertTrue(attempt.path("upstreamAuthError").isNull());assertTrue(attempt.path("errorCode").isNull());
            assertFalse(attempt.toString().contains("never-forward"));
            body.set("{\"lastConnectionAttempt\":{\"outcome\":\"REJECTED\",\"attemptedAt\":\"secret\"}}");
            assertTrue(client(server).status().path("lastConnectionAttempt").isNull());
        }finally{server.stop(0);}
    }
    @Test void deadlineCoversAStalledBodyAfterHeadersHaveArrived()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        ExecutorService executor=Executors.newVirtualThreadPerTaskExecutor();
        CountDownLatch release=new CountDownLatch(1),headersSent=new CountDownLatch(1);
        try{
            server.setExecutor(executor);
            server.createContext("/",exchange->{
                try{
                    exchange.sendResponseHeaders(200,0);
                    exchange.getResponseBody().write('{');exchange.getResponseBody().flush();headersSent.countDown();
                    release.await(40,TimeUnit.SECONDS);
                }catch(InterruptedException interrupted){Thread.currentThread().interrupt();}
                finally{exchange.close();}
            });server.start();
            long started=System.nanoTime();
            ApiProblem error=assertTimeoutPreemptively(Duration.ofSeconds(30),()->assertThrows(ApiProblem.class,()->client(server).status()));
            assertEquals(0,headersSent.getCount());
            assertTrue(Duration.ofNanos(System.nanoTime()-started).toSeconds()>=24,"The response must stall after headers, not fail early.");
            assertEquals(503,error.status);assertEquals("CONNECTOR_UNAVAILABLE",error.code);
        }finally{release.countDown();server.stop(0);executor.shutdownNow();}
    }
}
