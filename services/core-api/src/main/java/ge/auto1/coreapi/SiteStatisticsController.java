package ge.auto1.coreapi;

import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController @Profile({"database","infrastructure"})
class SiteStatisticsController {
    private final SiteStatisticsService service;
    // Proxy traffic shares an immediate address: do not apply the 30/min contact-form limit.
    private final EnquiryController.Throttle throttle=new EnquiryController.Throttle(6000);
    SiteStatisticsController(SiteStatisticsService service){this.service=service;}
    @GetMapping("/api/v1/site-statistics")
    ResponseEntity<?> summary(){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.summary());}
    @PostMapping("/api/v1/site-statistics/visit")
    ResponseEntity<?> visit(@RequestBody SiteStatisticsService.Visit input,HttpServletRequest request){
        String agent=Objects.toString(request.getHeader("User-Agent"),"").toLowerCase(Locale.ROOT);
        if(agent.matches(".*(bot|crawler|spider|headless|preview|curl|wget).*"))return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        if(!throttle.allow(request.getRemoteAddr()))return ResponseEntity.status(429).header("Retry-After","60").cacheControl(CacheControl.noStore()).body(Map.of("code","RATE_LIMITED"));
        service.visit(input);return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
}
