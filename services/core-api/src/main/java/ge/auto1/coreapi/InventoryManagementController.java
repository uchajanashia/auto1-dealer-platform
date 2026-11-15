package ge.auto1.coreapi;

import java.net.URI;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController @Profile({"database","infrastructure"})
class InventoryManagementController {
    private final BulkManagementService bulk;
    private final InventoryRuleService rules;
    InventoryManagementController(BulkManagementService bulk,InventoryRuleService rules){this.bulk=bulk;this.rules=rules;}
    record Revision(Long revision) {}
    @GetMapping("/api/v1/admin/source-listings/{id}/automation")
    InventoryRuleService.Explanation explain(@PathVariable String id){return rules.explain(id);}
    @PostMapping("/api/v1/admin/source-listings/bulk")
    BulkManagementService.Response sourceBulk(@RequestBody BulkManagementService.Input input,Authentication actor){return bulk.source(input,actor.getName());}
    @PostMapping("/api/v1/admin/listings/bulk")
    BulkManagementService.Response listingBulk(@RequestBody BulkManagementService.Input input,Authentication actor){return bulk.listings(input,actor.getName());}
    @GetMapping("/api/v1/admin/import-rules")
    InventoryRuleService.Page list(){return rules.list();}
    @PostMapping("/api/v1/admin/import-rules/preview")
    InventoryRuleService.Preview preview(@RequestBody InventoryRuleService.Input input){return rules.preview(input);}
    @PostMapping("/api/v1/admin/import-rules")
    ResponseEntity<InventoryRuleService.Rule> create(@RequestBody InventoryRuleService.Input input,Authentication actor){var rule=rules.create(input,actor.getName());return ResponseEntity.created(URI.create("/api/v1/admin/import-rules/"+rule.id())).body(rule);}
    @PutMapping("/api/v1/admin/import-rules/{id}")
    InventoryRuleService.Rule update(@PathVariable String id,@RequestBody InventoryRuleService.Input input,Authentication actor){return rules.update(id,input,actor.getName());}
    @DeleteMapping("/api/v1/admin/import-rules/{id}")
    ResponseEntity<Void> delete(@PathVariable String id,@RequestBody Revision input,Authentication actor){rules.delete(id,input.revision(),actor.getName());return ResponseEntity.noContent().build();}
    @PostMapping("/api/v1/admin/import-rules/{id}/run")
    InventoryRuleService.Rule run(@PathVariable String id,@RequestBody Revision input){return rules.runNow(id,input.revision());}
}
