package ge.auto1.coreapi;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

// Legacy parity: collect requests only. No outbound messages or activation claims.
@RestController @Profile({"database","infrastructure"})
class SubscriptionController {
    record Input(String email,Boolean consent){}
    record Item(String id,String email,String status,Instant createdAt){}
    record Page(List<Item> items,long total,int page,int size){}
    private final JdbcTemplate db;
    private final EnquiryController.Throttle throttle=new EnquiryController.Throttle();
    SubscriptionController(JdbcTemplate db){this.db=db;}
    @PostMapping("/api/v1/subscriptions")
    ResponseEntity<?> submit(@RequestBody Input input,HttpServletRequest request){
        if(!throttle.allow(request.getRemoteAddr()))return ResponseEntity.status(429).header("Retry-After","60").cacheControl(CacheControl.noStore()).body(ApiProblem.body("RATE_LIMITED","Please try again later."));
        if(input==null||!Boolean.TRUE.equals(input.consent()))throw new ApiProblem(400,"VALIDATION_ERROR","Consent is required.");
        String email=ContactEmail.normalize(input.email(),true);
        db.update("INSERT INTO newsletter_request(id,email,status) VALUES(?,?,'PENDING') ON DUPLICATE KEY UPDATE email=email",UUID.randomUUID().toString(),email);
        // A uniform response does not expose whether the address already exists.
        return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(Map.of("state","RECEIVED"));
    }
    @GetMapping("/api/v1/admin/subscriptions")
    ResponseEntity<Page> list(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){
        if(page<0||page>100000||size<1||size>100)throw new ApiProblem(400,"VALIDATION_ERROR","Invalid page.");
        var items=db.query("SELECT id,email,status,created_at FROM newsletter_request ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",(r,n)->new Item(r.getString("id"),r.getString("email"),r.getString("status"),r.getTimestamp("created_at").toInstant()),size,(long)page*size);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Page(items,db.queryForObject("SELECT COUNT(*) FROM newsletter_request",Long.class),page,size));
    }
}
