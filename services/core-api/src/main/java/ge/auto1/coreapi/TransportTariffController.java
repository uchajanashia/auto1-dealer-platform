package ge.auto1.coreapi;

import org.springframework.context.annotation.Profile;

import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile({"database","infrastructure"})
class TransportTariffController {
    private final TransportTariffService service;
    TransportTariffController(TransportTariffService service){this.service=service;}
    @GetMapping("/api/v1/admin/transport-tariffs")
    ResponseEntity<List<TransportTariffService.Tariff>> list(){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list());}
    @PostMapping("/api/v1/admin/transport-tariffs")
    ResponseEntity<TransportTariffService.Tariff> create(@RequestBody TransportTariffService.Input input,Authentication actor){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.create(input,actor.getName()));}
    @PutMapping("/api/v1/admin/transport-tariffs/{id}")
    ResponseEntity<TransportTariffService.Tariff> update(@PathVariable String id,@RequestBody TransportTariffService.Input input,Authentication actor){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.update(id,input,actor.getName()));}
}
