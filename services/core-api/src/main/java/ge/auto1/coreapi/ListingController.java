package ge.auto1.coreapi;

import java.net.URI;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile({"database","infrastructure"})
class ListingController {
    private final ListingService service;
    ListingController(ListingService service){this.service=service;}
    record Revision(Long revision){}
    @GetMapping("/api/v1/admin/listings")
    ListingService.Page list(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size,
                             @RequestParam(defaultValue="") String q,@RequestParam(defaultValue="") String status,
                             @RequestParam(defaultValue="") String make,@RequestParam(defaultValue="") String model,
                             @RequestParam(required=false) Integer yearMin,@RequestParam(required=false) Integer yearMax){return service.list(page,size,q,status,make,model,yearMin,yearMax);}
    @GetMapping("/api/v1/admin/listings/{id}")
    ListingService.Listing get(@PathVariable String id){return service.get(id);}
    @PostMapping("/api/v1/admin/listings/search")
    ListingService.Page search(@RequestBody ListingService.Search input){return service.search(input);}
    @GetMapping("/api/v1/admin/listings/filter-options")
    SourceInventoryService.FilterOptions filterOptions(){return service.filterOptions();}
    @PostMapping("/api/v1/admin/listings")
    ResponseEntity<ListingService.Listing> create(@RequestBody ListingService.Input input,Authentication actor){
        var listing=service.create(input,actor.getName());
        return ResponseEntity.created(URI.create("/api/v1/admin/listings/"+listing.id())).body(listing);
    }
    @PutMapping("/api/v1/admin/listings/{id}")
    ListingService.Listing update(@PathVariable String id,@RequestBody ListingService.Input input,Authentication actor){return service.update(id,input,actor.getName());}
    @PostMapping("/api/v1/admin/listings/{id}/{action}")
    ListingService.Listing transition(@PathVariable String id,@PathVariable String action,@RequestBody Revision input,Authentication actor){return service.transition(id,action,input.revision(),actor.getName());}
    @GetMapping("/api/v1/catalog")
    ResponseEntity<ListingService.PublicPage> catalog(@ModelAttribute CatalogQuery query){return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(service.catalog(query));}
    @GetMapping("/api/v1/catalog/sitemap")
    ResponseEntity<ListingService.PublicSitemapPage> sitemap(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="1000") int size){
        return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(service.sitemap(page,size));
    }
    @GetMapping("/api/v1/catalog/filter-options")
    ResponseEntity<ListingService.CatalogOptions> catalogOptions(){return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(service.catalogOptions());}
    @GetMapping("/api/v1/catalog/{id}")
    ListingService.PublicDetail detail(@PathVariable String id){return service.detail(id);}
}
