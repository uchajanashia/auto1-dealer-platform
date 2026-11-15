package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.*;
import org.springframework.core.env.Environment;

/**
 * Read-only adapter for the production OneSearch web application's published BFF contract.
 * Grounding: https://strike-assets.manheim.com/build/oneSearch.js, inspected 2026-11-06.
 * This is a website compatibility adapter, not a promise of a separately supported public API.
 */
final class ManheimBffClient {
    private static final int MAX_BODY=8*1024*1024;
    private static final long DEADLINE_NANOS=TimeUnit.SECONDS.toNanos(20);
    private static final String MEDIA_TYPE="application/vnd.manheim.v10+json";
    // Published OneSearch card/export field arrays (module 45909), narrowed to our stored vehicle card.
    // Avoid full condition/build/disclosure enrichments and galleries on every search result.
    static final List<String> CARD_FIELDS=List.of("id","make","models","year","buyNowPrice","odometer","odometerUnits",
        "engineFuelType","transmission","comments","mainImage","disclosureId","pickupLocationCity","pickupLocationState",
        "vin","engineType","engineDisplacement","exteriorColor","interiorColor","conditionGrade","driveTrain","doorCount");
    // The published OneSearch sort list exposes its default `select` option as vinOrder:asc.
    // VIN ordering avoids the broad make/model/year/odometer ties, but VINs may be missing or repeated
    // and listings can change during offset pagination, so overlap and incomplete-run guards remain.
    static final String INVENTORY_SORT="vinOrder:asc";
    static final String QUERY="""
        query getExecuteSearchId($payload: String!, $environment: String!, $isLaneAlert: Boolean, $isForYou: Boolean, $isCheckTabType: Boolean) {
          getExecuteSearchId(payload: $payload, environment: $environment, isLaneAlert: $isLaneAlert, isForYou: $isForYou, isCheckTabType: $isCheckTabType) {
            compressed stringifiedJSON isLaneAlert isForYou
          }
        }
        """;
    private final Environment env;
    private final ObjectMapper mapper;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NEVER).build();

    ManheimBffClient(Environment env,ObjectMapper mapper){this.env=env;this.mapper=mapper;}

    boolean configured(){try{origin();searchId();appCode();return true;}catch(ConnectorProblem ex){return false;}}

    private URI origin(){
        String configured=env.getProperty("MANHEIM_BFF_BASE_URL","https://onesearch-api.manheim.com");
        try{
            URI uri=URI.create(configured);
            boolean fixture=Arrays.asList(env.getActiveProfiles()).contains("fixture");
            boolean live="https".equals(uri.getScheme())&&"onesearch-api.manheim.com".equals(uri.getHost())
                &&(uri.getPort()==-1||uri.getPort()==443);
            boolean local="http".equals(uri.getScheme())&&"127.0.0.1".equals(uri.getHost())
                &&uri.getPort()>0&&uri.getPort()<=65535;
            if((fixture?!local:!live)||uri.getRawUserInfo()!=null||uri.getRawQuery()!=null||uri.getRawFragment()!=null
                ||!(uri.getPath().isEmpty()||uri.getPath().equals("/")))throw new IllegalArgumentException();
            return URI.create(configured.replaceAll("/$","")+"/");
        }catch(IllegalArgumentException ex){throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");}
    }

    private String searchId(){
        String value=env.getProperty("MANHEIM_SEARCH_ID","");
        if(!value.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"))
            throw new ConnectorProblem(422,"ENDPOINT_UNCONFIGURED");
        return value;
    }

    private String appCode(){
        // The published application's absent customConfiguration.unifiedAppCode becomes literal "null"
        // through the Fetch Headers constructor. Do not invent another application identity.
        String value=env.getProperty("MANHEIM_BFF_APP_CODE","");
        if(value.isEmpty())return "null";
        if(!value.matches("[A-Za-z0-9_-]{1,80}"))throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");
        return value;
    }

    ManheimClient.Page fetch(String token,long start,int limit){
        URI base=origin();String id=searchId(),application=appCode();
        if(token==null||token.length()<8||token.length()>16000||token.chars().anyMatch(c->c<=32||c>=127))
            throw new ConnectorProblem(400,"INVALID_TOKEN");
        if(start<0||limit<1||limit>500)throw new ConnectorProblem(400,"INVALID_PAGE");
        long deadline=System.nanoTime()+DEADLINE_NANOS;
        try{
            // The published app authorizes once per token. Our runs and credential checks begin at zero
            // with a fixed token, so authorize their first page without retaining a credential marker.
            // Every later GraphQL request still enforces upstream authorization itself.
            if(start==0){
                HttpRequest authentication=HttpRequest.newBuilder(base.resolve("auth?environment=prod"))
                    .timeout(remaining(deadline)).header("Authorization","Bearer "+token)
                    .header("x-app-code",application).header("Cache-Control","no-store").GET().build();
                HttpResponse<byte[]> authorized=send(authentication,deadline,64*1024);
                requireSuccess(authorized);
            }

            Map<String,Object> payload=new LinkedHashMap<>();
            payload.put("searchId",id);payload.put("limit",limit);payload.put("start",start);
            payload.put("sortOptions",INVENTORY_SORT);payload.put("includeAllListings",true);
            // Match the published lean search contract; retaining all normalized card fields keeps pages bounded.
            payload.put("includeAllFields",false);payload.put("fields",CARD_FIELDS);payload.put("includeNotes",false);
            payload.put("includeFilters",false);payload.put("includeFacets",false);payload.put("includeTestData",false);
            Map<String,Object> body=Map.of("operationName","getExecuteSearchId","query",QUERY,
                "variables",Map.of("payload",mapper.writeValueAsString(payload),"environment","prod"));
            HttpRequest search=HttpRequest.newBuilder(base.resolve("graphql")).timeout(remaining(deadline))
                .header("Authorization","Bearer "+token).header("x-app-code",application)
                .header("x-source-env","production").header("Accept",MEDIA_TYPE).header("Content-Type",MEDIA_TYPE)
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body))).build();
            HttpResponse<byte[]> response=send(search,deadline,MAX_BODY);
            requireSuccess(response);
            return decode(response.body(),limit);
        }catch(ConnectorProblem ex){throw ex;}
        catch(InterruptedException ex){Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");}
        catch(Exception ex){throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");}
    }

    private HttpResponse<byte[]> send(HttpRequest request,long deadline,int maxBytes) throws Exception {
        CompletableFuture<HttpResponse<byte[]>> pending=http.sendAsync(request,info->new BoundedBody(maxBytes));
        try{return pending.get(remaining(deadline).toNanos(),TimeUnit.NANOSECONDS);}
        catch(TimeoutException ex){pending.cancel(true);throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");}
        catch(InterruptedException ex){pending.cancel(true);throw ex;}
    }

    private static Duration remaining(long deadline){
        long nanos=deadline-System.nanoTime();
        if(nanos<=0)throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");
        return Duration.ofNanos(nanos);
    }

    private static void requireSuccess(HttpResponse<?> response){
        int status=response.statusCode();
        if(status>=200&&status<300)return;
        String code=switch(status){case 401->"AUTH_REQUIRED";case 403->"PERMISSION_DENIED";case 429->"RATE_LIMITED";default->"UPSTREAM_UNAVAILABLE";};
        throw new ConnectorProblem(422,code,status,ManheimClient.authError(response.headers().allValues("WWW-Authenticate")));
    }

    private ManheimClient.Page decode(byte[] body,int limit){
        JsonNode envelope;
        try{envelope=mapper.readTree(body);}catch(Exception ex){throw invalid("ENVELOPE");}
        if(envelope==null||!envelope.isObject())throw invalid("ENVELOPE");
        JsonNode errors=envelope.get("errors");
        if(errors!=null&&!errors.isNull()&&(!errors.isArray()||!errors.isEmpty()))throw invalid("GRAPHQL");
        JsonNode result=envelope.path("data").path("getExecuteSearchId");
        JsonNode compressed=result.path("compressed"),encoded=result.path("stringifiedJSON");
        if(!result.isObject()||!encoded.isTextual()||(!compressed.isMissingNode()&&!compressed.isNull()&&!compressed.isBoolean()))throw invalid("RESULT");
        String value=encoded.textValue();
        if(value.length()>MAX_BODY)throw invalid("SIZE");
        byte[] plain;
        try{plain=compressed.asBoolean(false)?inflate(value):value.getBytes(java.nio.charset.StandardCharsets.UTF_8);}
        catch(ConnectorProblem ex){throw ex;}
        catch(Exception ex){throw invalid("ENCODING");}
        if(plain.length>MAX_BODY)throw invalid("SIZE");
        JsonNode data;
        try{data=mapper.readTree(plain);}catch(Exception ex){throw invalid("INVENTORY_JSON");}
        if(data==null||!data.path("items").isArray()||!data.path("totalCount").isIntegralNumber()
            ||!data.path("totalCount").canConvertToLong()||data.path("totalCount").asLong()<0)throw invalid("INVENTORY_SHAPE");
        List<JsonNode> items=new ArrayList<>();
        for(JsonNode item:data.path("items")){
            if(!item.isObject()||!item.path("id").isTextual()||item.path("id").asText().isBlank())throw invalid("RECORD");
            var card=(com.fasterxml.jackson.databind.node.ObjectNode)item.deepCopy();
            // OneSearch's explicit field selection uses pickup names; normalize only these grounded aliases.
            locationAlias(card,"locationCity","pickupLocationCity");locationAlias(card,"locationState","pickupLocationState");
            items.add(card);
        }
        long total=data.path("totalCount").asLong();
        if(items.size()>limit)throw invalid("PAGE_LIMIT");
        if(total<items.size())throw invalid("TOTAL");
        return new ManheimClient.Page(items,total);
    }

    private static void locationAlias(com.fasterxml.jackson.databind.node.ObjectNode item,String target,String source){
        if((!item.path(target).isTextual()||item.path(target).asText().isBlank())&&item.path(source).isTextual())
            item.set(target,item.get(source));
    }

    private static byte[] inflate(String value) throws IOException {
        byte[] encoded=Base64.getDecoder().decode(value);
        if(encoded.length>MAX_BODY)throw invalid("SIZE");
        boolean gzip=encoded.length>=2&&(encoded[0]&255)==0x1f&&(encoded[1]&255)==0x8b;
        try(InputStream input=gzip?new GZIPInputStream(new ByteArrayInputStream(encoded)):
            new InflaterInputStream(new ByteArrayInputStream(encoded));ByteArrayOutputStream output=new ByteArrayOutputStream()){
            byte[] block=new byte[8192];int size;
            while((size=input.read(block))!=-1){
                if(output.size()+size>MAX_BODY)throw invalid("SIZE");
                output.write(block,0,size);
            }
            return output.toByteArray();
        }
    }

    // Fixed stage names only: no upstream body, GraphQL message, credential or search/account data.
    private static ConnectorProblem invalid(String stage){return new ConnectorProblem(422,"INVALID_RESPONSE_"+stage,200,null);}

    private static final class BoundedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> delegate=HttpResponse.BodySubscribers.ofByteArray();
        private final int maxBytes;
        private Flow.Subscription subscription;
        private long bytes;
        private boolean terminated;
        BoundedBody(int maxBytes){this.maxBytes=maxBytes;}
        public CompletionStage<byte[]> getBody(){return delegate.getBody();}
        public void onSubscribe(Flow.Subscription value){subscription=value;delegate.onSubscribe(value);}
        public void onNext(List<ByteBuffer> buffers){
            if(terminated)return;
            for(ByteBuffer buffer:buffers)bytes+=buffer.remaining();
            if(bytes>maxBytes){terminated=true;subscription.cancel();delegate.onError(new IOException("Response limit"));}
            else delegate.onNext(buffers);
        }
        public void onError(Throwable error){if(!terminated){terminated=true;delegate.onError(error);}}
        public void onComplete(){if(!terminated){terminated=true;delegate.onComplete();}}
    }
}
