package ge.auto1.coreapi;

import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.dao.DataAccessException;
import org.springframework.transaction.TransactionTimedOutException;
import org.springframework.validation.BindException;

class ApiProblem extends RuntimeException {
    final int status;
    final String code;
    ApiProblem(int status, String code, String message) { super(message); this.status=status; this.code=code; }
    static Map<String,Object> body(String code,String message) {
        return Map.of("code",code,"message",message,"traceId",UUID.randomUUID().toString(),"fieldErrors",Map.of());
    }
}

@RestControllerAdvice
class ApiProblemHandler {
    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    ResponseEntity<?> uploadTooLarge(){return ResponseEntity.status(413).body(ApiProblem.body("MEDIA_TOO_LARGE","Use a photo up to 10 MiB."));}
    @ExceptionHandler(ApiProblem.class)
    ResponseEntity<?> handle(ApiProblem p) { return ResponseEntity.status(p.status).body(ApiProblem.body(p.code,p.getMessage())); }
    // Constructor/model binding failures must be rendered here. sendError(400)
    // would dispatch to the protected /error route and incorrectly become 401.
    @ExceptionHandler({HttpMessageNotReadableException.class,MethodArgumentTypeMismatchException.class,BindException.class})
    ResponseEntity<?> invalid(Exception ignored) { return ResponseEntity.badRequest().body(ApiProblem.body("INVALID_REQUEST","Invalid request fields.")); }
    @ExceptionHandler({DataAccessException.class,TransactionTimedOutException.class})
    ResponseEntity<?> database(Exception ignored) { return ResponseEntity.status(503).body(ApiProblem.body("DATA_UNAVAILABLE","Data service temporarily unavailable.")); }
}
