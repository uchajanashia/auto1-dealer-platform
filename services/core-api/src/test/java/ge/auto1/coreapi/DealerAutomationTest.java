package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.net.http.*;
import java.nio.file.Path;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
 "spring.datasource.url=jdbc:h2:mem:dealer_automation;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
 "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver",
 "AUTO1_BOOTSTRAP_USERNAME=fixture-owner","AUTO1_BOOTSTRAP_PASSWORD=fixture-owner-password",
 "MANHEIM_POLL_INITIAL_DELAY_MS=3600000","INVENTORY_RULE_INITIAL_DELAY_MS=3600000","spring.session.jdbc.cleanup-cron=-"
})
@ActiveProfiles("database")
class DealerAutomationTest {
    static {if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+UUID.randomUUID()).toString());}
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;
    @Autowired SourceInventoryService inventory;
    @Autowired ListingService listings;
    @Autowired BulkManagementService bulk;
    @Autowired InventoryRuleService rules;
    @Autowired PasswordEncoder passwords;
    @LocalServerPort int port;
    long sequence;
    List<String> importedImages;
    @BeforeEach void clear(){
        db.update("DELETE FROM inventory_rule");db.update("DELETE FROM audit_log");db.update("DELETE FROM public_listing");db.update("DELETE FROM source_projection");db.update("DELETE FROM event_inbox");db.update("UPDATE connector_cursor SET last_sequence=0 WHERE source='manheim'");sequence=0;importedImages=null;
    }
    String add(String make,String model,Integer year){String id=UUID.randomUUID().toString();upsert(id,1,make,model,year);return id;}
    void upsert(String id,long revision,String make,String model,Integer year){
        ObjectNode page=json.createObjectNode(),event=page.putArray("items").addObject();event.put("sequence",++sequence).put("eventId",UUID.randomUUID().toString()).put("sourceId",id).put("revision",revision);
        ObjectNode data=event.putObject("data");data.put("externalListingId","LOT-"+id).put("title",make+" "+model).put("make",make).put("model",model);
        if(year==null)data.putNull("year");else data.put("year",year);
        data.put("price","12500.00").put("currency","USD").put("mileageKm",10000).put("fuelType","Petrol").put("transmission","Automatic").put("location","US").put("description","").putNull("imageUrl").put("sourceState","ACTIVE");
        if(importedImages!=null){data.put("imageUrl",importedImages.getFirst());data.set("imageUrls",json.valueToTree(importedImages));}
        page.put("nextCursor",sequence);inventory.applyPage(page,sequence-1);
    }

    InventoryRuleService.Input rule(String action,List<VehicleFilters.Group> groups,AutomationConditions c){return new InventoryRuleService.Input("Dealer "+action,true,null,null,null,null,action,null,groups,c);}
    List<VehicleFilters.Group> hondas(){return List.of(new VehicleFilters.Group(List.of("Honda"),List.of(),2020,null));}
    long published(){return db.queryForObject("SELECT COUNT(*) FROM public_listing WHERE publication_state='PUBLISHED'",Long.class);}
    @Test void legacyMetadataBackfillIsResumableAndDoesNotPublishOrChangeExclusions()throws Exception{
        String a=add("Honda","Civic",2022),b=add("Toyota","Camry",2023);
        var item=inventory.get(b);inventory.visibility(b,item.revision(),item.managementRevision(),true,"fixture-owner");
        db.update("UPDATE source_projection SET automation_ready=FALSE,automation_price=NULL,automation_mileage=NULL");
        inventory.indexAutomationValues().run(null);
        assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM source_projection WHERE automation_ready=TRUE AND automation_price=12500 AND automation_mileage=10000",Long.class));
        assertTrue(inventory.get(b).excluded());assertEquals(0,published());
        inventory.indexAutomationValues().run(null);assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM source_projection",Long.class));
    }
    @Test void exceptionWinsRegardlessOfEvaluationOrderAndNeverDeletesExistingCars(){
        String a=add("Honda","Civic",2022),b=add("Honda","Accord",2023);
        var car=inventory.publish(a,1L,"fixture-owner");
        var block=rules.create(rule("EXCLUDE",hondas(),null),"fixture-owner");
        var publish=rules.create(rule("PUBLISH",hondas(),null),"fixture-owner");
        var preview=rules.preview(rule("PUBLISH",hondas(),null));assertEquals(2,preview.matched());assertEquals(0,preview.totalEligible());assertEquals(1,preview.blocked());
        rules.evaluateRule(publish.id());assertEquals(1,published());assertNull(inventory.get(b).publicListingId());
        rules.evaluateRule(block.id());assertEquals("PUBLISHED",listings.get(car.id()).status());
        rules.delete(block.id(),block.revision(),"fixture-owner");rules.evaluateRule(publish.id());assertEquals(2,published());
    }
    @Test void removalRuleHidesAndManualSuppressionSurvivesRuleDeletionAndReimport(){
        String id=add("Honda","Civic",2022);var car=inventory.publish(id,1L,"fixture-owner");
        var hide=rules.create(rule("HIDE",hondas(),null),"fixture-owner");
        var publish=rules.create(rule("PUBLISH",hondas(),null),"fixture-owner");
        assertEquals(1,rules.preview(rule("HIDE",hondas(),null)).totalEligible());
        rules.runNow(hide.id(),hide.revision());assertEquals(0,published());assertEquals("HIDDEN",listings.get(car.id()).status());
        assertTrue(db.queryForObject("SELECT suppressed FROM public_listing WHERE id=?",Boolean.class,car.id()));
        assertEquals(1,rules.list().items().stream().filter(r->r.id().equals(hide.id())).findFirst().orElseThrow().affectedCount());
        rules.evaluateRule(hide.id());assertEquals(1,rules.list().items().stream().filter(r->r.id().equals(hide.id())).findFirst().orElseThrow().affectedCount());
        rules.delete(hide.id(),hide.revision(),"fixture-owner");upsert(id,2,"Honda","Civic",2023);rules.evaluateRule(publish.id());assertEquals(0,published());
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor=? AND action='HIDE'",Long.class,"rule:"+hide.id()));
        var reason=rules.explain(id);assertTrue(reason.hiddenOrDeleted());assertEquals("HIDE",reason.lastAction());assertEquals("Dealer HIDE",reason.lastRule());
        var hidden=listings.get(car.id());listings.transition(car.id(),"restore",hidden.revision(),"fixture-owner");
        var restored=rules.explain(id);assertEquals("RESTORE",restored.lastAction());assertNull(restored.lastRule());assertFalse(restored.hiddenOrDeleted());
    }
    @Test void detailedConditionsAreSharedByPreviewAndExecutionAndUnknownValuesDoNotMatch(){
        String a=add("Honda","Civic",2022),b=add("Honda","Civic",2022),c=add("Honda","Civic",2022),d=add("Honda","Civic",2022);
        db.update("UPDATE source_projection SET automation_currency='EUR' WHERE id=?",b);
        db.update("UPDATE source_projection SET automation_mileage=NULL WHERE id=?",c);
        var cond=new AutomationConditions(new java.math.BigDecimal("10000"),new java.math.BigDecimal("15000"),"USD",0L,20000L,"Petrol","Automatic","US",null,null,null,List.of(d));
        assertEquals(1,rules.preview(rule("PUBLISH",hondas(),cond)).totalEligible());
        var r=rules.create(rule("PUBLISH",hondas(),cond),"fixture-owner");rules.evaluateRule(r.id());assertEquals(1,published());assertNotNull(inventory.get(a).publicListingId());assertNull(inventory.get(b).publicListingId());assertNull(inventory.get(c).publicListingId());assertNull(inventory.get(d).publicListingId());
    }
    @Test void vinOnlyAndSelectedVehicleRulesSupportExceptions(){
        String a=add("Honda","Civic",2022),b=add("Toyota","Camry",2022);
        db.update("UPDATE source_projection SET automation_vin='TESTVIN001' WHERE id=?",a);
        var vin=new AutomationConditions(null,null,null,null,null,null,null,null,List.of("testvin001"),null,null,null);
        var r=rules.create(rule("PUBLISH",List.of(),vin),"fixture-owner");assertEquals(1,rules.preview(rule("PUBLISH",List.of(),vin)).matched());rules.evaluateRule(r.id());assertEquals(1,published());
        var ids=new AutomationConditions(null,null,null,null,null,null,null,null,null,null,List.of(b),null);
        var block=rules.create(rule("EXCLUDE",List.of(),ids),"fixture-owner");
        var p=rules.create(rule("PUBLISH",List.of(new VehicleFilters.Group(List.of("Toyota"),List.of(),null,null)),null),"fixture-owner");rules.evaluateRule(p.id());assertNull(inventory.get(b).publicListingId());assertTrue(rules.list().items().stream().filter(x->x.id().equals(block.id())).findFirst().orElseThrow().conditions().sourceIds().contains(b));
    }
    @Test void nullYearInExclusionDoesNotBlockUnrelatedUnknownYearAndDisabledRulesDoNothing(){
        String a=add("Toyota","Camry",null);
        rules.create(rule("EXCLUDE",List.of(new VehicleFilters.Group(List.of("Honda"),List.of(),2020,null)),null),"fixture-owner");
        var p=rules.create(rule("PUBLISH",List.of(new VehicleFilters.Group(List.of("Toyota"),List.of(),null,null)),null),"fixture-owner");rules.evaluateRule(p.id());assertEquals(1,published());
        var hide=rules.create(new InventoryRuleService.Input("Disabled",false,"Toyota",null,null,null,"HIDE",null),"fixture-owner");rules.evaluateRule(hide.id());assertEquals(1,published());assertThrows(ApiProblem.class,()->rules.runNow(hide.id(),hide.revision()));assertThrows(ApiProblem.class,()->rules.runNow(p.id(),99L));
    }
    @Test void hideUsesStoredInventoryWithoutPreviewOrActiveSourceAndIgnoresUnrelatedIndexing(){
        String id=add("Honda","Civic",2022);
        inventory.publish(id,1L,"fixture-owner");
        db.update("UPDATE source_projection SET source_state='UNAVAILABLE' WHERE id=?",id);
        String other=add("Toyota","Camry",2021);
        db.update("UPDATE source_projection SET automation_ready=FALSE WHERE id=?",other);
        var hide=rules.create(rule("HIDE",hondas(),null),"fixture-owner");
        assertEquals(1,rules.preview(rule("HIDE",hondas(),null)).totalEligible());
        rules.runNow(hide.id(),hide.revision());
        assertEquals(0,published());
        assertEquals("HIDDEN",inventory.get(id).publicationStatus());
    }

    @Test void conditionsFailClosedAndCannotCreateBlanketDestructiveRule(){
        assertThrows(ApiProblem.class,()->rules.create(rule("HIDE",List.of(),null),"fixture-owner"));
        assertThrows(ApiProblem.class,()->rules.create(rule("EXCLUDE",List.of(),new AutomationConditions(null,null,null,null,null,null,null,null,null,List.of("ABC"),null,null)),"fixture-owner"));
        assertThrows(ApiProblem.class,()->AutomationConditions.normalize(new AutomationConditions(new java.math.BigDecimal("5"),null,null,null,null,null,null,null,null,null,null,null)));
        assertThrows(ApiProblem.class,()->AutomationConditions.normalize(new AutomationConditions(null,null,null,20L,10L,null,null,null,null,null,null,null)));
        assertThrows(ApiProblem.class,()->AutomationConditions.normalize(new AutomationConditions(null,null,null,null,null,null,null,null,null,null,List.of("bad-id"),null)));
    }
    @Test void changedSourceIsReevaluatedWithoutRestoringManualExclusions(){
        String a=add("Honda","Civic",2018),b=add("Honda","Civic",2022);
        var item=inventory.get(b);inventory.visibility(b,item.revision(),item.managementRevision(),true,"fixture-owner");
        var p=rules.create(rule("PUBLISH",hondas(),null),"fixture-owner");rules.evaluateRule(p.id());assertEquals(0,published());
        upsert(a,2,"Honda","Civic",2022);upsert(b,2,"Honda","Civic",2023);rules.evaluateRule(p.id());assertEquals(1,published());assertNull(inventory.get(b).publicListingId());
    }
    @Test void batchesContinueAndRepeatWithoutDuplicatePublications(){
        for(int i=0;i<101;i++)add("Honda","Civic",2022);
        var p=rules.create(rule("PUBLISH",hondas(),null),"fixture-owner");rules.evaluateRule(p.id());assertEquals(100,published());rules.evaluateRule(p.id());assertEquals(101,published());rules.evaluateRule(p.id());assertEquals(101,published());
        var hide=rules.create(rule("HIDE",hondas(),null),"fixture-owner");rules.evaluateRule(hide.id());assertEquals(0,published());rules.evaluateRule(hide.id());assertEquals(0,published());
        assertEquals(101,db.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor=? AND action='HIDE'",Long.class,"rule:"+hide.id()));
        assertEquals(101,db.queryForObject("SELECT COUNT(*) FROM public_listing WHERE suppressed=TRUE AND publication_state='HIDDEN' AND revision=2",Long.class));
    }

    @Test void runAndExplanationEndpointsEnforceRolesAndCsrf()throws Exception{
        String id=add("Honda","Civic",2022);
        var r=rules.create(rule("PUBLISH",hondas(),null),"fixture-owner");
        if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username='fixture-analyst'",Long.class)==0)db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,'ANALYST')",UUID.randomUUID().toString(),"fixture-analyst",passwords.encode("fixture-analyst-password"));
        HttpClient browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        String endpoint="/api/v1/admin/import-rules/"+r.id()+"/run";
        assertEquals(401,http(browser,"POST",endpoint,"{\"revision\":1}",true).statusCode());
        login(browser,"analyst");assertEquals(403,http(browser,"POST",endpoint,"{\"revision\":1}",true).statusCode());
        assertEquals(200,http(browser,"GET","/api/v1/admin/source-listings/"+id+"/automation",null,false).statusCode());
        http(browser,"POST","/api/v1/auth/logout","",true);login(browser,"owner");
        assertEquals(403,http(browser,"POST",endpoint,"{\"revision\":1}",false).statusCode());
        assertEquals(200,http(browser,"POST",endpoint,"{\"revision\":1}",true).statusCode());assertEquals(1,published());
    }
    void login(HttpClient browser,String role)throws Exception{
        JsonNode csrf=json.readTree(http(browser,"GET","/api/v1/auth/csrf",null,false).body());
        var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/auth/login")).header(csrf.path("headerName").asText(),csrf.path("token").asText()).header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString("username=fixture-"+role+"&password=fixture-"+role+"-password")).build();assertEquals(200,browser.send(request,HttpResponse.BodyHandlers.ofString()).statusCode());
    }
    HttpResponse<String> http(HttpClient browser,String method,String path,String body,boolean csrf)throws Exception{
        var builder=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
        if(csrf){JsonNode token=json.readTree(http(browser,"GET","/api/v1/auth/csrf",null,false).body());builder.header(token.path("headerName").asText(),token.path("token").asText());}
        if(body!=null)builder.header("Content-Type","application/json");
        return browser.send(builder.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
    }
}
