package ge.auto1.coreapi;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
@SpringBootTest @AutoConfigureMockMvc
class CatalogBoundaryTest {
 @Autowired MockMvc mvc;
 @Test void catalogDoesNotFabricateInventory() throws Exception {
  mvc.perform(get("/api/v1/catalog")).andExpect(status().isOk())
   .andExpect(jsonPath("$.items").isEmpty()).andExpect(jsonPath("$.total").value(0));
 }
 @Test void missingListingIs404() throws Exception {
  mvc.perform(get("/api/v1/catalog/nonexistent")).andExpect(status().isNotFound());
 }
}
