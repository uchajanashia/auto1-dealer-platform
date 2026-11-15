package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.core.env.Environment;

/** Z Parser's report/Fyuse album followed by VIN lookup. Credentials go only to Listings. */
final class ManheimAlbumClient {
    private final Environment env;
    private final ObjectMapper json;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    ManheimAlbumClient(Environment env,ObjectMapper json){this.env=env;this.json=json;}
    List<String> fetch(String token,JsonNode item){
        if(item==null||!env.getProperty("MANHEIM_ALBUMS_ENABLED",Boolean.class,true))return null;
        if(Arrays.asList(env.getActiveProfiles()).contains("fixture")&&env.getProperty("MANHEIM_ALBUM_FIXTURE_URL")==null)return null;
        String disclosure=item.path("disclosureId").asText("");
        if(disclosure.matches("[A-Za-z0-9_-]{1,200}")){
            JsonNode report=get("https://cr-popout-api-prod.awsmandisclosure.manheim.com/report?disclosureId="+disclosure,null);
            String media=report.path("mediaAssets").asText("");
            if(media.matches("[A-Za-z0-9_-]{1,200}")){
                var images=fyuse(get("https://api.fyuse.com/1.6/group/web/"+media+"?fy=1",null));
                if(!images.isEmpty())return images;
            }
        }
        String vin=item.path("vin").asText("").strip().toUpperCase(Locale.ROOT);
        if(!vin.matches("[A-HJ-NPR-Z0-9]{11,17}"))return null;
        JsonNode listing=get("https://api.manheim.com/listings/vin/"+vin+"?includeNotes=true&includeTestData=false",token);
        LinkedHashSet<String> images=new LinkedHashSet<>();
        for(JsonNode image:listing.path("items").path(0).path("images"))add(images,image.path("largeUrl").asText(""));
        return images.isEmpty()?null:List.copyOf(images);
    }
    static List<String> fyuse(JsonNode album){
        LinkedHashSet<String> images=new LinkedHashSet<>();
        JsonNode data=album.path("data");String base=data.path("path").asText("");
        for(JsonNode image:data.path("list")){
            boolean damage=false;
            for(JsonNode category:image.path("category"))if("damages".equalsIgnoreCase(category.asText()))damage=true;
            String path=image.path("path").asText("");
            if(!damage&&!path.isBlank())add(images,base+path);
        }
        return List.copyOf(images);
    }
    private static void add(Set<String> images,String url){
        try{URI uri=URI.create(url);
            if(images.size()<20&&url.length()<=2048&&Set.of("http","https").contains(uri.getScheme())
                &&uri.getHost()!=null&&uri.getRawUserInfo()==null)images.add(url);
        }catch(Exception ignored){}
    }
    private JsonNode get(String url,String token){
        try{
            URI uri=URI.create(url);
            if(Arrays.asList(env.getActiveProfiles()).contains("fixture")){
                URI local=URI.create(env.getProperty("MANHEIM_ALBUM_FIXTURE_URL",""));
                if(!"http".equals(local.getScheme())||!"127.0.0.1".equals(local.getHost())||local.getPort()<1
                    ||local.getRawUserInfo()!=null||local.getRawQuery()!=null||local.getRawFragment()!=null)throw new IllegalArgumentException();
                uri=URI.create("http://"+local.getAuthority()+uri.getRawPath()+"?"+uri.getRawQuery());
            }
            var request=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10))
                .header("Accept",token==null?"application/json":"application/vnd.manheim.v10+json").GET();
            if(token!=null)request.header("Authorization","Bearer "+token).header("x-source-env","production");
            var pending=http.sendAsync(request.build(),info->new ManheimClient.BoundedBody());
            HttpResponse<byte[]> response;
            try{response=pending.get(12,TimeUnit.SECONDS);}
            catch(TimeoutException|InterruptedException ex){pending.cancel(true);throw ex;}
            if(response.statusCode()==429)throw new ConnectorProblem(422,"RATE_LIMITED",429,null);
            if(token!=null&&(response.statusCode()==401||response.statusCode()==403))
                throw new ConnectorProblem(422,response.statusCode()==401?"AUTH_REQUIRED":"PERMISSION_DENIED",response.statusCode(),null);
            if(response.statusCode()!=200)return json.createObjectNode();
            JsonNode parsed=json.readTree(response.body());return parsed==null?json.createObjectNode():parsed;
        }catch(ConnectorProblem ex){throw ex;}
        catch(InterruptedException ex){Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");}
        catch(Exception ex){return json.createObjectNode();}
    }
}
