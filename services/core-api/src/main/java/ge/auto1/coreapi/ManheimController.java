package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile({"database","infrastructure"})
class ManheimController {
    private final ManheimClient client;
    private final SourceInventoryService inventory;
    private final BrowserReconnectService reconnect;
    ManheimController(ManheimClient client,SourceInventoryService inventory,BrowserReconnectService reconnect){this.client=client;this.inventory=inventory;this.reconnect=reconnect;}
    record Credential(String token) {}
    record Login(String username,String password) {}
    record Schedule(Boolean enabled,Integer intervalMinutes) {}
    record Revision(Long revision) {}
    @GetMapping("/api/v1/admin/sources/manheim")
    ObjectNode status(){ObjectNode result=reconnect.decorate(client.status());result.put("inventorySyncState",inventory.pollState());return result;}
    @PutMapping("/api/v1/admin/sources/manheim/credential")
    ObjectNode credential(@RequestBody Credential input){return client.credential(input.token());}
    @PostMapping("/api/v1/admin/sources/manheim/connect")
    ObjectNode connect(@RequestBody Login input){return client.connect(input.username(),input.password());}
    @PostMapping("/api/v1/admin/sources/manheim/disconnect")
    ObjectNode disconnect(){return client.disconnect();}
    @PutMapping("/api/v1/admin/sources/manheim/schedule")
    ObjectNode schedule(@RequestBody Schedule input){return client.schedule(input.enabled(),input.intervalMinutes());}
    @PostMapping("/api/v1/admin/sources/manheim/sync")
    ResponseEntity<ObjectNode> sync(){return ResponseEntity.accepted().body(client.sync());}
    @GetMapping("/api/v1/admin/sources/manheim/runs/{id}")
    ObjectNode run(@PathVariable String id){return client.run(id);}
    @PostMapping("/api/v1/admin/sources/manheim/runs/{id}/stop")
    ResponseEntity<ObjectNode> stop(@PathVariable String id){return ResponseEntity.accepted().body(client.stop(id));}
    @PostMapping("/api/v1/admin/sources/manheim/runs/{id}/retry")
    ResponseEntity<ObjectNode> retry(@PathVariable String id){return ResponseEntity.accepted().body(client.retry(id));}
    @GetMapping("/api/v1/admin/sources/manheim/runs")
    ResponseEntity<ObjectNode> history(@RequestParam(defaultValue="20")int limit,@RequestParam(defaultValue="")String before){
        return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(client.history(limit,before));
    }
    @GetMapping("/api/v1/admin/source-listings")
    SourceInventoryService.Page list(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="20")int size,
        @RequestParam(defaultValue="")String q,@RequestParam(defaultValue="manheim")String source,
        @RequestParam(defaultValue="")String make,@RequestParam(defaultValue="")String model,
        @RequestParam(required=false)Integer yearMin,@RequestParam(required=false)Integer yearMax,
        @RequestParam(defaultValue="false")String excluded){return inventory.list(page,size,q,source,make,model,yearMin,yearMax,excluded);}
    @GetMapping("/api/v1/admin/source-listings/{id}")
    SourceInventoryService.Item detail(@PathVariable String id){return inventory.get(id);}
    @PostMapping("/api/v1/admin/source-listings/search")
    SourceInventoryService.Page search(@RequestBody SourceInventoryService.Search input){return inventory.search(input);}
    @GetMapping("/api/v1/admin/source-listings/filter-options")
    SourceInventoryService.FilterOptions filterOptions(){return inventory.filterOptions();}
    @PostMapping("/api/v1/admin/source-listings/{id}/publish")
    ListingService.Listing publish(@PathVariable String id,@RequestBody Revision revision,Authentication actor){return inventory.publish(id,revision.revision(),actor.getName());}
}
