package ge.auto1.connectormanheim;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.context.annotation.Profile;
@Component @Profile({"database","infrastructure"})
class TokenCipher {
    private final Environment env;
    TokenCipher(Environment env){this.env=env;}
    private SecretKeySpec key(){
        try{
            byte[] key=Base64.getDecoder().decode(env.getProperty("MANHEIM_TOKEN_KEY_BASE64",""));
            if(key.length!=32)throw new IllegalArgumentException();
            return new SecretKeySpec(key,"AES");
        }catch(IllegalArgumentException error){throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");}
    }
    String encrypt(String plaintext){
        var key=key();
        try{
            byte[] nonce=new byte[12];new SecureRandom().nextBytes(nonce);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,key,new GCMParameterSpec(128,nonce));
            cipher.updateAAD("auto1-manheim-credential-v1".getBytes(StandardCharsets.UTF_8));
            byte[] encrypted=cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(ByteBuffer.allocate(nonce.length+encrypted.length).put(nonce).put(encrypted).array());
        }catch(Exception error){throw new ConnectorProblem(500,"CREDENTIAL_STORAGE_FAILED");}
    }
    String decrypt(String value){
        var key=key();
        try{
            ByteBuffer bytes=ByteBuffer.wrap(Base64.getDecoder().decode(value));
            byte[] nonce=new byte[12];bytes.get(nonce);byte[] encrypted=new byte[bytes.remaining()];bytes.get(encrypted);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,nonce));
            cipher.updateAAD("auto1-manheim-credential-v1".getBytes(StandardCharsets.UTF_8));
            return new String(cipher.doFinal(encrypted),StandardCharsets.UTF_8);
        }catch(Exception error){throw new ConnectorProblem(500,"CREDENTIAL_UNREADABLE");}
    }
}
