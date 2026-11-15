package ge.auto1.connectormanheim;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ConnectionDiagnosticsTest {
    @Test void onlyExactUnambiguousBearerErrorsAreAccepted(){
        for(String value:List.of("invalid_token","insufficient_scope","invalid_request")){
            assertEquals(value,ManheimClient.authError(List.of("Bearer realm=\"Manheim, API\", error=\""+value+"\"")));
            assertEquals(value,ManheimClient.authError(List.of("bearer error="+value)));
        }
        assertNull(ManheimClient.authError(List.of()));
        assertNull(ManheimClient.authError(List.of("Bearer error=invalid_token","Bearer error=insufficient_scope")));
        for(String header:List.of(
            "Bearer error=\"unknown-secret\"",
            "Basic error=\"invalid_token\"",
            "Bearer error_description=\"fake, error=\\\"invalid_token\\\"\"",
            "Bearer error=invalid_token, error=insufficient_scope",
            "Bearer error=\"invalid_token\", Basic realm=\"x\"",
            "Bearer error=\"invalid_token",
            "Bearer error=\"invalid_token\\\"payload\"",
            "Bearer error=invalid_token\r\nInjected: secret",
            "Bearer error="+"x".repeat(4097)))assertNull(ManheimClient.authError(List.of(header)));
    }
    @Test void problemCannotRetainUnapprovedDiagnostics(){
        var error=new ConnectorProblem(422,"AUTH_REQUIRED",999,"private-secret");
        assertNull(error.upstreamStatus);assertNull(error.upstreamAuthError);assertEquals("AUTH_REQUIRED",error.getMessage());
    }
}
