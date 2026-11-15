package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

/** Metadata only, NEVER authentication. Call only after the fixed upstream accepted the exact token,
 * or on a stored token previously accepted there. Opaque tokens have no asserted identity/expiry. */
record AcceptedCredentialMetadata(String identityHash,Instant expiresAt) {
    static AcceptedCredentialMetadata read(String token,ObjectMapper mapper){
        try{
            String[] parts=token.split("\\.",-1);
            if(parts.length!=3||parts[1].length()>16000)return new AcceptedCredentialMetadata(null,null);
            JsonNode claims=mapper.readTree(Base64.getUrlDecoder().decode(parts[1]));
            if(!claims.isObject())return new AcceptedCredentialMetadata(null,null);
            String identity=null;JsonNode subject=claims.path("sub"),issuer=claims.path("iss");
            if(subject.isTextual()&&!subject.asText().isBlank()&&subject.asText().length()<=500&&issuer.isTextual()&&!issuer.asText().isBlank()&&issuer.asText().length()<=500)
                identity=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest((issuer.asText()+"\0"+subject.asText()).getBytes(StandardCharsets.UTF_8)));
            Instant expiry=null;JsonNode exp=claims.path("exp");
            if(exp.isIntegralNumber()&&exp.canConvertToLong()&&exp.longValue()>0&&exp.longValue()<253402300800L)expiry=Instant.ofEpochSecond(exp.longValue());
            return new AcceptedCredentialMetadata(identity,expiry);
        }catch(Exception ignored){return new AcceptedCredentialMetadata(null,null);}
    }
}
