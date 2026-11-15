package ge.auto1.coreapi;

import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController @Profile({"database","infrastructure"})
class OwnerMarkupPolicyController {
    private final OwnerMarkupPolicyService service;
    OwnerMarkupPolicyController(OwnerMarkupPolicyService service){this.service=service;}
    @GetMapping("/api/v1/admin/pricing-policy")
    ResponseEntity<OwnerMarkupPolicyService.Policy> read(){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.read());}
    @PutMapping("/api/v1/admin/pricing-policy")
    ResponseEntity<OwnerMarkupPolicyService.Policy> update(@RequestBody OwnerMarkupPolicyService.Update input,Authentication actor){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.update(input,actor.getName()));
    }
}
