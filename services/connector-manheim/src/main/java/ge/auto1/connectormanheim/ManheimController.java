package ge.auto1.connectormanheim;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
@RestController @Profile({"database","infrastructure"})
@RequestMapping("/internal/v1/manheim")
class ManheimController {
    private final ManheimService service;
    ManheimController(ManheimService service){this.service=service;}
    record Credential(String token){}
    record Login(String username,String password){}
    record Schedule(Boolean enabled,Integer intervalMinutes){}
    @GetMapping("/status") ManheimService.Status status(){return service.status();}
    @PostMapping("/credential") ManheimService.Status credential(@RequestBody Credential input){return service.credential(input.token());}
    @PostMapping("/connect") ManheimService.Status connect(@RequestBody Login input){return service.connect(input.username(),input.password());}
    @PostMapping("/disconnect") ManheimService.Status disconnect(){return service.disconnect();}
    @PutMapping("/schedule") ManheimService.Status schedule(@RequestBody Schedule input){return service.schedule(input.enabled(),input.intervalMinutes());}
    @PostMapping("/sync") ResponseEntity<ManheimService.Run> sync(){return ResponseEntity.accepted().body(service.start());}
    @GetMapping("/runs/{id}") ManheimService.Run run(@PathVariable String id){return service.get(id);}
    @PostMapping("/runs/{id}/stop") ResponseEntity<ManheimService.Run> stop(@PathVariable String id){return ResponseEntity.accepted().body(service.requestStop(id));}
    @PostMapping("/runs/{id}/retry") ResponseEntity<ManheimService.Run> retry(@PathVariable String id){return ResponseEntity.accepted().body(service.retry(id));}
    @GetMapping("/runs") ResponseEntity<ManheimService.RunPage> history(@RequestParam(defaultValue="20")int limit,@RequestParam(defaultValue="")String before){
        return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore()).body(service.history(limit,before));
    }
    @GetMapping("/changes") ManheimService.Changes changes(@RequestParam(defaultValue="0")long after,@RequestParam(defaultValue="100")int limit){return service.changes(after,limit);}
}
