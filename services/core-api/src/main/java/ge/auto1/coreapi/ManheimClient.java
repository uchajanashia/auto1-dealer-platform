package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Private service boundary. Never forwards raw upstream errors or credentials to clients/logs. */
@Component
@Profile({"database","infrastructure"})
class ManheimClient {
    private final ObjectMapper json;
    private final URI base;
    private final String key;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    ManheimClient(Environment env,ObjectMapper json) {
        this.json=json;
        String url=env.getProperty("MANHEIM_CONNECTOR_URL","");
        key=env.getProperty("MANHEIM_SERVICE_KEY","");
        if(url.isBlank()){base=null;return;}
        URI candidate=URI.create(url);
        boolean insecure=env.getProperty("MANHEIM_ALLOW_INSECURE_INTERNAL",Boolean.class,false);
        if(candidate.getHost()==null || candidate.getUserInfo()!=null || candidate.getQuery()!=null || candidate.getFragment()!=null
            || !("https".equals(candidate.getScheme()) || (insecure&&"http".equals(candidate.getScheme())))
            || !(candidate.getPath().isEmpty()||candidate.getPath().equals("/")) || key.length()<32)
            throw new IllegalStateException("Configure a private HTTPS connector origin and service key of at least 32 characters. Local HTTP requires explicit opt-in.");
        base=URI.create(url.replaceAll("/+$","")+"/");
    }
    boolean configured(){return base!=null;}
    ObjectNode status() {
        if(!configured()) {
            ObjectNode out=json.createObjectNode();out.put("state","UNCONFIGURED");out.put("credentialConfigured",false);
            out.putNull("credentialVersion");out.putNull("lastValidatedAt");out.put("endpointConfigured",false);out.putNull("lastRun");
            out.put("loginAvailable",false);out.put("loginMode","UNAVAILABLE");out.put("demoMode",false);out.put("connected",false);out.putNull("authExpiresAt");
            out.putNull("lastConnectionAttempt");
            out.putObject("schedule").put("enabled",false).put("intervalMinutes",15).putNull("nextRunAt");
            return out;
        }
        return cleanStatus(request("GET","status",null));
    }
    ObjectNode credential(String token) {
        if(token==null||token.isBlank()||token.length()>16000||token.indexOf('\n')>=0||token.indexOf('\r')>=0)
            throw new ApiProblem(400,"INVALID_TOKEN","Enter a valid token.");
        return cleanStatus(request("POST","credential",Map.of("token",token.trim())));
    }
    ObjectNode sync(){return cleanRun(request("POST","sync",Map.of()));}
    ObjectNode connect(String username,String password){
        if(username==null||username.isBlank()||username.length()>254||password==null||password.isEmpty()||password.length()>1024
            ||username.chars().anyMatch(c->c==0||c=='\r'||c=='\n')||password.chars().anyMatch(c->c==0||c=='\r'||c=='\n'))
            throw new ApiProblem(400,"INVALID_LOGIN","Enter a valid username and password.");
        return cleanStatus(request("POST","connect",Map.of("username",username.trim(),"password",password),40));
    }
    ObjectNode disconnect(){return cleanStatus(request("POST","disconnect",Map.of()));}
    ObjectNode schedule(Boolean enabled,Integer intervalMinutes){
        if(enabled==null||intervalMinutes==null||intervalMinutes<5||intervalMinutes>1440)
            throw new ApiProblem(400,"INVALID_SCHEDULE","Choose an interval between 5 and 1440 minutes.");
        return cleanStatus(request("PUT","schedule",Map.of("enabled",enabled,"intervalMinutes",intervalMinutes)));
    }
    ObjectNode run(String id){
        validateRunId(id);
        return cleanRun(request("GET","runs/"+id,null));
    }
    ObjectNode stop(String id){validateRunId(id);return cleanRun(request("POST","runs/"+id+"/stop",Map.of()));}
    ObjectNode retry(String id){validateRunId(id);return cleanRun(request("POST","runs/"+id+"/retry",Map.of()));}
    private void validateRunId(String id){
        if(id==null||!id.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"))
            throw new ApiProblem(400,"INVALID_RUN","Invalid run identifier.");
    }
    ObjectNode history(int limit,String before){
        if(limit<1||limit>100||before==null||!before.isEmpty()&&!before.matches("[A-Za-z0-9_-]{1,200}"))
            throw new ApiProblem(400,"INVALID_PAGE","Choose a history page size between one and 100 and a valid cursor.");
        JsonNode page=request("GET","runs?limit="+limit+(before.isEmpty()?"":"&before="+before),null);
        if(!page.path("items").isArray()||page.path("items").size()>limit||!page.has("nextCursor"))throw unavailable();
        JsonNode cursor=page.path("nextCursor");
        if(!cursor.isNull()&&(!cursor.isTextual()||!cursor.asText().matches("[A-Za-z0-9_-]{1,200}")||page.path("items").isEmpty()))throw unavailable();
        ObjectNode out=json.createObjectNode();var items=out.putArray("items");
        Set<String> states=Set.of("QUEUED","RUNNING","COMPLETED","PARTIAL","FAILED","AUTH_REQUIRED","PERMISSION_DENIED","RATE_LIMITED","INTERRUPTED","LIMIT_REACHED");
        Set<String> codes=Set.of("AUTH_REQUIRED","PERMISSION_DENIED","RATE_LIMITED","INTERRUPTED","LIMIT_REACHED","PROCESS_RESTARTED","IMPORT_FAILED","INCOMPLETE_RESPONSE","UNSTABLE_PAGINATION","UPSTREAM_UNAVAILABLE","INVALID_RESPONSE","INVALID_RESPONSE_SIZE","INVALID_RESPONSE_ENCODING","INVALID_RESPONSE_GRAPHQL","INVALID_RESPONSE_ENVELOPE","INVALID_RESPONSE_INVENTORY_JSON","INVALID_RESPONSE_INVENTORY_SHAPE","INVALID_RESPONSE_PAGE_LIMIT","INVALID_RESPONSE_RECORD","INVALID_RESPONSE_RESULT","INVALID_RESPONSE_TOTAL","INVALID_RECORD","INVALID_TOKEN","INVALID_PAGE","ENDPOINT_UNCONFIGURED","CONFIGURATION_REQUIRED","DATA_ENCODING_FAILED");
        Set<String> ids=new HashSet<>();
        for(JsonNode row:page.path("items")){
            String id=row.path("id").asText();
            if(!id.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}")||!ids.add(id)||!states.contains(row.path("state").asText()))throw unavailable();
            for(String field:List.of("seen","stored"))if(!row.path(field).isIntegralNumber()||!row.path(field).canConvertToLong()||row.path(field).asLong()<0)throw unavailable();
            ObjectNode item=cleanRun(row);
            try{
                item.put("startedAt",java.time.Instant.parse(row.path("startedAt").asText()).toString());
                if(!row.has("completedAt"))throw new IllegalArgumentException();
                if(!row.path("completedAt").isNull())item.put("completedAt",java.time.Instant.parse(row.path("completedAt").asText()).toString());
            }catch(Exception invalid){throw unavailable();}
            if(!row.path("errorCode").isNull()&&!codes.contains(row.path("errorCode").asText()))item.put("errorCode","IMPORT_FAILED");
            items.add(item);
        }
        out.set("nextCursor",cursor);return out;
    }
    JsonNode changes(long after){return request("GET","changes?after="+after+"&limit=100",null);}
    private JsonNode request(String method,String path,Object body) {
        return request(method,path,body,25);
    }
    private JsonNode request(String method,String path,Object body,int timeoutSeconds) {
        if(!configured())throw new ApiProblem(503,"CONNECTOR_UNCONFIGURED","Configure the Manheim connector first.");
        try{
            HttpRequest.Builder b=HttpRequest.newBuilder(base.resolve("internal/v1/manheim/"+path))
                .timeout(Duration.ofSeconds(timeoutSeconds)).header("X-Service-Key",key).header("Accept","application/json");
            b.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
            if(body!=null)b.header("Content-Type","application/json");
            CompletableFuture<HttpResponse<byte[]>> pending=http.sendAsync(b.build(),info->new BoundedBody());
            HttpResponse<byte[]> response;
            try{response=pending.get(timeoutSeconds,TimeUnit.SECONDS);}
            catch(TimeoutException ex){pending.cancel(true);throw unavailable();}
            catch(InterruptedException ex){pending.cancel(true);throw ex;}
            byte[] bytes=response.body();
            if(response.statusCode()<200||response.statusCode()>299){
                String code="CONNECTOR_UNAVAILABLE";
                try{
                    String value=json.readTree(bytes).path("code").asText();
                    if(Set.of("AUTH_REQUIRED","PERMISSION_DENIED","RATE_LIMITED","UPSTREAM_UNAVAILABLE","INVALID_RESPONSE","ENDPOINT_UNCONFIGURED","CONFIGURATION_REQUIRED","INVALID_TOKEN","SYNC_BUSY","INVALID_LOGIN","INVALID_CREDENTIALS","LOGIN_FAILED","LOGIN_UNAVAILABLE","INVALID_SCHEDULE","CREDENTIAL_REQUIRED","INVALID_PAGE","RUN_NOT_FOUND","RUN_NOT_RETRYABLE","ACCOUNT_SCOPE_MISMATCH").contains(value))code=value;
                }catch(Exception ignored){}
                int status=switch(response.statusCode()){case 400,422->400;case 404->404;case 409->409;case 429->429;default->503;};
                throw new ApiProblem(status,code,"Manheim operation could not be completed. Check source connection status.");
            }
            JsonNode result=json.readTree(bytes);
            if(result==null||!result.isObject())throw new IOException("Invalid response");
            return result;
        }catch(ApiProblem ex){throw ex;}
        catch(InterruptedException ex){Thread.currentThread().interrupt();throw unavailable();}
        catch(Exception ex){throw unavailable();}
    }
    /** The async future completes only after the bounded body, so the deadline also covers slow streams. */
    private static final class BoundedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> delegate=HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;
        private long bytes;
        private boolean terminated;
        public CompletionStage<byte[]> getBody(){return delegate.getBody();}
        public void onSubscribe(Flow.Subscription value){subscription=value;delegate.onSubscribe(value);}
        public void onNext(List<ByteBuffer> buffers){
            if(terminated)return;
            for(ByteBuffer buffer:buffers)bytes+=buffer.remaining();
            if(bytes>4L*1024*1024){
                terminated=true;subscription.cancel();delegate.onError(new IOException("Response limit"));
            }else delegate.onNext(buffers);
        }
        public void onError(Throwable error){if(!terminated){terminated=true;delegate.onError(error);}}
        public void onComplete(){if(!terminated){terminated=true;delegate.onComplete();}}
    }
    private ApiProblem unavailable(){return new ApiProblem(503,"CONNECTOR_UNAVAILABLE","The Manheim connector is temporarily unavailable.");}
    private ObjectNode cleanStatus(JsonNode node){
        ObjectNode out=select(node,"state","credentialConfigured","credentialVersion","lastValidatedAt","endpointConfigured","loginAvailable","loginMode","demoMode","connected","authExpiresAt");
        out.set("schedule",node.path("schedule").isObject()?select(node.path("schedule"),"enabled","intervalMinutes","nextRunAt"):json.nullNode());
        out.set("lastRun",node.path("lastRun").isObject()?cleanRun(node.path("lastRun")):json.nullNode());
        out.set("lastConnectionAttempt",cleanAttempt(node.path("lastConnectionAttempt")));return out;
    }
    private JsonNode cleanAttempt(JsonNode node){
        if(!node.isObject()||!Set.of("VALIDATED","REJECTED").contains(node.path("outcome").asText()))return json.nullNode();
        ObjectNode out=json.createObjectNode();out.put("outcome",node.path("outcome").asText());
        try{out.put("attemptedAt",java.time.Instant.parse(node.path("attemptedAt").asText()).toString());}
        catch(Exception invalid){return json.nullNode();}
        String code=node.path("errorCode").asText("");
        Set<String> codes=Set.of("AUTH_REQUIRED","PERMISSION_DENIED","RATE_LIMITED","UPSTREAM_UNAVAILABLE","INVALID_RESPONSE","ENDPOINT_UNCONFIGURED","CONFIGURATION_REQUIRED","INVALID_TOKEN","SYNC_BUSY","INVALID_LOGIN","INVALID_CREDENTIALS","LOGIN_FAILED","LOGIN_UNAVAILABLE","CREDENTIAL_UNREADABLE","INTERRUPTED","CONNECTION_FAILED");
        if(codes.contains(code))out.put("errorCode",code);else out.putNull("errorCode");
        JsonNode status=node.path("upstreamStatus");
        if(status.isIntegralNumber()&&status.canConvertToInt()&&status.intValue()>=100&&status.intValue()<=599)out.put("upstreamStatus",status.intValue());else out.putNull("upstreamStatus");
        String auth=node.path("upstreamAuthError").asText("");
        if(Set.of("invalid_token","insufficient_scope","invalid_request").contains(auth))out.put("upstreamAuthError",auth);else out.putNull("upstreamAuthError");
        return out;
    }
    private ObjectNode cleanRun(JsonNode node){return select(node,"id","state","seen","stored","errorCode","startedAt","completedAt");}
    private ObjectNode select(JsonNode node,String... fields){
        ObjectNode out=json.createObjectNode();for(String field:fields)out.set(field,node.has(field)?node.get(field):json.nullNode());return out;
    }
}
