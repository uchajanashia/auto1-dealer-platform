package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
 "spring.datasource.url=jdbc:h2:mem:manheim_proxy;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
 "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver",
 "AUTO1_BOOTSTRAP_USERNAME=proxy-owner","AUTO1_BOOTSTRAP_PASSWORD=proxy-owner-password",
 "MANHEIM_SERVICE_KEY=fixture-private-service-key-for-proxy-tests",
 "MANHEIM_ALLOW_INSECURE_INTERNAL=true","MANHEIM_POLL_INITIAL_DELAY_MS=3600000",
 "spring.session.jdbc.cleanup-cron=-"
})
@ActiveProfiles("database")
class ManheimConnectionProxyTest {
 static final HttpServer fixture;
 static volatile String submitted="",lastMethod="",lastPath="";
 static {
  if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"proxy-no-unix-"+UUID.randomUUID()).toString());
  try {
   fixture=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
   fixture.createContext("/internal/v1/manheim/",exchange->{
    submitted=new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8);lastMethod=exchange.getRequestMethod();lastPath=exchange.getRequestURI().getPath();
    String body="{\"state\":\"READY\",\"credentialConfigured\":true,\"credentialVersion\":1,\"endpointConfigured\":true,\"loginAvailable\":true,\"loginMode\":\"PASSWORD\",\"demoMode\":true,\"connected\":true,\"schedule\":{\"enabled\":false,\"intervalMinutes\":15,\"nextRunAt\":null,\"secret\":\"never-return\"},\"password\":\"never-return\",\"token\":\"never-return\"}";
    int status="fixture-private-service-key-for-proxy-tests".equals(exchange.getRequestHeaders().getFirst("X-Service-Key"))?200:401;
    byte[] bytes=body.getBytes(StandardCharsets.UTF_8);exchange.getResponseHeaders().set("Content-Type","application/json");exchange.sendResponseHeaders(status,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
   });fixture.start();
  }catch(Exception ex){throw new ExceptionInInitializerError(ex);}
 }
 @DynamicPropertySource static void configure(DynamicPropertyRegistry registry){registry.add("MANHEIM_CONNECTOR_URL",()->"http://127.0.0.1:"+fixture.getAddress().getPort());}
 @AfterAll static void stop(){fixture.stop(0);}
 @LocalServerPort int port;
 @Autowired ObjectMapper json;
 @Autowired JdbcTemplate db;
 @Autowired PasswordEncoder encoder;
 HttpClient browser;
 final String base="/api/v1/admin/sources/manheim";
 @BeforeEach void setup(){
  browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();submitted="";
  for(String role:List.of("ADMIN","MANAGER","ANALYST"))if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username=?",Long.class,"proxy-"+role.toLowerCase())==0)
   db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,?)",UUID.randomUUID().toString(),"proxy-"+role.toLowerCase(),encoder.encode("proxy-user-password"),role);
 }
 HttpResponse<String> call(String method,String path,String body,boolean csrf,String type)throws Exception{
  HttpRequest.Builder request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(csrf){JsonNode token=json.readTree(call("GET","/api/v1/auth/csrf",null,false,null).body());request.header(token.path("headerName").asText(),token.path("token").asText());}
  if(type!=null)request.header("Content-Type",type);
  return browser.send(request.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
 }
 HttpResponse<String> write(String method,String path,String body)throws Exception{return call(method,path,body,true,"application/json");}
 void login(String role)throws Exception{
  String password=role.equals("owner")?"proxy-owner-password":"proxy-user-password";
  assertEquals(200,call("POST","/api/v1/auth/login","username=proxy-"+role+"&password="+password,true,"application/x-www-form-urlencoded").statusCode());
 }
 @Test void ownerLoginIsCsrfProtectedAndSanitizesNestedSecrets()throws Exception{
  String credentials="{\"username\":\"source-user\",\"password\":\"source-password\"}";
  assertEquals(401,call("GET",base,null,false,null).statusCode());login("owner");
  assertEquals(403,call("POST",base+"/connect",credentials,false,"application/json").statusCode());
  var response=write("POST",base+"/connect",credentials);assertEquals(200,response.statusCode());
  assertEquals("source-password",json.readTree(submitted).path("password").asText());assertEquals("POST",lastMethod);
  assertTrue(lastPath.endsWith("/connect"));assertFalse(response.body().contains("source-password"));assertFalse(response.body().contains("never-return"));assertFalse(response.body().contains("\"password\""));
  assertTrue(json.readTree(response.body()).path("loginAvailable").asBoolean());
  assertEquals(200,write("POST",base+"/disconnect","{}").statusCode());assertTrue(lastPath.endsWith("/disconnect"));
 }
 @Test void staffCannotConnectButAdminCanManageSchedule()throws Exception{
  for(String role:List.of("admin","manager","analyst")){
   login(role);assertEquals(403,write("POST",base+"/connect","{\"username\":\"x\",\"password\":\"y\"}").statusCode());
   assertEquals(403,write("POST",base+"/disconnect","{}").statusCode());
   assertEquals(role.equals("admin")?200:403,write("PUT",base+"/schedule","{\"enabled\":true,\"intervalMinutes\":15}").statusCode());
   assertEquals(204,write("POST","/api/v1/auth/logout","{}").statusCode());
  }
 }
 @Test void badInputsNeverReachConnector()throws Exception{
  login("owner");submitted="sentinel";
  assertEquals(400,write("POST",base+"/connect","{\"username\":\"\",\"password\":\"x\"}").statusCode());
  for(String payload:List.of("{}","{\"enabled\":true,\"intervalMinutes\":1}","{\"enabled\":false,\"intervalMinutes\":1441}"))assertEquals(400,write("PUT",base+"/schedule",payload).statusCode());
  assertEquals("sentinel",submitted);
 }
 @Test void recoveryRequiresCsrfAndPrivilegedRoleAndProxiesActions()throws Exception{
  String id="00000000-0000-4000-8000-000000000001";
  for(String role:List.of("owner","admin","manager","analyst")){
   login(role);
   for(String action:List.of("stop","retry")){
    String route=base+"/runs/"+id+"/"+action;
    assertEquals(403,call("POST",route,"{}",false,"application/json").statusCode());
    boolean allowed=List.of("owner","admin").contains(role);
    var response=write("POST",route,"{}");assertEquals(allowed?202:403,response.statusCode());
    if(allowed){assertEquals("POST",lastMethod);assertTrue(lastPath.endsWith("/runs/"+id+"/"+action));assertFalse(response.body().contains("never-return"));}
   }
   assertEquals(204,write("POST","/api/v1/auth/logout","{}").statusCode());
  }
 }
}
