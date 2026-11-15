package ge.auto1.connectormanheim;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class AcceptedCredentialMetadataTest {
    private final ObjectMapper mapper=new ObjectMapper();
    String token(String claims){return "fixture."+Base64.getUrlEncoder().withoutPadding().encodeToString(claims.getBytes(java.nio.charset.StandardCharsets.UTF_8))+".fixture";}
    @Test void opaqueMalformedAndMissingIdentityDoNotInventBinding(){
        for(String value:List.of("opaque-token","a.invalid==.z",token("[]"),token("{\"sub\":\"owner\"}"))){var data=AcceptedCredentialMetadata.read(value,mapper);assertNull(data.identityHash());assertNull(data.expiresAt());}
    }
    @Test void boundedAcceptedClaimsAreHashedAndExpiryPreserved(){
        var first=AcceptedCredentialMetadata.read(token("{\"iss\":\"fixture\",\"sub\":\"one\",\"exp\":1800000000}"),mapper);
        var second=AcceptedCredentialMetadata.read(token("{\"iss\":\"fixture\",\"sub\":\"two\",\"exp\":1800000000}"),mapper);
        assertEquals(64,first.identityHash().length());assertNotEquals(first.identityHash(),second.identityHash());assertEquals(1800000000L,first.expiresAt().getEpochSecond());
    }
}
