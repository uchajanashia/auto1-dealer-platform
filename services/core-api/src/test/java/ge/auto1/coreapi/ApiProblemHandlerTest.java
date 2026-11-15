package ge.auto1.coreapi;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.transaction.TransactionTimedOutException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ApiProblemHandlerTest {
    @RestController
    static class TimeoutEndpoint {
        @GetMapping("/test/database/{kind}")
        Object read(@PathVariable("kind") String kind){
            String diagnostic="internal-fixture-database-diagnostic";
            if(kind.equals("transaction"))throw new TransactionTimedOutException(diagnostic);
            throw new QueryTimeoutException(diagnostic);
        }
        @GetMapping("/test/catalog")
        Object catalog(@ModelAttribute CatalogQuery query){return query;}
    }

    @ParameterizedTest
    @ValueSource(strings={"transaction","query"})
    void databaseDeadlinesReturnUnavailableWithoutInternalDiagnostics(String kind)throws Exception{
        var mvc=MockMvcBuilders.standaloneSetup(new TimeoutEndpoint()).setControllerAdvice(new ApiProblemHandler()).build();
        String body=mvc.perform(get("/test/database/"+kind))
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.code").value("DATA_UNAVAILABLE"))
            .andExpect(jsonPath("$.message").value("Data service temporarily unavailable."))
            .andExpect(jsonPath("$.traceId").isString())
            .andExpect(jsonPath("$.fieldErrors").isEmpty())
            .andExpect(jsonPath("$.exception").doesNotExist())
            .andExpect(jsonPath("$.stackTrace").doesNotExist())
            .andReturn().getResponse().getContentAsString();
        assertFalse(body.contains("internal-fixture-database-diagnostic"));
    }
    @ParameterizedTest
    @ValueSource(strings={"hasVideo","page","size","yearMin","mileageMax"})
    void malformedCatalogBindingRendersJsonWithoutErrorDispatch(String field)throws Exception{
        var mvc=MockMvcBuilders.standaloneSetup(new TimeoutEndpoint()).setControllerAdvice(new ApiProblemHandler()).build();
        var response=mvc.perform(get("/test/catalog").param(field,"invalid-fixture-value"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
            .andExpect(jsonPath("$.message").value("Invalid request fields."))
            .andExpect(jsonPath("$.traceId").isString())
            .andExpect(jsonPath("$.fieldErrors").isEmpty())
            .andReturn().getResponse();
        assertNull(response.getErrorMessage(),"Do not call sendError: an ERROR dispatch requires authentication.");
        assertFalse(response.getContentAsString().contains("invalid-fixture-value"));
    }
}
