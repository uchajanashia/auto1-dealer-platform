package ge.auto1.coreapi;

import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController @Profile({"database","infrastructure"})
class EnquiryController {
    private final EnquiryService service;private final Throttle throttle=new Throttle();
    EnquiryController(EnquiryService service){this.service=service;}
    @PostMapping("/api/v1/enquiries")
    ResponseEntity<?> submit(@RequestBody EnquiryService.Input input,HttpServletRequest request){
        if(!throttle.allow(request.getRemoteAddr()))return ResponseEntity.status(429).header("Retry-After","60").cacheControl(CacheControl.noStore()).body(ApiProblem.body("RATE_LIMITED","Please try again later."));
        return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(service.submit(input));
    }
    @GetMapping("/api/v1/admin/enquiries")
    ResponseEntity<EnquiryService.Page> list(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size,@RequestParam(defaultValue="") String status){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(page,size,status));}
    @GetMapping("/api/v1/admin/enquiries/{id}")
    ResponseEntity<EnquiryService.Enquiry> get(@PathVariable String id){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.get(id));}
    @PutMapping("/api/v1/admin/enquiries/{id}")
    ResponseEntity<EnquiryService.Enquiry> update(@PathVariable String id,@RequestBody EnquiryService.Update input,Authentication actor){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.update(id,input,actor.getName()));}
    // Bounded single-instance backstop; use a trusted edge/shared limiter for production scale.
    static final class Throttle {
        private record Window(long start,int count){}
        private final Map<String,Window> windows=new HashMap<>();
        private final int limit;
        Throttle(){this(30);}
        Throttle(int limit){this.limit=limit;}
        synchronized boolean allow(String ip){long now=System.currentTimeMillis();windows.entrySet().removeIf(e->now-e.getValue().start()>=60000);Window prior=windows.get(ip);if(prior==null){if(windows.size()>=2048)return false;windows.put(ip,new Window(now,1));return true;}if(prior.count()>=limit)return false;windows.put(ip,new Window(prior.start(),prior.count()+1));return true;}
    }
}
