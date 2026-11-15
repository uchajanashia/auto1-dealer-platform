package ge.auto1.coreapi;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service @Profile({"database","infrastructure"})
class EnquiryService {
    record Input(String requestId,String name,String phone,String message,String listingId,Boolean consent,String email,String subject){
        Input(String requestId,String name,String phone,String message,String listingId,Boolean consent){this(requestId,name,phone,message,listingId,consent,null,null);}
    }
    record Receipt(String id,String state){}
    record Enquiry(String id,String name,String phone,String message,String listingId,String listingTitle,String status,String note,long revision,Instant createdAt,Instant updatedAt,String email,String subject){}
    record Page(List<Enquiry> items,long total,int page,int size){}
    record Update(String status,String note,Long revision){}
    private final JdbcTemplate db;
    EnquiryService(JdbcTemplate db){this.db=db;}
    private static final Set<String> STATES=Set.of("NEW","CONTACTED","CLOSED");
    @Transactional Receipt submit(Input input){
        if(input==null||!Boolean.TRUE.equals(input.consent()))throw invalid();
        String key=uuid(input.requestId()),name=text(input.name(),100),message=text(input.message(),2000),listing=input.listingId()==null?null:uuid(input.listingId());
        if(name.isBlank()||input.phone()==null||input.phone().length()>40||!input.phone().matches("[+0-9() .-]+"))throw invalid();
        String phone=input.phone().replaceAll("[() .-]","");if(!phone.matches("\\+?[0-9]{7,15}"))throw invalid();
        String email=ContactEmail.normalize(input.email(),false),subject=text(input.subject(),200);
        var parts=new ArrayList<>(List.of(name,phone,message,Objects.toString(listing,"")));
        // Preserve pre-migration retry fingerprints when the new fields are absent.
        if(!email.isEmpty()||!subject.isEmpty()){parts.add(email);parts.add(subject);}
        String fingerprint=hash(parts.stream().map(value->value.length()+":"+value).collect(java.util.stream.Collectors.joining()));
        var existing=db.queryForList("SELECT id,request_fingerprint FROM customer_enquiry WHERE request_key=?",key);
        if(!existing.isEmpty())return receipt(existing.getFirst(),fingerprint);
        String title=null;
        if(listing!=null){var titles=db.queryForList("SELECT title FROM public_listing WHERE id=? AND publication_state='PUBLISHED'",String.class,listing);if(titles.isEmpty())throw new ApiProblem(404,"LISTING_UNAVAILABLE","Vehicle is no longer available.");title=titles.getFirst();}
        db.update("INSERT INTO customer_enquiry(id,request_key,request_fingerprint,customer_name,phone,message,listing_id,listing_title,internal_note,email,subject) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE request_key=request_key",
            UUID.randomUUID().toString(),key,fingerprint,name,phone,message,listing,title,"",email,subject);
        return receipt(db.queryForMap("SELECT id,request_fingerprint FROM customer_enquiry WHERE request_key=? FOR UPDATE",key),fingerprint);
    }
    private Receipt receipt(Map<String,Object> existing,String fingerprint){
        if(!fingerprint.equals(existing.get("request_fingerprint")))throw new ApiProblem(409,"REQUEST_CONFLICT","This submission key was already used.");
        return new Receipt((String)existing.get("id"),"RECEIVED");
    }
    Page list(int page,int size,String status){
        if(page<0||page>100000||size<1||size>100||(!status.isEmpty()&&!STATES.contains(status)))throw invalid();
        String where=status.isEmpty()?"":" WHERE status=?";List<Object> args=new ArrayList<>();if(!status.isEmpty())args.add(status);
        long total=db.queryForObject("SELECT COUNT(*) FROM customer_enquiry"+where,Long.class,args.toArray());args.add(size);args.add((long)page*size);
        return new Page(db.query("SELECT * FROM customer_enquiry"+where+" ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",EnquiryService::map,args.toArray()),total,page,size);
    }
    Enquiry get(String id){return db.query("SELECT * FROM customer_enquiry WHERE id=?",EnquiryService::map,uuid(id)).stream().findFirst().orElseThrow(()->new ApiProblem(404,"NOT_FOUND","Enquiry not found."));}
    @Transactional Enquiry update(String id,Update input,String actor){
        if(input==null||input.status()==null||!STATES.contains(input.status())||input.revision()==null||input.revision()<1)throw invalid();
        String note=text(input.note(),4000);get(id);
        if(db.update("UPDATE customer_enquiry SET status=?,internal_note=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND revision=?",input.status(),note,id,input.revision())!=1)
            throw new ApiProblem(409,"REVISION_CONFLICT","Enquiry changed. Reload before saving.");
        db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,"ENQUIRY_UPDATE",id,input.revision()+1);
        return get(id);
    }
    private static Enquiry map(java.sql.ResultSet r,int n)throws java.sql.SQLException{return new Enquiry(r.getString("id"),r.getString("customer_name"),r.getString("phone"),r.getString("message"),r.getString("listing_id"),r.getString("listing_title"),r.getString("status"),r.getString("internal_note"),r.getLong("revision"),r.getTimestamp("created_at").toInstant(),r.getTimestamp("updated_at").toInstant(),r.getString("email"),r.getString("subject"));}
    private static String text(String value,int max){String result=value==null?"":value.strip();if(result.length()>max||result.chars().anyMatch(c->Character.isISOControl(c)&&c!='\n'&&c!='\r'&&c!='\t'))throw invalid();return result;}
    private static String uuid(String value){if(value==null||!value.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"))throw invalid();return value.toLowerCase(Locale.ROOT);}
    private static String hash(String value){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));}catch(Exception ex){throw new IllegalStateException(ex);}}
    private static ApiProblem invalid(){return new ApiProblem(400,"VALIDATION_ERROR","Check the enquiry fields.");}
}
