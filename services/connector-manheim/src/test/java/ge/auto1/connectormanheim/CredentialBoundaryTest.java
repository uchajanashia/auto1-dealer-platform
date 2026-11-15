package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class CredentialBoundaryTest {
    static {
        if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",java.nio.file.Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+java.util.UUID.randomUUID()).toString());
    }
    @Test void encryptionKeyIsRequiredAndTamperingFailsClosed(){
        var absent=new TokenCipher(new MockEnvironment());
        assertThrows(ConnectorProblem.class,()->absent.encrypt("synthetic-token"));
        var cipher=new TokenCipher(new MockEnvironment().withProperty("MANHEIM_TOKEN_KEY_BASE64",Base64.getEncoder().encodeToString(new byte[32])));
        byte[] encrypted=Base64.getDecoder().decode(cipher.encrypt("synthetic-token"));
        encrypted[encrypted.length-1]^=1;
        assertThrows(ConnectorProblem.class,()->cipher.decrypt(Base64.getEncoder().encodeToString(encrypted)));
    }
    @Test void unconfiguredOrUntrustedEndpointCannotReceiveToken(){
        var env=new MockEnvironment();
        var client=new ManheimClient(env,new ObjectMapper());
        assertFalse(client.configured());
        assertThrows(ConnectorProblem.class,()->client.fetch("synthetic-token",0,1));
        env.setProperty("MANHEIM_SEARCH_ID","00000000-0000-0000-0000-000000000001");
        env.setProperty("MANHEIM_API_BASE_URL","https://api.manheim.com.attacker.invalid");
        assertFalse(client.configured());
        assertThrows(ConnectorProblem.class,()->client.fetch("synthetic-token",0,1));
        env.setProperty("MANHEIM_API_BASE_URL","http://127.0.0.1:9000");
        assertFalse(client.configured()); // fixture profile is explicitly required
        env.setProperty("MANHEIM_API_BASE_URL","https://api.manheim.com");
        assertTrue(client.configured());
    }
    @Test void loginRequiresApprovedClientAndTrustedOriginBeforeSendingPassword(){
        var env=new MockEnvironment();var login=new ManheimLoginClient(env,new ObjectMapper());
        assertFalse(login.configured());
        assertEquals("LOGIN_UNAVAILABLE",assertThrows(ConnectorProblem.class,()->login.login("owner","password")).code);
        env.setProperty("MANHEIM_OAUTH_CLIENT_ID","fixture-client");env.setProperty("MANHEIM_OAUTH_CLIENT_SECRET","fixture-secret");
        assertTrue(login.configured());
        env.setProperty("MANHEIM_API_BASE_URL","https://api.manheim.com.attacker.invalid");assertFalse(login.configured());
        assertEquals("LOGIN_UNAVAILABLE",assertThrows(ConnectorProblem.class,()->login.login("owner","password")).code);
        env.setProperty("MANHEIM_API_BASE_URL","http://127.0.0.1:9000");assertFalse(login.configured());
        env.setActiveProfiles("fixture");assertTrue(login.configured());
        assertEquals("INVALID_LOGIN",assertThrows(ConnectorProblem.class,()->login.login("owner","bad\r\npassword")).code);
    }
    @Test void fixtureInventoryCannotUseDefaultOrExplicitLiveOrigin(){
        var env=new MockEnvironment().withProperty("MANHEIM_SEARCH_ID","00000000-0000-0000-0000-000000000001");
        env.setActiveProfiles("database","fixture");
        var client=new ManheimClient(env,new ObjectMapper());
        assertFalse(client.configured(),"The default live origin must fail closed in fixture mode");
        assertEquals("CONFIGURATION_REQUIRED",assertThrows(ConnectorProblem.class,()->client.fetch("synthetic-token",0,1)).code);
        env.setProperty("MANHEIM_API_BASE_URL","https://api.manheim.com:443/");
        assertFalse(client.configured(),"An explicitly configured live origin must also be rejected");
        env.setProperty("MANHEIM_API_BASE_URL","http://127.0.0.1:9000");assertTrue(client.configured());
        env.setActiveProfiles("database");assertFalse(client.configured(),"Nonfixture mode must reject loopback HTTP");
        env.setProperty("MANHEIM_API_BASE_URL","https://api.manheim.com");assertTrue(client.configured());
    }
    @Test void fixtureLoginCannotSendPasswordToDefaultOrExplicitLiveOrigin(){
        var env=new MockEnvironment().withProperty("MANHEIM_OAUTH_CLIENT_ID","fixture-client").withProperty("MANHEIM_OAUTH_CLIENT_SECRET","fixture-secret");
        env.setActiveProfiles("database","fixture");
        var login=new ManheimLoginClient(env,new ObjectMapper());
        assertFalse(login.configured(),"The default live OAuth origin must fail closed in fixture mode");
        assertEquals("LOGIN_UNAVAILABLE",assertThrows(ConnectorProblem.class,()->login.login("owner","synthetic-password")).code);
        env.setProperty("MANHEIM_API_BASE_URL","https://api.manheim.com:443/");assertFalse(login.configured());
        env.setProperty("MANHEIM_API_BASE_URL","http://127.0.0.1:9000");assertTrue(login.configured());
        env.setActiveProfiles("database");assertFalse(login.configured(),"Nonfixture OAuth must reject loopback HTTP");
        env.setProperty("MANHEIM_API_BASE_URL","https://api.manheim.com");assertTrue(login.configured());
    }
}
