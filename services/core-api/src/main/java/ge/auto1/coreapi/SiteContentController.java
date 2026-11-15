package ge.auto1.coreapi;

import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController @Profile({"database","infrastructure"})
class SiteContentController {
    private final SiteContentService service;
    SiteContentController(SiteContentService service){this.service=service;}
    @GetMapping("/api/v1/site-content") ResponseEntity<SiteContentService.Content> read(){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.read());}
    @GetMapping("/api/v1/admin/site-content") ResponseEntity<SiteContentService.Editor> editor(){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.editor());}
    @PostMapping("/api/v1/admin/site-content/preview") ResponseEntity<SiteContentService.PreviewTicket> preview(@RequestBody SiteContentService.Update input){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.preview(input));}
    @GetMapping("/api/v1/site-content/preview/{token}") ResponseEntity<SiteContentService.Content> previewContent(@PathVariable String token){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("X-Robots-Tag","noindex, nofollow").body(service.previewContent(token));}
    @GetMapping("/api/v1/admin/site-content/history") ResponseEntity<SiteContentService.HistoryPage> history(@RequestParam(required=false) Long beforeRevision,@RequestParam(defaultValue="20") int limit){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.history(beforeRevision,limit));}
    @GetMapping("/api/v1/admin/site-content/history/{revision}") ResponseEntity<SiteContentService.Snapshot> snapshot(@PathVariable long revision){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.snapshot(revision));}
    @PutMapping("/api/v1/admin/site-content") ResponseEntity<SiteContentService.Content> publish(@RequestBody SiteContentService.Update input,Authentication actor){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.update(input,actor.getName()));}
}
