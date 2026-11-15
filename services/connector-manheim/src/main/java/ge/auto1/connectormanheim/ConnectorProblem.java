package ge.auto1.connectormanheim;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
final class ConnectorProblem extends RuntimeException {
    final int status; final String code;
    final Integer upstreamStatus; final String upstreamAuthError;
    ConnectorProblem(int status,String code) {this(status,code,null,null);}
    ConnectorProblem(int status,String code,Integer upstreamStatus,String upstreamAuthError) {
        super(code);this.status=status;this.code=code;
        this.upstreamStatus=upstreamStatus!=null&&upstreamStatus>=100&&upstreamStatus<=599?upstreamStatus:null;
        this.upstreamAuthError=safeAuthError(upstreamAuthError);
    }
    static String safeAuthError(String value){
        return value!=null&&java.util.Set.of("invalid_token","insufficient_scope","invalid_request").contains(value)?value:null;
    }
}
@RestControllerAdvice
class ConnectorErrors {
    @ExceptionHandler(ConnectorProblem.class)
    ResponseEntity<Map<String,String>> problem(ConnectorProblem p) {
        return ResponseEntity.status(p.status).body(Map.of("code",p.code,"message","Manheim operation could not be completed."));
    }
    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
    ResponseEntity<Map<String,String>> invalid() {
        return ResponseEntity.badRequest().body(Map.of("code","INVALID_REQUEST","message","Invalid request."));
    }
}
