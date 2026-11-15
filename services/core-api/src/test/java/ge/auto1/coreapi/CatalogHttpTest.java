package ge.auto1.coreapi;

import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CatalogHttpTest {
    static {
        // This Windows execution host cannot connect AF_UNIX selector pipes.
        // A nonexistent socket directory makes the JDK use TCP loopback instead.
        // Local test JVM only; no machine or application setting is changed.
        if (System.getProperty("os.name").startsWith("Windows")) {
            System.setProperty("jdk.net.unixdomain.tmpdir",
                Path.of(System.getProperty("java.io.tmpdir"), "auto1-no-unix-" + UUID.randomUUID()).toString());
        }
    }
    @Autowired TestRestTemplate http;

    @Test void absentPublicDetailRemains404ThroughRealServletDispatch() {
        assertEquals(404, http.getForEntity("/api/v1/catalog/not-present", String.class).getStatusCode().value());
    }
    @Test void privateEndpointsRemainClosedOverHttp() {
        assertEquals(401, http.getForEntity("/api/v1/admin/sources", String.class).getStatusCode().value());
        assertEquals(401, http.getForEntity("/internal/v1/status", String.class).getStatusCode().value());
    }
}
