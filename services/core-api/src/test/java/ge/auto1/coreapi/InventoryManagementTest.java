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
 "spring.datasource.url=jdbc:h2:mem:inventory_management;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
 "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver",
 "AUTO1_BOOTSTRAP_USERNAME=fixture-owner","AUTO1_BOOTSTRAP_PASSWORD=fixture-owner-password",
 "MANHEIM_POLL_INITIAL_DELAY_MS=3600000","INVENTORY_RULE_INITIAL_DELAY_MS=3600000","spring.session.jdbc.cleanup-cron=-"
})
@ActiveProfiles("database")
class InventoryManagementTest {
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
    @Test void importedAlbumReachesPublishedDetailAndSurvivesMissingAlbum(){
        importedImages=List.of("https://images.test/front.jpg","https://images.test/rear.jpg");
        String source=add("Toyota","Camry",2022);
        var published=inventory.publish(source,inventory.get(source).revision(),"fixture-owner");
        assertEquals(importedImages,published.imageUrls());
        importedImages=List.of("https://images.test/new-front.jpg","https://images.test/interior.jpg");
        upsert(source,2,"Toyota","Camry",2022);
        assertEquals(importedImages,listings.get(published.id()).imageUrls());
        importedImages=null;upsert(source,3,"Toyota","Camry",2022);
        assertEquals(List.of("https://images.test/new-front.jpg","https://images.test/interior.jpg"),listings.get(published.id()).imageUrls());
    }
    BulkManagementService.Selection selection(String id){var item=inventory.get(id);return new BulkManagementService.Selection(id,item.revision(),item.managementRevision());}
    BulkManagementService.Response sourceBulk(String action,BulkManagementService.Selection... items){return bulk.source(new BulkManagementService.Input(action,List.of(items)),"fixture-owner");}
    InventoryRuleService.Input input(String action,boolean enabled,String make,Integer min){return new InventoryRuleService.Input("Newer cars",enabled,make,"",min,null,action,null);}
    @Test void inventoryFiltersAndSourceExclusionSurviveChangedImport(){
        String toyota=add("Toyota","Camry",2021);add("Toyota","Corolla",2020);add("Honda","Civic",2022);add("Toyota","Camry",null);
        assertEquals(1,inventory.list(0,20,"","manheim","toyota","CAMRY",2021,2021,"false").total());
        assertEquals(1,sourceBulk("EXCLUDE",selection(toyota)).succeeded());
        assertEquals(0,inventory.list(0,20,"","manheim","Toyota","Camry",2021,null,"false").total());
        upsert(toyota,2,"Toyota","Camry",2023);
        var updated=inventory.get(toyota);assertTrue(updated.excluded());assertEquals(2,updated.managementRevision());
        assertEquals(1,inventory.list(0,20,"","manheim","Toyota","",2021,null,"true").total());
        assertEquals("SOURCE_EXCLUDED",sourceBulk("PUBLISH",selection(toyota)).results().getFirst().code());
        assertEquals(1,sourceBulk("RESTORE",selection(toyota)).succeeded());assertFalse(inventory.get(toyota).excluded());
        assertThrows(ApiProblem.class,()->inventory.list(0,20,"","manheim","","",2023,2021,"false"));
    }
    @Test void bulkHasExplicitPartialResultsAndNeverSilentlyResurrects(){
        String first=add("Honda","Civic",2022),second=add("Honda","Civic",2024);
        var response=sourceBulk("PUBLISH",selection(first),new BulkManagementService.Selection(second,99L,1L));
        assertEquals(1,response.succeeded());assertEquals(1,response.failed());assertEquals("REVISION_CONFLICT",response.results().get(1).code());
        assertEquals(1,listings.catalog().total());
        var listing=listings.get(inventory.get(first).publicListingId());
        sourceBulk("EXCLUDE",selection(first));assertEquals(1,listings.catalog().total(),"Inventory exclusion does not delete the separately managed public listing");
        var hidden=bulk.listings(new BulkManagementService.Input("HIDE",List.of(new BulkManagementService.Selection(listing.id(),listing.revision(),null))),"fixture-owner");
        assertEquals(1,hidden.succeeded());assertEquals(0,listings.catalog().total());
        sourceBulk("RESTORE",selection(first));assertEquals("ALREADY_LINKED",sourceBulk("PUBLISH",selection(first)).results().getFirst().code());
        var stale=selection(second);sourceBulk("EXCLUDE",stale);assertEquals("REVISION_CONFLICT",sourceBulk("RESTORE",stale).results().getFirst().code());
        assertThrows(ApiProblem.class,()->sourceBulk("PUBLISH",selection(second),selection(second)));
    }
    @Test void onlyExplicitEnabledPublicationRulesPublishMatchingUnlinkedVehicles(){
        String old=add("Honda","Civic",2018),eligible=add("Honda","Civic",2022),excluded=add("Honda","Civic",2024),unknown=add("Honda","Civic",null);
        sourceBulk("EXCLUDE",selection(excluded));
        var manual=rules.create(input(null,true,"Honda",2021),"fixture-owner");rules.evaluateRule(manual.id());assertEquals(0,listings.catalog().total());
        var preview=rules.preview(input("PUBLISH",true,"honda",2021));assertEquals(1,preview.matched());assertEquals(1,preview.totalEligible());
        var disabled=rules.create(input("PUBLISH",false,"Honda",2021),"fixture-owner");rules.evaluateRule(disabled.id());assertEquals(0,listings.catalog().total());
        var active=rules.update(disabled.id(),new InventoryRuleService.Input("Newer Hondas",true,"Honda","Civic",2021,null,"PUBLISH",disabled.revision()),"fixture-owner");
        rules.evaluateRule(active.id());assertEquals(1,listings.catalog().total());
        assertNull(inventory.get(old).publicListingId());assertNull(inventory.get(unknown).publicListingId());
        var publicCar=listings.get(inventory.get(eligible).publicListingId());
        listings.transition(publicCar.id(),"hide",publicCar.revision(),"fixture-owner");upsert(eligible,2,"Honda","Civic",2023);rules.evaluateRule(active.id());
        assertEquals(0,listings.catalog().total());assertEquals("HIDDEN",listings.get(publicCar.id()).status());
        assertThrows(ApiProblem.class,()->rules.create(input("PUBLISH",true,"",null),"fixture-owner"));
        rules.delete(active.id(),active.revision(),"fixture-owner");assertTrue(rules.list().items().stream().noneMatch(r->r.id().equals(active.id())));
    }
    @Test void ruleBatchesAreBoundedAndContinueThroughDurableCursor(){
        for(int i=0;i<101;i++)add("Ford","Focus",2022);
        var rule=rules.create(input("PUBLISH",true,"Ford",2021),"fixture-owner");
        rules.evaluateRule(rule.id());assertEquals(100,listings.catalog().total());
        assertFalse(db.queryForObject("SELECT cursor_id FROM inventory_rule WHERE id=?",String.class,rule.id()).isEmpty());
        rules.evaluateRule(rule.id());assertEquals(101,listings.catalog().total());
        rules.evaluateRule(rule.id());assertEquals(101,listings.catalog().total());
        assertEquals(101,db.queryForObject("SELECT published_count FROM inventory_rule WHERE id=?",Long.class,rule.id()));
    }
    @Test void publicFiltersAndBulkDeleteRetainDealerSnapshotAndSuppression(){
        String source=add("Toyota","Camry",2022);var publicCar=inventory.publish(source,1L,"fixture-owner");
        publicCar=listings.update(publicCar.id(),new ListingService.Input("Dealer title","Toyota","Camry",2022,"18000.00","USD",12000L,"Petrol","Automatic","US","",null,publicCar.revision()),"fixture-owner");
        assertEquals(1,listings.list(0,20,"","PUBLISHED","Toyota","Camry",2021,2023).total());
        var deleted=bulk.listings(new BulkManagementService.Input("DELETE",List.of(new BulkManagementService.Selection(publicCar.id(),publicCar.revision(),null))),"fixture-owner");assertEquals(1,deleted.succeeded());
        var rule=rules.create(input("PUBLISH",true,"Toyota",2021),"fixture-owner");upsert(source,2,"Toyota","Camry",2024);rules.evaluateRule(rule.id());
        var result=listings.get(publicCar.id());assertEquals("DELETED",result.status());assertEquals("Dealer title",result.title());assertEquals("18000.00",result.price());
    }
    @Test void sourceRefreshPreservesDealerMediaAndDrivetrainEvenWithoutWholeSnapshotOverride(){
        String source=add("Toyota","Camry",2022);var publicCar=inventory.publish(source,1L,"fixture-owner");
        db.update("UPDATE public_listing SET drive_type='AWD',video_url='https://media.example/car.mp4' WHERE id=?",publicCar.id());
        upsert(source,2,"Toyota","Camry",2024);
        var result=listings.get(publicCar.id());assertEquals(2024,result.year());assertEquals("AWD",result.driveType());assertEquals("https://media.example/car.mp4",result.videoUrl());
    }
    @Test void rulesAndBulkWritesRequireRolesAndCsrf()throws Exception{
        if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username='fixture-analyst'",Long.class)==0)db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,'ANALYST')",UUID.randomUUID().toString(),"fixture-analyst",passwords.encode("fixture-analyst-password"));
        HttpClient browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        assertEquals(401,http(browser,"GET","/api/v1/admin/import-rules",null,false).statusCode());
        login(browser,"analyst");assertEquals(200,http(browser,"GET","/api/v1/admin/import-rules",null,false).statusCode());
        String body=json.writeValueAsString(input("PUBLISH",true,"Honda",2021));
        assertEquals(403,http(browser,"POST","/api/v1/admin/import-rules",body,true).statusCode());
        assertEquals(403,http(browser,"POST","/api/v1/admin/source-listings/bulk","{}",true).statusCode());
        http(browser,"POST","/api/v1/auth/logout","",true);login(browser,"owner");
        assertEquals(403,http(browser,"POST","/api/v1/admin/import-rules",body,false).statusCode());
        assertEquals(201,http(browser,"POST","/api/v1/admin/import-rules",body,true).statusCode());
    }
    List<VehicleFilters.Group> grouped(){return List.of(
        new VehicleFilters.Group(List.of(" BMW ","bmw"),List.of("X5","X3"),2020,2023),
        new VehicleFilters.Group(List.of("Mercedes-Benz"),List.of("E-Class"),2018,2021));}
    SourceInventoryService.Search search(List<VehicleFilters.Group> groups){return new SourceInventoryService.Search(0,20,"","manheim","false",groups);}
    InventoryRuleService.Input groupedRule(List<VehicleFilters.Group> groups,String action,Long revision){return new InventoryRuleService.Input("Two ranges",true,null,null,null,null,action,revision,groups);}
    @Test void groupedSearchKeepsMakeModelYearCorrelatedAndRulesUseTheSamePredicate(){
        String bmw=add("BMW","X5",2023),mercedes=add("Mercedes-Benz","E-Class",2018),x3=add("BMW","X3",2020);
        String wrongBmwYear=add("BMW","X5",2018),wrongMercedesYear=add("Mercedes-Benz","E-Class",2023);
        add("BMW","E-Class",2022);add("Mercedes-Benz","X5",2020);add("BMW","X3",null);
        String excluded=add("BMW","X5",2021);sourceBulk("EXCLUDE",selection(excluded));
        var result=inventory.search(search(grouped()));assertEquals(3,result.total());
        assertEquals(Set.of(bmw,mercedes,x3),new HashSet<>(result.items().stream().map(SourceInventoryService.Item::id).toList()));
        for(var item:inventory.list(0,20,"","manheim").items())assertEquals(result.items().stream().anyMatch(match->match.id().equals(item.id())),VehicleFilters.matches(VehicleFilters.normalize(grouped()),item));
        assertEquals(3,rules.preview(groupedRule(grouped(),"PUBLISH",null)).matched());
        var rule=rules.create(groupedRule(grouped(),"PUBLISH",null),"fixture-owner");
        assertEquals(List.of("BMW"),rule.filterGroups().getFirst().makes());
        rules.evaluateRule(rule.id());assertEquals(3,listings.catalog().total());
        assertNull(inventory.get(wrongBmwYear).publicListingId());assertNull(inventory.get(wrongMercedesYear).publicListingId());assertNull(inventory.get(excluded).publicListingId());
        var published=listings.get(inventory.get(bmw).publicListingId());listings.transition(published.id(),"hide",published.revision(),"fixture-owner");
        upsert(bmw,2,"BMW","X5",2022);rules.evaluateRule(rule.id());assertEquals(2,listings.catalog().total());
        var roundTrip=rules.list().items().getFirst();assertEquals(rule.filterGroups(),roundTrip.filterGroups());
        var updated=rules.update(rule.id(),groupedRule(List.of(new VehicleFilters.Group(List.of("BMW"),List.of("X5"),2024,null)),"INVENTORY",rule.revision()),"fixture-owner");
        assertEquals(2024,updated.filterGroups().getFirst().yearMin());assertEquals(0,rules.preview(groupedRule(updated.filterGroups(),"INVENTORY",null)).matched());
    }
    @Test void emptyMalformedAndOversizedGroupsFailClosedButEmptySearchMatchesAll(){
        add("Toyota","Camry",2022);assertEquals(1,inventory.search(search(List.of())).total());
        assertThrows(ApiProblem.class,()->rules.preview(groupedRule(List.of(),"PUBLISH",null)));
        List<List<VehicleFilters.Group>> bad=List.of(
            List.of(new VehicleFilters.Group(List.of(),List.of(),null,null)),
            List.of(new VehicleFilters.Group(List.of("BMW"),List.of(),2023,2020)),
            List.of(new VehicleFilters.Group(List.of(""),List.of(),null,null)),
            List.of(new VehicleFilters.Group(Collections.nCopies(51,"BMW"),List.of(),null,null)),
            List.of(new VehicleFilters.Group(List.of("B".repeat(81)),List.of(),null,null)),
            Collections.nCopies(11,new VehicleFilters.Group(List.of("BMW"),List.of(),null,null)));
        for(var groups:bad){assertThrows(ApiProblem.class,()->inventory.search(search(groups)));assertThrows(ApiProblem.class,()->rules.preview(groupedRule(groups,"PUBLISH",null)));}
        assertThrows(ApiProblem.class,()->rules.preview(new InventoryRuleService.Input("Mixed",true,"Toyota",null,null,null,"PUBLISH",null,grouped())));
        // User text is always a bound SQL parameter, not executable SQL.
        assertEquals(0,inventory.search(search(List.of(new VehicleFilters.Group(List.of("' OR 1=1 --"),List.of(),null,null)))).total());
    }
    @Test void legacyRulesWithNullGroupedColumnRetainTheirExactPredicate(){
        String matches=add("Toyota","Camry",2022);add("Toyota","Corolla",2022);add("Toyota","Camry",2018);
        String id=UUID.randomUUID().toString();
        db.update("INSERT INTO inventory_rule(id,name,enabled,make,model,year_min,year_max,action,created_by) VALUES(?, 'Legacy',TRUE,'Toyota','Camry',2021,2023,'PUBLISH','fixture-owner')",id);
        var legacy=rules.list().items().getFirst();assertEquals(1,legacy.filterGroups().size());assertEquals(List.of("Toyota"),legacy.filterGroups().getFirst().makes());
        rules.evaluateRule(id);assertEquals(1,listings.catalog().total());assertNotNull(inventory.get(matches).publicListingId());
        var updated=rules.update(id,new InventoryRuleService.Input("Legacy edited",false,"Toyota","Camry",2022,2022,"INVENTORY",legacy.revision()),"fixture-owner");
        assertEquals(2022,updated.filterGroups().getFirst().yearMin());assertNotNull(db.queryForObject("SELECT filter_groups FROM inventory_rule WHERE id=?",String.class,id));
    }
    @Test void filterOptionsIncludeAllInventoryPagesAndSearchHasReadRolesPlusCsrf()throws Exception{
        for(int i=0;i<21;i++)add("BMW","X"+i,2022);add("Mercedes-Benz","E-Class",2019);
        var options=inventory.filterOptions();assertEquals(2,options.makes().size());assertEquals(21,options.makes().stream().filter(m->m.name().equals("BMW")).findFirst().orElseThrow().models().size());assertFalse(options.truncated());
        if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username='fixture-analyst'",Long.class)==0)db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,'ANALYST')",UUID.randomUUID().toString(),"fixture-analyst",passwords.encode("fixture-analyst-password"));
        HttpClient browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        assertEquals(401,http(browser,"GET","/api/v1/admin/source-listings/filter-options",null,false).statusCode());
        login(browser,"analyst");String body=json.writeValueAsString(search(grouped()));
        assertEquals(403,http(browser,"POST","/api/v1/admin/source-listings/search",body,false).statusCode());
        var response=http(browser,"POST","/api/v1/admin/source-listings/search",body,true);assertEquals(200,response.statusCode());assertEquals(3,json.readTree(response.body()).path("total").asInt());
        assertEquals(200,http(browser,"GET","/api/v1/admin/source-listings/filter-options",null,false).statusCode());
        assertEquals(403,http(browser,"POST","/api/v1/admin/source-listings/bulk","{}",true).statusCode());
    }
    ListingService.Listing listing(String make,String model,Integer year){return listings.create(new ListingService.Input(make+" "+model,make,model,year,"12000.00","USD",null,"","","","",null,null),"fixture-owner");}
    @Test void groupedListingSearchPreservesStatusPaginationAndPublicCatalog(){
        var bmw=listing("BMW","X5",2020);bmw=listings.transition(bmw.id(),"publish",bmw.revision(),"fixture-owner");
        var hidden=listing("BMW","X3",2023);hidden=listings.transition(hidden.id(),"publish",hidden.revision(),"fixture-owner");listings.transition(hidden.id(),"hide",hidden.revision(),"fixture-owner");
        var draft=listing("Mercedes-Benz","E-Class",2018);
        var deleted=listing("Mercedes-Benz","E-Class",2020);listings.transition(deleted.id(),"delete",deleted.revision(),"fixture-owner");
        var wrongYear=listing("BMW","X5",2018);listings.transition(wrongYear.id(),"publish",wrongYear.revision(),"fixture-owner");
        var unknownYear=listing("BMW","X3",null);listings.transition(unknownYear.id(),"publish",unknownYear.revision(),"fixture-owner");
        var first=listings.search(new ListingService.Search(0,2,"","",grouped()));
        var second=listings.search(new ListingService.Search(1,2,"","",grouped()));
        assertEquals(4,first.total());assertEquals(4,second.total());assertEquals(2,first.items().size());assertEquals(2,second.items().size());
        var ids=new HashSet<>(first.items().stream().map(ListingService.Listing::id).toList());ids.addAll(second.items().stream().map(ListingService.Listing::id).toList());
        assertEquals(Set.of(bmw.id(),hidden.id(),draft.id(),deleted.id()),ids);
        assertEquals(1,listings.search(new ListingService.Search(0,20,"BMW","PUBLISHED",grouped())).total());
        assertEquals(0,listings.search(new ListingService.Search(0,20,"Mercedes","PUBLISHED",grouped())).total());
        assertEquals(1,listings.search(new ListingService.Search(0,20,"","DELETED",grouped())).total());
        assertEquals(6,listings.search(new ListingService.Search(null,null,null,null,List.of())).total());
        assertEquals(1,listings.list(0,20,"","PUBLISHED","BMW","X5",2020,2020).total());
        assertEquals(3,listings.catalog().total(),"Admin search does not narrow or expose nonpublished public catalog entries");
        String hiddenId=hidden.id();assertThrows(ApiProblem.class,()->listings.detail(hiddenId));assertThrows(ApiProblem.class,()->listings.detail(draft.id()));
        assertThrows(ApiProblem.class,()->listings.search(new ListingService.Search(0,20,"","unknown",grouped())));
        assertThrows(ApiProblem.class,()->listings.search(new ListingService.Search(-1,20,"","",grouped())));
        assertThrows(ApiProblem.class,()->listings.search(new ListingService.Search(0,20,"","",List.of(new VehicleFilters.Group(List.of(),List.of(),null,null)))));
        var options=listings.filterOptions();assertFalse(options.truncated());assertEquals(2,options.makes().size());
        assertEquals(List.of("X3","X5"),options.makes().stream().filter(m->m.name().equals("BMW")).findFirst().orElseThrow().models());
    }
    @Test void groupedListingReadEndpointsAllowAnalystButStillRequireAuthenticationAndCsrf()throws Exception{
        listing("BMW","X5",2022);
        if(db.queryForObject("SELECT COUNT(*) FROM app_user WHERE username='fixture-analyst'",Long.class)==0)db.update("INSERT INTO app_user(id,username,password_hash,role) VALUES(?,?,?,'ANALYST')",UUID.randomUUID().toString(),"fixture-analyst",passwords.encode("fixture-analyst-password"));
        HttpClient browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        assertEquals(401,http(browser,"GET","/api/v1/admin/listings/filter-options",null,false).statusCode());login(browser,"analyst");
        String body=json.writeValueAsString(new ListingService.Search(0,20,"","DRAFT",grouped()));
        assertEquals(403,http(browser,"POST","/api/v1/admin/listings/search",body,false).statusCode());
        var response=http(browser,"POST","/api/v1/admin/listings/search",body,true);assertEquals(200,response.statusCode());assertEquals(1,json.readTree(response.body()).path("total").asInt());
        assertEquals(200,http(browser,"GET","/api/v1/admin/listings/filter-options",null,false).statusCode());
        assertEquals(403,http(browser,"POST","/api/v1/admin/listings","{}",true).statusCode());
        assertEquals(0,json.readTree(http(browser,"GET","/api/v1/catalog",null,false).body()).path("total").asInt());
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
