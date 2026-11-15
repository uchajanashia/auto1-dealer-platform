package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:enquiries;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver","spring.session.jdbc.cleanup-cron=-"})
@ActiveProfiles("database") @AutoConfigureMockMvc
class EnquiryWorkflowTest {
    @Autowired MockMvc http;@Autowired ObjectMapper json;@Autowired JdbcTemplate db;@Autowired EnquiryService service;
    @BeforeEach void clear(){db.update("DELETE FROM customer_enquiry");db.update("DELETE FROM public_listing");db.update("DELETE FROM audit_log");}
    ObjectNode input(){return json.createObjectNode().put("requestId",UUID.randomUUID().toString()).put("name","Test customer").put("phone","+995 (555) 00-00-00").put("message","Synthetic enquiry").put("consent",true);}
    JsonNode submit(ObjectNode input)throws Exception{return json.readTree(http.perform(post("/api/v1/enquiries").with(csrf()).contentType("application/json").content(input.toString())).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());}
    @Test void anonymousSubmitNeedsCsrfAndReceiptContainsNoPersonalData()throws Exception{
        var body=input();http.perform(post("/api/v1/enquiries").contentType("application/json").content(body.toString())).andExpect(status().isForbidden());
        var result=submit(body);assertEquals(Set.of("id","state"),json.convertValue(result,Map.class).keySet());assertEquals("RECEIVED",result.path("state").asText());
        http.perform(get("/api/v1/enquiries/"+result.path("id").asText())).andExpect(status().isUnauthorized());
        http.perform(get("/api/v1/admin/enquiries")).andExpect(status().isUnauthorized());
        http.perform(get("/api/v1/admin/enquiries").with(user("analyst").roles("ANALYST"))).andExpect(status().isForbidden());
    }
    @Test void retriesReturnSameReceiptAndDifferentBodyCannotReuseKey()throws Exception{
        var body=input();var first=submit(body);assertEquals(first,submit(body));assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM customer_enquiry",Integer.class));
        body.put("message","Different request");http.perform(post("/api/v1/enquiries").with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isConflict());
    }
    @Test void concurrentDuplicateSubmissionsHaveOneStoredRequest()throws Exception{
        var input=new EnquiryService.Input(UUID.randomUUID().toString(),"Fixture","+995555000000","Concurrent fixture",null,true);
        try(var pool=Executors.newFixedThreadPool(4)){
            var tasks=new ArrayList<Future<EnquiryService.Receipt>>();for(int i=0;i<4;i++)tasks.add(pool.submit(()->service.submit(input)));
            var ids=new HashSet<String>();for(var task:tasks)ids.add(task.get(10,TimeUnit.SECONDS).id());assertEquals(1,ids.size());
        }
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM customer_enquiry",Integer.class));
    }
    @Test void onlyPublishedVehiclesAcceptNewRequestsButExistingRetrySurvivesHiding()throws Exception{
        String id=UUID.randomUUID().toString();db.update("INSERT INTO public_listing(id,title,publication_state) VALUES(?,?,'DRAFT')",id,"Fixture vehicle");var body=input().put("listingId",id);
        http.perform(post("/api/v1/enquiries").with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isNotFound());
        db.update("UPDATE public_listing SET publication_state='PUBLISHED' WHERE id=?",id);var result=submit(body);
        db.update("UPDATE public_listing SET publication_state='HIDDEN' WHERE id=?",id);assertEquals(result,submit(body));
        assertEquals("Fixture vehicle",db.queryForObject("SELECT listing_title FROM customer_enquiry",String.class));
    }
    @Test void internalNotesAndStatusNeedWriteRoleCsrfAndCurrentRevision()throws Exception{
        String id=submit(input()).path("id").asText(),path="/api/v1/admin/enquiries/"+id;
        String update="{\"status\":\"CONTACTED\",\"note\":\"Internal only\",\"revision\":1}";
        http.perform(put(path).with(user("manager").roles("MANAGER")).contentType("application/json").content(update)).andExpect(status().isForbidden());
        http.perform(put(path).with(user("analyst").roles("ANALYST")).with(csrf()).contentType("application/json").content(update)).andExpect(status().isForbidden());
        http.perform(put(path).with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content(update)).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2)).andExpect(jsonPath("$.note").value("Internal only"));
        http.perform(put(path).with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content(update)).andExpect(status().isConflict());
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='ENQUIRY_UPDATE'",Integer.class));
        http.perform(get(path).with(user("manager").roles("MANAGER"))).andExpect(header().string("Cache-Control","no-store")).andExpect(jsonPath("$.request_fingerprint").doesNotExist());
    }
    @Test void paginationAndStatusFilteringAreBounded()throws Exception{
        for(int i=0;i<3;i++)service.submit(new EnquiryService.Input(UUID.randomUUID().toString(),"Fixture "+i,"+995555000000","",null,true));
        var first=service.list(0,2,"");assertEquals(3,first.total());assertEquals(2,first.items().size());var second=service.list(1,2,"");assertEquals(1,second.items().size());assertFalse(first.items().stream().anyMatch(item->item.id().equals(second.items().getFirst().id())));
        service.update(first.items().getFirst().id(),new EnquiryService.Update("CLOSED","",1L),"manager");assertEquals(2,service.list(0,20,"NEW").total());
        assertThrows(ApiProblem.class,()->service.list(-1,20,""));assertThrows(ApiProblem.class,()->service.list(0,101,""));assertThrows(ApiProblem.class,()->service.list(0,20,"INVALID"));
    }
    @Test void rejectsInvalidContactConsentLengthsAndStatuses(){
        for(var body:List.of(new EnquiryService.Input(UUID.randomUUID().toString(),"Name","abc","",null,true),new EnquiryService.Input(UUID.randomUUID().toString()," ","555000000","",null,true),new EnquiryService.Input(UUID.randomUUID().toString(),"Name","555000000","x".repeat(2001),null,true),new EnquiryService.Input(UUID.randomUUID().toString(),"Name","555000000","",null,false)))assertThrows(ApiProblem.class,()->service.submit(body));
        assertThrows(ApiProblem.class,()->service.update(UUID.randomUUID().toString(),new EnquiryService.Update("INVALID","",1L),"manager"));assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM customer_enquiry",Integer.class));
    }
    @Test void localThrottleHasPerAddressAndMemoryBounds(){var throttle=new EnquiryController.Throttle();for(int i=0;i<30;i++)assertTrue(throttle.allow("one"));assertFalse(throttle.allow("one"));for(int i=0;i<2047;i++)assertTrue(throttle.allow("fixture-"+i));assertFalse(throttle.allow("excess"));}
}
