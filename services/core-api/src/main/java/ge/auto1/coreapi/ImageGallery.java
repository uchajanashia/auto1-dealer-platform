package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import java.net.URI;
import java.util.*;

final class ImageGallery {
    static final String PREFIX="/api/v1/media/";
    private static final ObjectMapper JSON=new ObjectMapper();
    static String mediaId(String url){return url!=null&&url.matches("/api/v1/media/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")?url.substring(PREFIX.length()):null;}
    static void validate(String url){
        if(mediaId(url)!=null)return;
        try{URI uri=URI.create(url);if(url.length()>2048||!Set.of("http","https").contains(Objects.toString(uri.getScheme(),""))||uri.getHost()==null||uri.getUserInfo()!=null)throw new IllegalArgumentException();}
        catch(Exception ex){throw new ApiProblem(400,"VALIDATION_ERROR","Use an uploaded image or an HTTP(S) image URL without credentials.");}
    }
    static List<String> normalize(List<String> input){
        if(input==null||input.size()>20)throw new ApiProblem(400,"VALIDATION_ERROR","At most 20 photos are allowed.");
        LinkedHashSet<String> images=new LinkedHashSet<>();for(String url:input){validate(url);images.add(url);}
        return List.copyOf(images);
    }
    static List<String> read(String value,String cover){
        try{
            List<String> images=new ArrayList<>();if(cover!=null)images.add(cover);
            if(value!=null){JsonNode node=JSON.readTree(value);if(node.isTextual())node=JSON.readTree(node.asText());for(JsonNode item:node)if(item.isTextual())images.add(item.asText());}
            return List.copyOf(new LinkedHashSet<>(images));
        }catch(Exception ex){throw new ApiProblem(503,"DATA_UNAVAILABLE","Gallery unavailable.");}
    }
    static String encode(List<String> images){try{return JSON.writeValueAsString(images);}catch(Exception ex){throw new IllegalStateException(ex);}}
    static List<String> resolve(List<String> supplied,String cover,List<String> previous){
        if(supplied!=null)return normalize(supplied);
        List<String> images=new ArrayList<>();if(cover!=null)images.add(cover);if(previous.size()>1)images.addAll(previous);
        return normalize(new ArrayList<>(new LinkedHashSet<>(images)));
    }
}
