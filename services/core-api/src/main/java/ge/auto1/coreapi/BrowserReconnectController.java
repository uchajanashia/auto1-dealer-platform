package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController @Profile({"database","infrastructure"})
class BrowserReconnectController {
    private final BrowserReconnectService reconnect;
    BrowserReconnectController(BrowserReconnectService reconnect){this.reconnect=reconnect;}
    record Completion(String ticket,String token) {}
    @PostMapping("/api/v1/admin/sources/manheim/browser-reconnect")
    ResponseEntity<BrowserReconnectService.Issued> create(Authentication owner,HttpServletRequest request){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(reconnect.create(owner.getName(),sessionId(request)));
    }
    @PostMapping("/api/v1/admin/sources/manheim/browser-reconnect/complete")
    ResponseEntity<ObjectNode> complete(@RequestBody Completion completion,Authentication owner,HttpServletRequest request){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(reconnect.complete(owner.getName(),sessionId(request),completion.ticket(),completion.token()));
    }
    private static String sessionId(HttpServletRequest request){HttpSession session=request.getSession(false);return session==null?null:session.getId();}
}
