package ge.auto1.coreapi;

import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile({"database","infrastructure"})
class AuthController {
    @GetMapping("/api/v1/auth/csrf")
    Map<String,String> csrf(CsrfToken token) {return Map.of("headerName",token.getHeaderName(),"token",token.getToken());}
    @GetMapping("/api/v1/auth/me")
    Map<String,String> me(Authentication authentication) {return identity(authentication);}
    static Map<String,String> identity(Authentication authentication) {
        String role=authentication.getAuthorities().stream().map(a -> a.getAuthority()).filter(s -> s.startsWith("ROLE_")).findFirst().orElse("ROLE_NONE").substring(5);
        return Map.of("username",authentication.getName(),"role",role);
    }
}
