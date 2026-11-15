package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class ManheimAlbumClientTest {
    static {if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",java.nio.file.Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+UUID.randomUUID()).toString());}
    final ObjectMapper json=new ObjectMapper();
    @Test void reportAlbumExcludesDamageDeduplicatesAndDoesNotForwardToken()throws Exception{
        exercise(false);
    }
    @Test void missingReportAlbumFallsBackToVinWithCredentialOnlyOnListings()throws Exception{
        exercise(true);
    }
    private void exercise(boolean fallback)throws Exception{
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        List<String> requests=new ArrayList<>();
        server.createContext("/",exchange->{
            String path=exchange.getRequestURI().getPath();requests.add(path);
            boolean listing=path.startsWith("/listings/");
            assertEquals(listing?"Bearer synthetic-album-token":null,exchange.getRequestHeaders().getFirst("Authorization"));
            String body=path.equals("/report")?(fallback?"{}":"{\"mediaAssets\":\"album-1\"}"):
                listing?"{\"items\":[{\"images\":[{\"largeUrl\":\"https://images.test/vin.jpg\"}]}]}":
                "{\"data\":{\"path\":\"https://images.test/\",\"list\":[{\"path\":\"front.jpg\",\"category\":[\"exterior\"]},{\"path\":\"damage.jpg\",\"category\":[\"damages\"]},{\"path\":\"front.jpg\"},{\"path\":\"rear.jpg\"}]}}";
            byte[] bytes=body.getBytes(StandardCharsets.UTF_8);exchange.sendResponseHeaders(200,bytes.length);
            exchange.getResponseBody().write(bytes);exchange.close();
        });server.start();
        try{
            var env=new MockEnvironment();env.setActiveProfiles("fixture");
            env.setProperty("MANHEIM_ALBUM_FIXTURE_URL","http://127.0.0.1:"+server.getAddress().getPort());
            var client=new ManheimAlbumClient(env,json);
            var images=client.fetch("synthetic-album-token",json.readTree("{\"disclosureId\":\"report-1\",\"vin\":\"1HGBH41JXMN109186\"}"));
            assertEquals(fallback?List.of("https://images.test/vin.jpg"):List.of("https://images.test/front.jpg","https://images.test/rear.jpg"),images);
            assertEquals(fallback?List.of("/report","/listings/vin/1HGBH41JXMN109186"):List.of("/report","/1.6/group/web/album-1"),requests);
        }finally{server.stop(0);}
    }
    @Test void fixtureCannotSendCredentialsToLiveHosts()throws Exception{
        var env=new MockEnvironment();env.setActiveProfiles("fixture");
        assertNull(new ManheimAlbumClient(env,json).fetch("synthetic-album-token",json.readTree("{\"vin\":\"1HGBH41JXMN109186\"}")));
    }
}
