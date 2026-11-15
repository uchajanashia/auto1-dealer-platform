package ge.auto1.coreapi;

import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;


/** Empty public boundary until the persistent publication query is implemented. */
@RestController
@org.springframework.context.annotation.Profile("standalone")
class CatalogController {
    @GetMapping("/api/v1/catalog")
    ResponseEntity<ListingService.PublicPage> catalog(@ModelAttribute CatalogQuery query) {
        return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(new ListingService.PublicPage(List.of(),0,query.page(),query.size()));
    }
    @GetMapping("/api/v1/catalog/filter-options")
    ResponseEntity<ListingService.CatalogOptions> options(){
        return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(new ListingService.CatalogOptions(List.of(),List.of(),List.of(),List.of(),List.of(),List.of(),false));
    }
    @GetMapping("/api/v1/catalog/{id}")
    ResponseEntity<Void> detail(@PathVariable String id) {
        return ResponseEntity.notFound().build();
    }
}

