package ge.auto1.connectormanheim;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
@RestController
class SourceStatusController {
 @GetMapping("/internal/v1/status") Map<String,Object> status(){ return Map.of("source","manheim","state","UNCONFIGURED","liveImportEnabled",false); }
}
