package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import java.net.*;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Supported resource-owner OAuth flow. No browser-cookie/SMS emulation or password storage. */
@Component @Profile({"database","infrastructure"})
class ManheimLoginClient {
    record Access(String token,Instant expiresAt) {}
    private final Environment env;private final ObjectMapper mapper;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NEVER).build();
    ManheimLoginClient(Environment env,ObjectMapper mapper){this.env=env;this.mapper=mapper;}
    boolean fixture(){return Arrays.asList(env.getActiveProfiles()).contains("fixture");}
    boolean configured(){try{endpoint();clientCredentials();return true;}catch(ConnectorProblem e){return false;}}
    private URI endpoint(){
        try{
            URI origin=URI.create(env.getProperty("MANHEIM_API_BASE_URL","https://api.manheim.com"));
            boolean live="https".equals(origin.getScheme())&&"api.manheim.com".equals(origin.getHost())&&(origin.getPort()==-1||origin.getPort()==443);
            boolean local="http".equals(origin.getScheme())&&"127.0.0.1".equals(origin.getHost())&&origin.getPort()>0&&origin.getPort()<=65535;
            // A fixture deployment must never forward a submitted password to live Manheim.
            if((fixture()?!local:!live)||origin.getUserInfo()!=null||origin.getQuery()!=null||origin.getFragment()!=null||!(origin.getPath().isEmpty()||origin.getPath().equals("/")))throw new IllegalArgumentException();
            return URI.create(origin.toString().replaceAll("/$","")+"/oauth2/token.oauth2");
        }catch(Exception e){throw new ConnectorProblem(422,"LOGIN_UNAVAILABLE");}
    }
    private String clientCredentials(){
        String id=env.getProperty("MANHEIM_OAUTH_CLIENT_ID",""),secret=env.getProperty("MANHEIM_OAUTH_CLIENT_SECRET","");
        if(id.isBlank()||secret.isBlank()||id.contains(":")||id.length()>1024||secret.length()>4096||id.chars().anyMatch(Character::isISOControl)||secret.chars().anyMatch(Character::isISOControl))
            throw new ConnectorProblem(422,"LOGIN_UNAVAILABLE");
        return Base64.getEncoder().encodeToString((id+":"+secret).getBytes(StandardCharsets.UTF_8));
    }
    Access login(String username,String password){
        if(username==null||username.isBlank()||username.length()>254||password==null||password.isEmpty()||password.length()>1024
            ||username.chars().anyMatch(Character::isISOControl)||password.chars().anyMatch(Character::isISOControl))throw new ConnectorProblem(400,"INVALID_LOGIN");
        URI endpoint=endpoint();String authorization=clientCredentials();
        String scope=env.getProperty("MANHEIM_OAUTH_SCOPE","");
        if(scope.length()>2048||scope.chars().anyMatch(Character::isISOControl))throw new ConnectorProblem(422,"LOGIN_UNAVAILABLE");
        String body="grant_type=password&username="+form(username.trim())+"&password="+form(password)+(scope.isBlank()?"":"&scope="+form(scope));
        try{
            HttpRequest request=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(8))
                .header("Authorization","Basic "+authorization).header("Accept","application/json")
                .header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(body)).build();
            CompletableFuture<HttpResponse<byte[]>> pending=http.sendAsync(request,info->new SmallBody());
            HttpResponse<byte[]> response;
            try{response=pending.get(10,TimeUnit.SECONDS);}
            catch(TimeoutException e){pending.cancel(true);throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");}
            catch(InterruptedException e){pending.cancel(true);throw e;}
            if(response.statusCode()==429)throw new ConnectorProblem(422,"RATE_LIMITED");
            if(Set.of(400,401,403).contains(response.statusCode())){
                String error="";try{error=mapper.readTree(response.body()).path("error").asText();}catch(Exception ignored){}
                if(Set.of("invalid_client","unauthorized_client","invalid_scope","unsupported_grant_type").contains(error))throw new ConnectorProblem(422,"LOGIN_UNAVAILABLE");
                throw new ConnectorProblem(422,"LOGIN_FAILED");
            }
            if(response.statusCode()!=200)throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");
            JsonNode data=mapper.readTree(response.body());
            String token=data.path("access_token").asText("");
            if(token.length()<8||token.length()>16384||token.chars().anyMatch(Character::isWhitespace)||!"bearer".equalsIgnoreCase(data.path("token_type").asText()))throw new ConnectorProblem(422,"INVALID_RESPONSE");
            Instant expires=null;
            if(data.has("expires_in")){
                JsonNode seconds=data.path("expires_in");
                if(!seconds.isIntegralNumber()||!seconds.canConvertToLong()||seconds.asLong()<1||seconds.asLong()>31536000)throw new ConnectorProblem(422,"INVALID_RESPONSE");
                expires=Instant.now().plusSeconds(seconds.asLong());
            }
            return new Access(token,expires);
        }catch(ConnectorProblem e){throw e;}
        catch(InterruptedException e){Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");}
        catch(Exception e){throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");}
    }
    private static String form(String value){return URLEncoder.encode(value,StandardCharsets.UTF_8);}
    private static final class SmallBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> delegate=HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;private long bytes;
        public CompletionStage<byte[]> getBody(){return delegate.getBody();}
        public void onSubscribe(Flow.Subscription s){subscription=s;delegate.onSubscribe(s);}
        public void onNext(List<ByteBuffer> buffers){
            for(ByteBuffer buffer:buffers)bytes+=buffer.remaining();
            if(bytes>65536){subscription.cancel();delegate.onError(new IllegalStateException("OAuth response too large"));}else delegate.onNext(buffers);
        }
        public void onError(Throwable e){delegate.onError(e);}public void onComplete(){delegate.onComplete();}
    }
}
