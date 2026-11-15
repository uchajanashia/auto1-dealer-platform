package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import java.nio.ByteBuffer;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Selects an explicit transport; legacy remains the compatibility default. */
@Component @Profile({"database","infrastructure"})
class ManheimClient {
    record Page(List<JsonNode> items,long totalCount){}
    record Vehicle(String externalListingId,String title,String make,String model,Integer year,String price,String currency,
                   Long mileageKm,String fuelType,String transmission,String location,String description,String imageUrl,String sourceState,
                   Map<String,Object> specifications,String priceType,List<String> imageUrls){}
    private final Environment env;
    private final ObjectMapper mapper;
    private final ManheimBffClient bff;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    ManheimClient(Environment env,ObjectMapper mapper){this.env=env;this.mapper=mapper;this.bff=new ManheimBffClient(env,mapper);}
    private boolean usesBff(){
        String mode=env.getProperty("MANHEIM_API_MODE","legacy");
        if(mode.isBlank()||"legacy".equals(mode))return false;
        if("onesearch".equals(mode))return true;
        throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");
    }
    boolean configured(){try{if(usesBff())return bff.configured();endpoint();return true;}catch(ConnectorProblem e){return false;}}
    private URI endpoint(){
        String id=env.getProperty("MANHEIM_SEARCH_ID","");
        if(!id.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"))
            throw new ConnectorProblem(422,"ENDPOINT_UNCONFIGURED");
        String base=env.getProperty("MANHEIM_API_BASE_URL","https://api.manheim.com");
        try{
            URI uri=URI.create(base);
            boolean live="https".equals(uri.getScheme()) && "api.manheim.com".equals(uri.getHost()) && (uri.getPort()==-1||uri.getPort()==443);
            boolean fixtureMode=Arrays.asList(env.getActiveProfiles()).contains("fixture");
            boolean local="http".equals(uri.getScheme()) && "127.0.0.1".equals(uri.getHost()) && uri.getPort()>0 && uri.getPort()<=65535;
            // Demo mode cannot send any credential to the live provider, even with an inherited origin.
            if((fixtureMode?!local:!live)||uri.getRawUserInfo()!=null||uri.getRawQuery()!=null||uri.getRawFragment()!=null||!(uri.getPath().isEmpty()||uri.getPath().equals("/")))
                throw new IllegalArgumentException();
            return URI.create(base.replaceAll("/$","")+"/searches/execute/id/"+id);
        }catch(IllegalArgumentException ex){throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");}
    }
    Page fetch(String token,long start,int limit){
        if(usesBff())return bff.fetch(token,start,limit);
        URI endpoint=endpoint();
        try{
            String body=mapper.writeValueAsString(Map.of("id",env.getProperty("MANHEIM_SEARCH_ID"),"start",start,"limit",limit,
                "includeAllFields",true,"includeImages",true,"beforeAuctionEndTime",true));
            HttpRequest request=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(15))
                .header("Authorization","Bearer "+token).header("Accept","application/vnd.manheim.v10+json")
                .header("Content-Type","application/vnd.manheim.v10+json").POST(HttpRequest.BodyPublishers.ofString(body)).build();
            CompletableFuture<HttpResponse<byte[]>> pending=http.sendAsync(request,info->new BoundedBody());
            HttpResponse<byte[]> response;
            try{response=pending.get(20,TimeUnit.SECONDS);}
            catch(TimeoutException timeout){pending.cancel(true);throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");}
            catch(InterruptedException interrupted){pending.cancel(true);throw interrupted;}
                if(response.statusCode()!=200){
                    String code=switch(response.statusCode()){case 401->"AUTH_REQUIRED";case 403->"PERMISSION_DENIED";case 429->"RATE_LIMITED";default->"UPSTREAM_UNAVAILABLE";};
                    throw new ConnectorProblem(422,code,response.statusCode(),authError(response.headers().allValues("WWW-Authenticate")));
                }
                byte[] bytes=response.body();
                JsonNode json=mapper.readTree(bytes);
                if(json==null||!json.path("items").isArray()||!json.path("totalCount").isIntegralNumber()||!json.path("totalCount").canConvertToLong()||json.path("totalCount").asLong()<0)
                    throw new ConnectorProblem(422,"INVALID_RESPONSE");
                List<JsonNode> items=new ArrayList<>();
                json.path("items").forEach(items::add);
                if(items.size()>limit)throw new ConnectorProblem(422,"INVALID_RESPONSE");
                return new Page(items,json.path("totalCount").asLong());
        }catch(ConnectorProblem ex){throw ex;}
        catch(InterruptedException ex){Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");}
        catch(Exception ex){throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");}
    }
    /** Only one unambiguous Bearer challenge is accepted; descriptions and raw headers never escape. */
    static String authError(List<String> headers){
        if(headers.size()!=1)return null;
        String header=headers.get(0);
        if(header.length()>4096||header.chars().anyMatch(c->c<32||c>126)||!header.regionMatches(true,0,"Bearer ",0,7))return null;
        String parameters=header.substring(7);List<String> parts=new ArrayList<>();
        boolean quoted=false,escaped=false;int start=0;
        for(int i=0;i<parameters.length();i++){
            char c=parameters.charAt(i);
            if(escaped){escaped=false;continue;}
            if(quoted&&c=='\\'){escaped=true;continue;}
            if(c=='"')quoted=!quoted;
            else if(c==','&&!quoted){parts.add(parameters.substring(start,i));start=i+1;}
        }
        if(quoted||escaped)return null;
        parts.add(parameters.substring(start));String result=null;boolean found=false;
        for(String part:parts){
            int separator=part.indexOf('=');if(separator<1)return null;
            String name=part.substring(0,separator).trim(),value=part.substring(separator+1).trim();
            if(!name.matches("[A-Za-z][A-Za-z0-9_-]*")||!validParameterValue(value))return null;
            if(name.equalsIgnoreCase("error")){
                if(found)return null;found=true;
                if(value.startsWith("\""))value=value.substring(1,value.length()-1);
                result=ConnectorProblem.safeAuthError(value);
            }
        }
        return result;
    }
    private static boolean validParameterValue(String value){
        if(!value.startsWith("\""))return value.matches("[A-Za-z0-9._~-]+");
        if(value.length()<2||!value.endsWith("\""))return false;
        for(int i=1;i<value.length()-1;i++){
            char c=value.charAt(i);
            if(c=='\\'){if(++i>=value.length()-1)return false;}
            else if(c=='"')return false;
        }
        return true;
    }
    /** Cancels responses before buffering more than 8MiB; request deadline covers body delivery. */
    static final class BoundedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> delegate=HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;private long bytes;
        public CompletionStage<byte[]> getBody(){return delegate.getBody();}
        public void onSubscribe(Flow.Subscription s){subscription=s;delegate.onSubscribe(s);}
        public void onNext(List<ByteBuffer> buffers){
            for(ByteBuffer buffer:buffers)bytes+=buffer.remaining();
            if(bytes>8L*1024*1024){subscription.cancel();delegate.onError(new IllegalStateException("Upstream response exceeds limit"));}
            else delegate.onNext(buffers);
        }
        public void onError(Throwable error){delegate.onError(error);}
        public void onComplete(){delegate.onComplete();}
    }
    Vehicle normalize(JsonNode item){
        String id=item.path("id").asText("");
        if(id.isBlank()||id.length()>100)throw new ConnectorProblem(422,"INVALID_RECORD");
        String make=text(item,"make",80);
        String model=text(item,"model",80);
        if(model.isEmpty()&&item.path("models").isArray()&&!item.path("models").isEmpty())model=cut(item.path("models").get(0).asText(""),80);
        Integer year=null;
        try{int y=Integer.parseInt(item.path("year").asText(""));if(y>=1900&&y<=2100)year=y;}catch(NumberFormatException ignored){}
        String title=cut((year==null?"":year+" ")+make+" "+model,200).trim();
        if(title.isEmpty())title=id;
        String price=null,currency=null;
        String configuredCurrency=env.getProperty("MANHEIM_CURRENCY","USD");
        if(!configuredCurrency.matches("[A-Z]{3}"))throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");
        try{
            if(!item.path("buyNowPrice").isNull()&&!item.path("buyNowPrice").isMissingNode()){
                BigDecimal amount=new BigDecimal(item.path("buyNowPrice").asText());
                if(amount.signum()>=0 && amount.compareTo(new BigDecimal("999999999999.99"))<=0){
                    price=amount.setScale(2,RoundingMode.HALF_UP).toPlainString();currency=configuredCurrency;
                }
            }
        }catch(NumberFormatException ignored){}
        Long mileage=null;
        try{
            BigDecimal odo=new BigDecimal(item.path("odometer").asText());
            String units=item.path("odometerUnits").asText("").toLowerCase(Locale.ROOT);
            BigDecimal km=Set.of("miles","mi").contains(units)?odo.multiply(new BigDecimal("1.609344")):
                Set.of("km","kilometers","kilometres").contains(units)?odo:null;
            if(km!=null&&km.signum()>=0&&km.compareTo(BigDecimal.valueOf(Integer.MAX_VALUE))<=0)mileage=km.setScale(0,RoundingMode.HALF_UP).longValue();
        }catch(NumberFormatException ignored){}
        LinkedHashSet<String> gallery=new LinkedHashSet<>();
        String cover=imageUrl(item.path("mainImage").path("largeUrl").asText(""));
        if(cover!=null)gallery.add(cover);
        for(JsonNode candidate:item.path("images")){
            String url=imageUrl(candidate.path("largeUrl").asText(""));
            if(url!=null&&gallery.size()<20)gallery.add(url);
        }
        List<String> images=List.copyOf(gallery);
        String image=images.isEmpty()?null:images.getFirst();
        String location=cut((item.path("locationCity").asText("")+" "+item.path("locationState").asText("")).trim(),120);
        Map<String,Object> specifications=new LinkedHashMap<>();
        String vin=item.path("vin").isTextual()?item.path("vin").asText().strip().toUpperCase(Locale.ROOT):"";
        if(vin.matches("[A-HJ-NPR-Z0-9]{11,17}"))specifications.put("vin",vin);
        for(String[] field:List.of(new String[]{"engineType","engine","160"},new String[]{"engineDisplacement","engineDisplacement","60"},
                new String[]{"exteriorColor","exteriorColor","80"},new String[]{"interiorColor","interiorColor","80"},new String[]{"conditionGrade","conditionGrade","40"},new String[]{"driveTrain","driveType","40"})){
            JsonNode value=item.path(field[0]);
            if(value.isTextual()||value.isNumber()){
                String supplied=value.asText().strip();
                if(!supplied.isEmpty()&&supplied.length()<=Integer.parseInt(field[2]))specifications.put(field[1],supplied);
            }
        }
        JsonNode doors=item.path("doorCount");
        if(doors.isIntegralNumber()&&doors.canConvertToInt()&&doors.intValue()>0&&doors.intValue()<=10)specifications.put("doors",doors.intValue());
        return new Vehicle(id,title,make,model,year,price,currency,mileage,text(item,"engineFuelType",40),
            text(item,"transmission",40),location,text(item,"comments",10000),image,"ACTIVE",Map.copyOf(specifications),price==null?"UNKNOWN":"BUY_NOW",item.path("images").isArray()&&!images.isEmpty()?images:null);
    }
    Vehicle withAlbum(Vehicle v,List<String> images){
        if(images==null||images.isEmpty())return v;
        return new Vehicle(v.externalListingId(),v.title(),v.make(),v.model(),v.year(),v.price(),v.currency(),v.mileageKm(),
            v.fuelType(),v.transmission(),v.location(),v.description(),images.getFirst(),v.sourceState(),v.specifications(),v.priceType(),images);
    }
    private static String imageUrl(String url){
        try{URI uri=URI.create(url);if(url.length()<=2048&&Set.of("http","https").contains(uri.getScheme())&&uri.getHost()!=null&&uri.getUserInfo()==null)return url;}catch(Exception ignored){}
        return null;
    }
    private static String text(JsonNode item,String name,int max){return cut(item.path(name).asText(""),max);}
    private static String cut(String text,int max){return text.length()>max?text.substring(0,max):text;}
}
