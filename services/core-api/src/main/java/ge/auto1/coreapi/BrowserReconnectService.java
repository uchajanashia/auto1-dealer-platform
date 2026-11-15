package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/** Short-lived owner/session-bound handoff. No provider password, SMS code or token is retained here. */
@Service @Profile({"database","infrastructure"})
class BrowserReconnectService {
    record Issued(String ticket,Instant expiresAt) {}
    private record Pending(String owner,String sessionHash,Instant expiresAt) {}
    private static final int MAX_PENDING=256;
    private static final Duration TTL=Duration.ofSeconds(120);
    private final Map<String,Pending> pending=new HashMap<>();
    private final SecureRandom random=new SecureRandom();
    private final ManheimClient client;
    private final Environment env;
    private final Clock clock;

    @Autowired BrowserReconnectService(ManheimClient client,Environment env){this(client,env,Clock.systemUTC());}
    BrowserReconnectService(ManheimClient client,Environment env,Clock clock){this.client=client;this.env=env;this.clock=clock;}

    boolean available(ObjectNode status){
        return env.getProperty("MANHEIM_BROWSER_RECONNECT_ENABLED",Boolean.class,false)&&client.configured()
            &&status.path("demoMode").isBoolean()&&!status.path("demoMode").asBoolean()
            &&status.path("endpointConfigured").isBoolean()&&status.path("endpointConfigured").asBoolean();
    }
    ObjectNode decorate(ObjectNode status){status.put("browserReconnectAvailable",available(status));return status;}
    Issued create(String owner,String sessionId){
        requireIdentity(owner,sessionId);requireAvailable();
        synchronized(pending){
            Instant now=clock.instant();String sessionHash=hash(sessionId);
            pending.entrySet().removeIf(entry->!entry.getValue().expiresAt().isAfter(now)
                ||entry.getValue().owner().equals(owner)&&entry.getValue().sessionHash().equals(sessionHash));
            if(pending.size()>=MAX_PENDING)throw new ApiProblem(429,"BROWSER_RECONNECT_BUSY","Too many reconnect attempts. Try again shortly.");
            byte[] bytes=new byte[32];random.nextBytes(bytes);
            String ticket=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
            Instant expires=now.plus(TTL);pending.put(hash(ticket),new Pending(owner,sessionHash,expires));
            return new Issued(ticket,expires);
        }
    }
    ObjectNode complete(String owner,String sessionId,String ticket,String token){
        requireIdentity(owner,sessionId);
        if(ticket==null||!ticket.matches("[A-Za-z0-9_-]{43}"))throw invalid();
        synchronized(pending){
            String key=hash(ticket);Pending entry=pending.get(key);
            if(entry==null)throw invalid();
            if(!entry.expiresAt().isAfter(clock.instant())){pending.remove(key);throw invalid();}
            if(!entry.owner().equals(owner)||!entry.sessionHash().equals(hash(sessionId)))throw invalid();
            // Consume before any external call: parallel completion and failed exchange cannot reuse it.
            pending.remove(key);
        }
        requireAvailable();
        return decorate(client.credential(token));
    }
    private void requireAvailable(){
        if(!env.getProperty("MANHEIM_BROWSER_RECONNECT_ENABLED",Boolean.class,false)||!client.configured())throw unavailable();
        if(!available(client.status()))throw unavailable();
    }
    private static void requireIdentity(String owner,String sessionId){if(owner==null||owner.isBlank()||sessionId==null||sessionId.isBlank())throw invalid();}
    private static String hash(String input){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8)));}
        catch(NoSuchAlgorithmException impossible){throw new IllegalStateException("SHA-256 unavailable",impossible);}
    }
    private static ApiProblem invalid(){return new ApiProblem(400,"BROWSER_RECONNECT_INVALID","Reconnect attempt expired or is invalid. Start again from this signed-in session.");}
    private static ApiProblem unavailable(){return new ApiProblem(409,"BROWSER_RECONNECT_UNAVAILABLE","Browser reconnection is not enabled for this live source.");}
}
