package ge.auto1.coreapi;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.time.Instant;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service @Profile({"database","infrastructure"})
class SiteContentService {
    record Field(String key,String label,String group,String kind,int maxLength,String value,List<String> pages,String hint){}
    record Content(Map<String,String> values,long revision,Instant updatedAt){}
    record Editor(Content content,List<Field> fields){}
    record Update(Map<String,String> values,Long revision){}
    record HistoryItem(long revision,String actor,Instant updatedAt){}
    record HistoryPage(List<HistoryItem> items,Long nextBeforeRevision){}
    record Snapshot(long revision,String actor,Instant updatedAt,Map<String,String> values){}
    private final JdbcTemplate db;private final ObjectMapper json;private final List<Field> fields;private final Map<String,Field> allowed;
    record PreviewTicket(String token,Instant expiresAt){}
    private record Preview(Content content,Instant expiresAt){}
    private final Map<String,Preview> previews=new java.util.concurrent.ConcurrentHashMap<>();
    SiteContentService(JdbcTemplate db,ObjectMapper json){this.db=db;this.json=json;
        try(var stream=new ClassPathResource("site-content-defaults.json").getInputStream()){fields=List.copyOf(json.readValue(stream,new TypeReference<List<Field>>(){}));}
        catch(Exception e){throw new IllegalStateException("Cannot load public company defaults",e);}
        var byKey=new LinkedHashMap<String,Field>();for(var field:fields)byKey.put(field.key(),field);allowed=Collections.unmodifiableMap(byKey);
    }
    Content read(){return db.query("SELECT values_json,revision,updated_at FROM site_content WHERE id=1",(r,n)->{
        Map<String,String> values=new LinkedHashMap<>();for(var field:fields)values.put(field.key(),field.value());
        try{Map<String,String> saved=json.readValue(r.getString(1),new TypeReference<Map<String,String>>(){});for(var entry:saved.entrySet())if(allowed.containsKey(entry.getKey()))values.put(entry.getKey(),entry.getValue());inheritLegacy(values,saved);}
        catch(Exception e){throw new IllegalStateException("Invalid stored company content",e);}
        return new Content(Collections.unmodifiableMap(values),r.getLong(2),r.getTimestamp(3).toInstant());
    }).getFirst();}
    Editor editor(){return new Editor(read(),fields);}
    private Map<String,String> normalized(Update input){
        if(input==null||input.revision()==null||input.revision()<1||input.values()==null||!input.values().keySet().equals(allowed.keySet()))throw invalid();
        var result=new LinkedHashMap<String,String>();for(var field:fields)result.put(field.key(),validate(field,input.values().get(field.key())));return Collections.unmodifiableMap(result);
    }
    synchronized PreviewTicket preview(Update input){
        var values=normalized(input);if(read().revision()!=input.revision())throw new ApiProblem(409,"REVISION_CONFLICT","Published content changed. Review the current version first.");
        Instant now=Instant.now();previews.entrySet().removeIf(e->!e.getValue().expiresAt().isAfter(now));
        if(previews.size()>=100)throw new ApiProblem(429,"RATE_LIMITED","Close old previews and try again shortly.");
        String token=UUID.randomUUID().toString().replace("-","")+UUID.randomUUID().toString().replace("-","");Instant expiry=now.plusSeconds(300);
        previews.put(token,new Preview(new Content(values,input.revision(),now),expiry));return new PreviewTicket(token,expiry);
    }
    Content previewContent(String token){Preview p=token==null?null:previews.get(token);if(p==null||!p.expiresAt().isAfter(Instant.now())){if(token!=null)previews.remove(token);throw new ApiProblem(404,"PREVIEW_EXPIRED","Preview expired. Open a new preview in the admin.");}return p.content();}
    boolean previewUses(String token,String url){if(token==null||token.isBlank())return false;try{return previewContent(token).values().containsValue(url);}catch(ApiProblem ex){return false;}}
    @Transactional Content update(Update input,String actor){
        var normalized=normalized(input);
        String payload;try{payload=json.writeValueAsString(normalized);}catch(Exception e){throw invalid();}
        if(db.update("UPDATE site_content SET values_json=?,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=1 AND revision=?",payload,actor,input.revision())!=1)throw new ApiProblem(409,"REVISION_CONFLICT","Content changed. Reload before publishing.");
        db.update("DELETE FROM site_content_media");
        for(var field:fields){String value=normalized.get(field.key());String id=localMediaId(value,field.kind());if(id!=null)db.update("INSERT INTO site_content_media(media_id,kind) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM site_content_media WHERE media_id=?)",id,field.kind(),id);}
        db.update("INSERT INTO site_content_history(revision,values_json,actor,updated_at) SELECT revision,values_json,updated_by,updated_at FROM site_content WHERE id=1");
        db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,"SITE_CONTENT_PUBLISH","00000000-0000-0000-0000-000000000001",input.revision()+1);
        return read();
    }
    HistoryPage history(Long beforeRevision,int limit){
        if(limit<1||limit>50||beforeRevision!=null&&beforeRevision<2)throw invalid();
        List<HistoryItem> items=beforeRevision==null
            ?db.query("SELECT revision,actor,updated_at FROM site_content_history ORDER BY revision DESC LIMIT ?",(r,n)->new HistoryItem(r.getLong(1),r.getString(2),r.getTimestamp(3).toInstant()),limit)
            :db.query("SELECT revision,actor,updated_at FROM site_content_history WHERE revision<? ORDER BY revision DESC LIMIT ?",(r,n)->new HistoryItem(r.getLong(1),r.getString(2),r.getTimestamp(3).toInstant()),beforeRevision,limit);
        Long next=items.size()==limit&&items.getLast().revision()>1?items.getLast().revision():null;
        return new HistoryPage(List.copyOf(items),next);
    }
    Snapshot snapshot(long revision){
        if(revision<1)throw invalid();
        List<Snapshot> rows=db.query("SELECT revision,values_json,actor,updated_at FROM site_content_history WHERE revision=?",(r,n)->{
            Map<String,String> values=new LinkedHashMap<>();for(var field:fields)values.put(field.key(),field.value());
            try{Map<String,String> saved=json.readValue(r.getString(2),new TypeReference<Map<String,String>>(){});for(var entry:saved.entrySet())if(allowed.containsKey(entry.getKey()))values.put(entry.getKey(),entry.getValue());inheritLegacy(values,saved);}
            catch(Exception e){throw new IllegalStateException("Invalid stored company content history",e);}
            return new Snapshot(r.getLong(1),r.getString(3),r.getTimestamp(4).toInstant(),Collections.unmodifiableMap(values));
        },revision);
        if(rows.isEmpty())throw new ApiProblem(404,"NOT_FOUND","Content revision not found.");
        return rows.getFirst();
    }
    private void inheritLegacy(Map<String,String> values,Map<String,String> saved){
        for(var pair:List.of(new String[]{"about.title","positioning"},new String[]{"about.intro","detailed_text_hand_i2"},new String[]{"services.intro","detailed_text_hand_i2"}))
            if(!saved.containsKey(pair[0])&&saved.containsKey(pair[1]))values.put(pair[0],saved.get(pair[1]));
    }
    private String validate(Field field,String raw){
        if(raw==null)throw invalid();String value=raw.strip();
        if(value.length()>field.maxLength()||value.indexOf('<')>=0||value.indexOf('>')>=0||value.chars().anyMatch(c->Character.isISOControl(c)&&c!='\n'&&c!='\r'&&c!='\t'))throw invalid();
        if(Set.of("image","video").contains(field.kind())){if(value.isEmpty())return "";return validateMedia(field.kind(),value);}
        if(value.isEmpty())throw invalid();
        switch(field.kind()){
            case "boolean" -> {if(!Set.of("true","false").contains(value))throw invalid();}
            case "phone" -> {if(!value.matches("\\+?[0-9 ()-]{7,40}")||value.replaceAll("\\D","").length()<7||value.replaceAll("\\D","").length()>15)throw invalid();}
            case "email" -> value=ContactEmail.normalize(value,true);
            case "latitude","longitude" -> {if(!value.matches("-?\\d{1,3}(\\.\\d{1,16})?"))throw invalid();try{double number=Double.parseDouble(value);double limit=field.kind().equals("latitude")?90:180;if(!Double.isFinite(number)||Math.abs(number)>limit)throw invalid();}catch(NumberFormatException e){throw invalid();}}
            case "facebook","whatsapp" -> {try{URI url=URI.create(value);if(!"https".equals(url.getScheme())||url.getUserInfo()!=null||url.getPort()!=-1||url.getFragment()!=null)throw invalid();String host=Objects.toString(url.getHost(),"").toLowerCase(Locale.ROOT);if(field.kind().equals("facebook")&&!Set.of("facebook.com","www.facebook.com").contains(host))throw invalid();if(field.kind().equals("whatsapp")&&(!host.equals("wa.me")||!url.getPath().matches("/[0-9]{7,15}")||url.getQuery()!=null))throw invalid();}catch(IllegalArgumentException e){throw invalid();}}
            default -> {}
        }
        return value;
    }
    private String validateMedia(String kind,String value){
        String id=localMediaId(value,kind);
        if(id!=null){String table=kind.equals("image")?"media_asset":"site_video";if(db.queryForObject("SELECT COUNT(*) FROM "+table+" WHERE id=?",Long.class,id)!=1)throw invalid();return value;}
        if(value.startsWith("/assets/")&&value.matches("/assets/[A-Za-z0-9_./-]+")&&!value.contains(".."))return value;
        try{URI uri=URI.create(value);if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null||uri.getFragment()!=null||uri.getPort()!=-1)throw invalid();if(kind.equals("video")&&!uri.getPath().toLowerCase(Locale.ROOT).matches(".*\\.(mp4|webm)"))throw invalid();return value;}catch(IllegalArgumentException ex){throw invalid();}
    }
    private static String localMediaId(String value,String kind){String prefix=kind.equals("image")?"/api/v1/media/":kind.equals("video")?"/api/v1/site-videos/":null;if(prefix==null||!value.startsWith(prefix))return null;String id=value.substring(prefix.length());return id.matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")?id:null;}
    private static ApiProblem invalid(){return new ApiProblem(400,"VALIDATION_ERROR","Check the company content fields.");}
}
