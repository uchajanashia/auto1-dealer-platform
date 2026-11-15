package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:public_catalog;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
 "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver",
 "MANHEIM_CONNECTOR_URL=","MANHEIM_POLL_INITIAL_DELAY_MS=3600000","INVENTORY_RULE_INITIAL_DELAY_MS=3600000","spring.session.jdbc.cleanup-cron=-"})
@AutoConfigureMockMvc @ActiveProfiles("database")
class PublicCatalogSearchTest {
    @Autowired MockMvc mvc;@Autowired JdbcTemplate db;@Autowired ObjectMapper json;@Autowired ListingService listings;@Autowired SourceInventoryService inventory;
    @BeforeEach void clear(){db.update("DELETE FROM audit_log");db.update("DELETE FROM public_listing");db.update("DELETE FROM source_projection");}
    String row(String title,String make,String model,Integer year,String price,String currency,Long mileage,String state){
        String id=UUID.randomUUID().toString();
        db.update("INSERT INTO public_listing(id,title,make,model,model_year,price,currency,mileage_km,fuel_type,transmission,location,publication_state,created_at) VALUES(?,?,?,?,?,?,?,?,'Hybrid','Automatic','Tbilisi',?,?)",
            id,title,make,model,year,price,currency,mileage,state,Timestamp.from(Instant.parse("2026-11-07T00:00:00Z")));return id;
    }
    JsonNode query(String... pairs)throws Exception{
        var request=get("/api/v1/catalog");for(int i=0;i<pairs.length;i+=2)request.param(pairs[i],pairs[i+1]);
        return json.readTree(mvc.perform(request).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andReturn().getResponse().getContentAsString());
    }
    List<String> ids(JsonNode page){List<String> values=new ArrayList<>();page.path("items").forEach(item->values.add(item.path("id").asText()));return values;}
    @Test void paginationReachesPublishedRecordsPastOneHundredAndNeverExposesOtherStates()throws Exception{
        for(int i=0;i<130;i++)row("Public "+i,"Toyota","Camry",2022,"15000.00","USD",1000L,"PUBLISHED");
        for(String state:List.of("DRAFT","HIDDEN","DELETED"))row("Private "+state,"Secret make",state,2024,"1.00","USD",0L,state);
        var first=query();assertEquals(130,first.path("total").asInt());assertEquals(24,first.path("size").asInt());assertEquals(0,first.path("page").asInt());
        var ids=new HashSet<String>();for(int page=0;page<6;page++){var result=query("page",""+page);assertEquals(130,result.path("total").asInt());for(var id:ids(result))assertTrue(ids.add(id));}
        assertEquals(130,ids.size());assertEquals(10,query("page","5").path("items").size());assertTrue(query("page","6").path("items").isEmpty());
        var itemFields=new HashSet<String>();first.path("items").get(0).fieldNames().forEachRemaining(itemFields::add);
        assertEquals(Set.of("id","title","price","currency","imageUrl","status","make","model","year","mileageKm","fuelType","transmission","location","driveType","videoUrl","priceType"),itemFields);assertEquals("published",first.path("items").get(0).path("status").asText());
        assertEquals(0,query("q","Private","status","HIDDEN").path("total").asInt());
    }
    @Test void compoundFiltersRespectInclusiveBoundsZeroUnknownsAndCurrency()throws Exception{
        String zero=row("Zero price","Toyota","Camry",2022,"0.00","USD",0L,"PUBLISHED");
        row("Other currency","Toyota","Camry",2022,"0.00","EUR",0L,"PUBLISHED");
        row("Unknown","Toyota","Camry",null,null,null,null,"PUBLISHED");
        row("Older","Toyota","Camry",2021,"0.00","USD",0L,"PUBLISHED");row("More mileage","Toyota","Camry",2022,"0.00","USD",1L,"PUBLISHED");
        assertEquals(List.of(zero),ids(query("make","tOyOtA","model","CAMRY","yearMin","2022","yearMax","2022","priceMin","0","priceMax","0","currency","USD","mileageMax","0","fuelType","hybrid","transmission","AUTOMATIC","location","tbilisi","source","manual")));
        assertEquals(0,query("fuelType","Petrol").path("total").asInt());
        assertEquals(1,query("currency","EUR").path("total").asInt());
    }
    @Test void priceYearAndMileageSortsKeepUnknownsLastAndUseStableTieBreaks()throws Exception{
        String low=row("Low","Toyota","Camry",2020,"2.00","USD",1L,"PUBLISHED"),high=row("High","Toyota","Camry",2024,"10.00","USD",100L,"PUBLISHED"),unknown=row("Unknown","Toyota","Camry",null,null,"USD",null,"PUBLISHED");
        row("Different currency","Toyota","Camry",2018,"1.00","EUR",50L,"PUBLISHED");
        assertEquals(List.of(low,high,unknown),ids(query("currency","USD","sort","priceAsc")));assertEquals(List.of(high,low,unknown),ids(query("currency","USD","sort","priceDesc")));
        assertEquals(high,ids(query("sort","yearDesc")).getFirst());assertEquals(unknown,ids(query("sort","yearDesc")).getLast());
        assertEquals(low,ids(query("sort","mileageAsc")).getFirst());assertEquals(unknown,ids(query("sort","mileageAsc")).getLast());
        assertEquals(ids(query("sort","newest")),ids(query("sort","newest")));
    }
    @Test void textSearchTreatsWildcardsAndSqlTextLiterally()throws Exception{
        String special=row("100%_! vehicle","Toyota","Camry",2022,null,null,null,"PUBLISHED");row("Other","Toyota","Camry",2022,null,null,null,"PUBLISHED");
        for(String text:List.of("%","_","!","100%_!"))assertEquals(List.of(special),ids(query("q",text)));
        assertEquals(0,query("make","' OR 1=1 --").path("total").asInt());assertEquals(2,query("q","TOYOTA").path("total").asInt());
    }
    @Test void filterOptionsAndSourceFilterUseOnlyPublishedCoreLinks()throws Exception{
        String manual=row("Manual","Toyota","Camry",2022,"10.00","USD",0L,"PUBLISHED"),source=row("Imported","BMW","X5",2023,"20.00","EUR",1L,"PUBLISHED");
        String sourceId=UUID.randomUUID().toString();db.update("INSERT INTO source_projection(id,source,account_scope,external_listing_id,revision,source_state,source_data,observed_at) VALUES(?,'manheim','fixture','fixture-car',1,'ACTIVE','{}',CURRENT_TIMESTAMP)",sourceId);
        db.update("UPDATE public_listing SET source_projection_id=?,catalog_source='manheim' WHERE id=?",sourceId,source);
        db.update("INSERT INTO source_projection(id,source,account_scope,external_listing_id,revision,source_state,source_data,observed_at) VALUES(?,'copart','fixture','unpublished-source',1,'ACTIVE','{}',CURRENT_TIMESTAMP)",UUID.randomUUID().toString());
        for(String state:List.of("DRAFT","HIDDEN","DELETED"))row("Private","Secret make",state,2020,"1.00","GEL",0L,state);
        var options=json.readTree(mvc.perform(get("/api/v1/catalog/filter-options")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals(2,options.path("makes").size());assertFalse(options.toString().contains("Secret make"));assertFalse(options.path("currencies").toString().contains("GEL"));assertFalse(options.toString().contains("fixture-car"));
        var sourceOptions=new HashSet<String>();options.path("sources").forEach(value->sourceOptions.add(value.asText()));assertEquals(Set.of("manual","manheim"),sourceOptions);
        assertEquals(List.of(manual),ids(query("source","manual")));assertEquals(List.of(source),ids(query("source","manheim")));assertEquals(0,query("source","copart").path("total").asInt());
        listings.transition(source,"hide",1L,"fixture-owner");assertEquals(1,query().path("total").asInt());
        options=json.readTree(mvc.perform(get("/api/v1/catalog/filter-options")).andReturn().getResponse().getContentAsString());assertFalse(options.toString().contains("BMW"));
        mvc.perform(get("/api/v1/catalog/"+source)).andExpect(status().isNotFound());
    }
    @Test void locationOptionsIncludePublishedPlacesBeyondTwoHundred()throws Exception{
        for(int i=0;i<205;i++){
            String id=row("Place "+i,"Toyota","Camry",2022,null,null,null,"PUBLISHED");
            db.update("UPDATE public_listing SET location=? WHERE id=?",String.format("Location %03d",i),id);
        }
        var options=json.readTree(mvc.perform(get("/api/v1/catalog/filter-options")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals(205,options.path("locations").size());assertFalse(options.path("truncated").asBoolean());
        assertEquals(1,query("location","Location 204").path("total").asInt());
    }
    @Test void publishedSourceSnapshotSupportsCompoundSearchAndSurvivesLifecycle()throws Exception{
        var vehicle=new SourceInventoryService.Vehicle("fixture-manheim","Toyota source vehicle","Toyota","Camry",2022,"20.00","USD",100L,"Hybrid","Automatic","Tbilisi","",null,"ACTIVE",null,"BUY_NOW",null);
        String sourceId=UUID.randomUUID().toString();
        db.update("INSERT INTO source_projection(id,source,account_scope,external_listing_id,revision,source_state,source_data,observed_at) VALUES(?,'manheim','fixture','fixture-manheim',1,'ACTIVE',?,CURRENT_TIMESTAMP)",sourceId,json.writeValueAsString(vehicle));
        var imported=inventory.publish(sourceId,1L,"fixture-owner");
        assertEquals("manheim",db.queryForObject("SELECT catalog_source FROM public_listing WHERE id=?",String.class,imported.id()));
        String manual=row("Toyota manual vehicle","Toyota","Camry",2022,"30.00","USD",100L,"PUBLISHED");
        assertEquals("manual",db.queryForObject("SELECT catalog_source FROM public_listing WHERE id=?",String.class,manual));
        String otherSourceId=UUID.randomUUID().toString();
        db.update("INSERT INTO source_projection(id,source,account_scope,external_listing_id,revision,source_state,source_data,observed_at) VALUES(?,'copart','fixture','fixture-copart',1,'ACTIVE','{}',CURRENT_TIMESTAMP)",otherSourceId);
        String other=row("Toyota other source vehicle","Toyota","Camry",2022,"40.00","USD",100L,"PUBLISHED");
        db.update("UPDATE public_listing SET source_projection_id=?,catalog_source='copart' WHERE id=?",otherSourceId,other);
        assertEquals(List.of(imported.id()),ids(query("q","TOYOTA","source","manheim","yearMin","2022","currency","USD","priceMax","25","sort","priceAsc")));
        assertEquals(List.of(other),ids(query("q","Toyota","source","copart")));
        assertEquals(List.of(manual),ids(query("q","Toyota","source","manual")));
        assertEquals(0,query("q","no-such-vehicle","source","manheim").path("total").asInt());
        assertEquals(0,query("page","100000","q","Toyota","source","manheim").path("items").size());
        listings.transition(imported.id(),"hide",imported.revision(),"fixture-owner");
        assertEquals("manheim",db.queryForObject("SELECT catalog_source FROM public_listing WHERE id=?",String.class,imported.id()));
        assertEquals(0,query("q","Toyota","source","manheim").path("total").asInt());
        var options=json.readTree(mvc.perform(get("/api/v1/catalog/filter-options")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        var sources=new HashSet<String>();options.path("sources").forEach(value->sources.add(value.asText()));assertEquals(Set.of("manual","copart"),sources);
    }
    @Test void invalidQueriesFailBeforeReturningUnfilteredInventory()throws Exception{
        row("Public","Toyota","Camry",2022,"1.00","USD",0L,"PUBLISHED");
        for(String[] params:List.of(new String[]{"page","-1"},new String[]{"size","101"},new String[]{"page","oops"},new String[]{"yearMin","2024","yearMax","2022"},new String[]{"priceMin","-1","currency","USD"},new String[]{"priceMin","1"},new String[]{"sort","priceAsc"},new String[]{"sort","price;DROP TABLE"},new String[]{"source","unknown"},new String[]{"currency","usd"},new String[]{"mileageMax","-1"},new String[]{"priceMin","20","priceMax","10","currency","USD"})){
            var request=get("/api/v1/catalog");for(int i=0;i<params.length;i+=2)request.param(params[i],params[i+1]);mvc.perform(request).andExpect(status().isBadRequest());
        }
        assertEquals(1,query().path("total").asInt());
    }
    ListingService.Input mediaInput(String drive,String video,Long revision){
        return new ListingService.Input("Video car","Toyota","Camry",2022,"0.00","USD",0L,"Hybrid","Automatic","Tbilisi","",null,revision,drive,video);
    }
    @Test void drivetrainAndVideoOnlySearchExposeOnlyPublishedMetadata()throws Exception{
        var car=listings.create(mediaInput("AWD","https://media.example/car.mp4",null),"fixture-owner");
        assertEquals("AWD",car.driveType());assertEquals("https://media.example/car.mp4",car.videoUrl());
        assertEquals(0,query("hasVideo","true").path("total").asInt());mvc.perform(get("/api/v1/catalog/"+car.id())).andExpect(status().isNotFound());
        car=listings.transition(car.id(),"publish",car.revision(),"fixture-owner");
        String photo=row("Photo only","Toyota","Camry",2022,null,null,null,"PUBLISHED"),hidden=row("Private video","Secret make","Private",2024,"1.00","USD",1L,"HIDDEN");
        db.update("UPDATE public_listing SET drive_type='FWD' WHERE id=?",photo);
        db.update("UPDATE public_listing SET drive_type='PrivateDrive',video_url='https://private.example/hidden.mp4' WHERE id=?",hidden);
        var videoPage=query("hasVideo","true");assertEquals(List.of(car.id()),ids(videoPage));var item=videoPage.path("items").get(0);
        assertEquals("AWD",item.path("driveType").asText());assertEquals("https://media.example/car.mp4",item.path("videoUrl").asText());assertEquals(0,item.path("mileageKm").asLong());assertEquals("0.00",item.path("price").asText());
        assertEquals(2,query("hasVideo","false").path("total").asInt());assertEquals(List.of(car.id()),ids(query("driveType","awd")));assertEquals(List.of(photo),ids(query("driveType","FWD")));
        var options=json.readTree(mvc.perform(get("/api/v1/catalog/filter-options")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertTrue(options.path("driveTypes").toString().contains("AWD"));assertFalse(options.toString().contains("PrivateDrive"));assertFalse(videoPage.toString().contains("hidden.mp4"));
        var detail=json.readTree(mvc.perform(get("/api/v1/catalog/"+car.id())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());assertEquals("AWD",detail.path("driveType").asText());assertEquals("https://media.example/car.mp4",detail.path("videoUrl").asText());
        listings.transition(car.id(),"hide",car.revision(),"fixture-owner");assertEquals(0,query("hasVideo","true").path("total").asInt());
        mvc.perform(get("/api/v1/catalog").param("hasVideo","not-a-boolean"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }
    @Test void directVideoValidationAndLegacyUpdatesPreserveThenExplicitlyClearMedia()throws Exception{
        for(String video:List.of("javascript:alert(1)","data:video/mp4;base64,AA","ftp://media.example/car.mp4","https://user:password@media.example/car.mp4","https://media.example/watch?v=car","https://media.example/car.mp4.exe")){
            assertEquals(400,assertThrows(ApiProblem.class,()->listings.create(mediaInput("AWD",video,null),"fixture-owner")).status);
        }
        assertThrows(ApiProblem.class,()->listings.create(mediaInput("x".repeat(41),null,null),"fixture-owner"));
        var car=listings.create(mediaInput(" AWD "," https://media.example/car.WEBM?version=1 ",null),"fixture-owner");assertEquals("AWD",car.driveType());assertEquals("https://media.example/car.WEBM?version=1",car.videoUrl());
        var legacy=json.readValue("{\"title\":\"Legacy edit\",\"currency\":\"USD\",\"revision\":"+car.revision()+"}",ListingService.Input.class);
        car=listings.update(car.id(),legacy,"fixture-owner");assertEquals("AWD",car.driveType());assertEquals("https://media.example/car.WEBM?version=1",car.videoUrl());
        car=listings.update(car.id(),mediaInput("","",car.revision()),"fixture-owner");assertNull(car.driveType());assertNull(car.videoUrl());
    }
}
