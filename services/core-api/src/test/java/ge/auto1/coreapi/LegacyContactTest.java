package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.ObjectMapper;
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

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:legacycontact;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver","spring.session.jdbc.cleanup-cron=-"})
@ActiveProfiles("database") @AutoConfigureMockMvc
class LegacyContactTest {
    @Autowired MockMvc http;@Autowired ObjectMapper json;@Autowired JdbcTemplate db;
    @BeforeEach void clear(){db.update("DELETE FROM newsletter_request");db.update("DELETE FROM customer_enquiry");}
    @Test void contactEmailAndSubjectArePrivateAndPartOfRetryIdentity()throws Exception{
        var body=json.createObjectNode().put("requestId",UUID.randomUUID().toString()).put("name","Fixture").put("phone","+995555000000").put("message","Contact fixture").put("email"," OWNER@Example.com ").put("subject","Sell my car").put("consent",true);
        var first=http.perform(post("/api/v1/enquiries").with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isCreated()).andExpect(jsonPath("$.email").doesNotExist()).andExpect(jsonPath("$.subject").doesNotExist()).andReturn();
        String id=json.readTree(first.getResponse().getContentAsString()).path("id").asText();
        http.perform(get("/api/v1/admin/enquiries/"+id).with(user("manager").roles("MANAGER"))).andExpect(jsonPath("$.email").value("owner@example.com")).andExpect(jsonPath("$.subject").value("Sell my car"));
        http.perform(post("/api/v1/enquiries").with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(id));
        body.put("subject","Changed");http.perform(post("/api/v1/enquiries").with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isConflict());
        body.put("requestId",UUID.randomUUID().toString()).put("email","invalid");http.perform(post("/api/v1/enquiries").with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isBadRequest());
    }
    @Test void newsletterHasCsrfPrivateReadAndUniformReceipt()throws Exception{
        String body="{\"email\":\"Fixture@example.com\",\"consent\":true}";
        http.perform(post("/api/v1/subscriptions").contentType("application/json").content(body)).andExpect(status().isForbidden());
        for(int i=0;i<2;i++)http.perform(post("/api/v1/subscriptions").with(csrf()).contentType("application/json").content(body)).andExpect(status().isCreated()).andExpect(content().json("{\"state\":\"RECEIVED\"}",true)).andExpect(header().string("Cache-Control","no-store"));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM newsletter_request",Integer.class));
        http.perform(get("/api/v1/admin/subscriptions")).andExpect(status().isUnauthorized());
        http.perform(get("/api/v1/admin/subscriptions").with(user("analyst").roles("ANALYST"))).andExpect(status().isForbidden());
        http.perform(get("/api/v1/admin/subscriptions").with(user("manager").roles("MANAGER"))).andExpect(status().isOk()).andExpect(jsonPath("$.items[0].email").value("fixture@example.com")).andExpect(jsonPath("$.items[0].status").value("PENDING"));
    }
    @Test void newsletterValidatesConsentEmailAndPagination()throws Exception{
        for(String body:List.of("{\"email\":\"invalid\",\"consent\":true}","{\"email\":\"a@example.com\",\"consent\":false}","{\"email\":\"a@example.com\\r\\nInjected:x\",\"consent\":true}"))
            http.perform(post("/api/v1/subscriptions").with(csrf()).contentType("application/json").content(body)).andExpect(status().isBadRequest());
        for(String query:List.of("size=101","page=-1","size=0"))http.perform(get("/api/v1/admin/subscriptions?"+query).with(user("manager").roles("MANAGER"))).andExpect(status().isBadRequest());
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM newsletter_request",Integer.class));
    }
    @Test void concurrentSubscriptionRetriesDoNotDuplicateOrResetRequest()throws Exception{
        try(var pool=Executors.newFixedThreadPool(2)){
            Callable<Integer> submit=()->http.perform(post("/api/v1/subscriptions").with(csrf()).contentType("application/json").content("{\"email\":\"duplicate@example.com\",\"consent\":true}")).andReturn().getResponse().getStatus();
            var results=pool.invokeAll(List.of(submit,submit));for(var result:results)assertEquals(201,result.get());
        }
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM newsletter_request",Integer.class));
    }
}
