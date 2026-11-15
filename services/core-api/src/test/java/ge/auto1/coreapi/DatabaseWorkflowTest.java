package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.*;
import java.net.http.*;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import static org.junit.jupiter.api.Assertions.*;

/** Real HTTP/session/JDBC tests against isolated H2 MySQL compatibility mode, NOT real MySQL. */
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
 "spring.datasource.url=jdbc:h2:mem:auto1_workflow;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
 "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver",
 "AUTO1_BOOTSTRAP_USERNAME=fixture-owner","AUTO1_BOOTSTRAP_PASSWORD=fixture-owner-password",
 "spring.session.jdbc.cleanup-cron=-"
})
@ActiveProfiles("database")
class DatabaseWorkflowTest {
    static {
        if(System.getProperty("os.name").startsWith("Windows"))
            System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"auto1-test-no-unix-"+UUID.randomUUID()).toString());
    }
    @LocalServerPort int port;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    @Autowired PasswordEncoder passwords;
    HttpClient client;
    @BeforeEach void setup(){
        client=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        db.update("DELETE FROM audit_log");db.update("DELETE FROM public_listing");
        if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username='fixture-analyst'",Long.class)==0)
            db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,'ANALYST')",UUID.randomUUID().toString(),"fixture-analyst",passwords.encode("fixture-analyst-password"));
    }
    HttpResponse<String> send(String method,String path,String body,boolean csrf,String contentType)throws Exception{
        HttpRequest.Builder request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
        if(csrf){
            JsonNode token=json.readTree(send("GET","/api/v1/auth/csrf",null,false,null).body());
            request.header(token.get("headerName").asText(),token.get("token").asText());
        }
        if(contentType!=null)request.header("Content-Type",contentType);
        return client.send(request.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
    }
    HttpResponse<String> get(String path)throws Exception{return send("GET",path,null,false,null);}
    HttpResponse<String> post(String path,String body)throws Exception{return send("POST",path,body,true,"application/json");}
    void login(String role)throws Exception{
        var response=send("POST","/api/v1/auth/login","username=fixture-"+role+"&password=fixture-"+role+"-password",true,"application/x-www-form-urlencoded");
        assertEquals(200,response.statusCode(),response.body());
    }
    String body(){
        return """
          {"title":"Test vehicle","make":"Toyota","model":"Prius","year":2020,"price":"15000.50","currency":"USD","mileageKm":50000,
           "fuelType":"hybrid","transmission":"automatic","location":"Tbilisi","description":"Fixture only","imageUrl":null}
          """;
    }
    JsonNode create()throws Exception{
        var response=post("/api/v1/admin/listings",body());
        assertEquals(201,response.statusCode(),response.body());return json.readTree(response.body());
    }
    @Test void loginCsrfCookieSessionAndLogout()throws Exception{
        assertEquals(401,get("/api/v1/auth/me").statusCode());
        assertEquals(403,send("POST","/api/v1/auth/login","username=x&password=x",false,"application/x-www-form-urlencoded").statusCode());
        assertEquals(401,send("POST","/api/v1/auth/login","username=fixture-owner&password=wrong",true,"application/x-www-form-urlencoded").statusCode());
        login("owner");
        assertEquals("OWNER",json.readTree(get("/api/v1/auth/me").body()).get("role").asText());
        assertTrue(db.queryForObject("SELECT COUNT(*) FROM SPRING_SESSION WHERE PRINCIPAL_NAME='fixture-owner'",Long.class)>0);
        assertEquals(403,send("POST","/api/v1/admin/listings",body(),false,"application/json").statusCode());
        assertEquals(204,post("/api/v1/auth/logout","").statusCode());
        assertEquals(401,get("/api/v1/auth/me").statusCode());
    }
    @Test void lifecycleIsPersistedAndNeverAutopublishes()throws Exception{
        login("owner");JsonNode created=create();String id=created.get("id").asText();
        assertEquals("DRAFT",created.get("status").asText());
        assertEquals(404,get("/api/v1/catalog/"+id).statusCode());
        assertEquals(0,json.readTree(get("/api/v1/catalog").body()).get("total").asInt());
        assertEquals(200,post("/api/v1/admin/listings/"+id+"/publish","{\"revision\":1}").statusCode());
        assertEquals("published",json.readTree(get("/api/v1/catalog/"+id).body()).get("status").asText());
        assertEquals(200,post("/api/v1/admin/listings/"+id+"/hide","{\"revision\":2}").statusCode());
        assertEquals(404,get("/api/v1/catalog/"+id).statusCode());
        assertTrue(db.queryForObject("SELECT suppressed FROM public_listing WHERE id=?",Boolean.class,id));
        assertEquals(200,post("/api/v1/admin/listings/"+id+"/delete","{\"revision\":3}").statusCode());
        JsonNode restored=json.readTree(post("/api/v1/admin/listings/"+id+"/restore","{\"revision\":4}").body());
        assertEquals("DRAFT",restored.get("status").asText());
        assertEquals(404,get("/api/v1/catalog/"+id).statusCode());
        assertEquals(5,db.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_id=?",Integer.class,id));
    }
    @Test void optimisticRevisionAndUpdateSurviveRepositoryReads()throws Exception{
        login("owner");String id=create().get("id").asText();
        var request=json.readTree(body()).deepCopy();
        ((com.fasterxml.jackson.databind.node.ObjectNode)request).put("revision",1).put("title","Edited vehicle");
        assertEquals(200,send("PUT","/api/v1/admin/listings/"+id,request.toString(),true,"application/json").statusCode());
        assertEquals(409,send("PUT","/api/v1/admin/listings/"+id,request.toString(),true,"application/json").statusCode());
        assertEquals("Edited vehicle",db.queryForObject("SELECT title FROM public_listing WHERE id=?",String.class,id));
        assertEquals(1,json.readTree(get("/api/v1/admin/listings?q=Edited&status=DRAFT").body()).get("total").asInt());
    }
    @Test void analystCanReadButCannotWriteWithValidCsrf()throws Exception{
        login("analyst");
        assertEquals(200,get("/api/v1/admin/listings").statusCode());
        assertEquals(403,post("/api/v1/admin/listings",body()).statusCode());
    }
    @Test void rejectsInvalidFieldsAndInjectedMetadata()throws Exception{
        login("owner");
        assertEquals(400,post("/api/v1/admin/listings",body().replace("\"price\":\"15000.50\"","\"price\":\"-1\"")).statusCode());
        assertEquals(400,post("/api/v1/admin/listings",body().replace("\"imageUrl\":null","\"imageUrl\":\"javascript:alert(1)\"")).statusCode());
        assertEquals(400,post("/api/v1/admin/listings",body().replace("\"imageUrl\":null","\"imageUrl\":\"/relative.jpg\"")).statusCode());
        assertEquals(400,post("/api/v1/admin/listings",body().replace("\"price\":\"15000.50\"","\"price\":15000.50")).statusCode());
        assertEquals(400,post("/api/v1/admin/listings",body().replace("\"year\":2020","\"year\":2020.5")).statusCode());
        assertEquals(400,post("/api/v1/admin/listings",body().replace("\"imageUrl\":null","\"imageUrl\":null,\"status\":\"PUBLISHED\"")).statusCode());
        assertEquals(400,get("/api/v1/admin/listings?size=100000").statusCode());
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM public_listing",Integer.class));
    }
}
