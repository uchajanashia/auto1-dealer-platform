package ge.auto1.connectormanheim;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
@SpringBootTest @AutoConfigureMockMvc
class BoundaryTest {
 @Autowired MockMvc mvc;
 @Test void healthIsPublic() throws Exception { mvc.perform(get("/actuator/health")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP")); }
 @Test void administrationIsClosed() throws Exception { mvc.perform(get("/api/v1/admin/sources")).andExpect(status().isUnauthorized()); }
 @Test void internalIsClosed() throws Exception { mvc.perform(get("/internal/v1/status")).andExpect(status().isUnauthorized()); }
 @Test void mutationWithoutCsrfIsRejected() throws Exception { mvc.perform(post("/api/v1/admin/listings")).andExpect(status().isForbidden()); }
}
