package ge.auto1.coreapi;

import org.springframework.context.annotation.Profile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile({"database","infrastructure"})
class TransportTariffService {
    record Tariff(String id,String route,String component,String amount,String currency,String sourceNote,boolean active,long revision,String updatedBy,Instant updatedAt) {}
    record Input(String route,String component,String amount,String currency,String sourceNote,Boolean active,Long revision) {}
    private static final Set<String> COMPONENTS=Set.of("INLAND","OCEAN");
    private static final Set<String> CURRENCIES=Set.of("USD","EUR","GEL");
    private final JdbcTemplate db;
    TransportTariffService(JdbcTemplate db){this.db=db;}

    List<Tariff> list(){
        return db.query("SELECT id,route,component,amount,currency,source_note,active,revision,updated_by,updated_at FROM transport_tariff ORDER BY active DESC,route_key,component",
            (r,n)->new Tariff(r.getString("id"),r.getString("route"),r.getString("component"),r.getBigDecimal("amount").setScale(2).toPlainString(),r.getString("currency"),r.getString("source_note"),r.getBoolean("active"),r.getLong("revision"),r.getString("updated_by"),r.getTimestamp("updated_at").toInstant()));
    }

    @Transactional Tariff create(Input input,String actor){
        Values value=validate(input);
        if(input.revision()!=null)throw invalid();
        String id=UUID.randomUUID().toString();
        try{
            db.update("INSERT INTO transport_tariff(id,route,route_key,component,amount,currency,source_note,active,updated_by) VALUES(?,?,?,?,?,?,?,?,?)",
                id,value.route(),value.routeKey(),value.component(),value.amount(),value.currency(),value.sourceNote(),value.active(),actor);
        }catch(DuplicateKeyException e){throw duplicate();}
        audit(actor,"CREATE",id,1);return read(id);
    }

    @Transactional Tariff update(String id,Input input,String actor){
        Values value=validate(input);
        if(input.revision()==null||input.revision()<1)throw invalid();
        try{
            int updated=db.update("UPDATE transport_tariff SET route=?,route_key=?,component=?,amount=?,currency=?,source_note=?,active=?,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND revision=?",
                value.route(),value.routeKey(),value.component(),value.amount(),value.currency(),value.sourceNote(),value.active(),actor,id,input.revision());
            if(updated!=1){if(!exists(id))throw new ApiProblem(404,"NOT_FOUND","Transport tariff not found.");throw new ApiProblem(409,"REVISION_CONFLICT","Transport tariff changed. Reload before saving.");}
        }catch(DuplicateKeyException e){throw duplicate();}
        audit(actor,"UPDATE",id,input.revision()+1);return read(id);
    }

    private Tariff read(String id){return db.query("SELECT id,route,component,amount,currency,source_note,active,revision,updated_by,updated_at FROM transport_tariff WHERE id=?",
        (r,n)->new Tariff(r.getString("id"),r.getString("route"),r.getString("component"),r.getBigDecimal("amount").setScale(2).toPlainString(),r.getString("currency"),r.getString("source_note"),r.getBoolean("active"),r.getLong("revision"),r.getString("updated_by"),r.getTimestamp("updated_at").toInstant()),id).stream().findFirst().orElseThrow(()->new ApiProblem(404,"NOT_FOUND","Transport tariff not found."));}
    private boolean exists(String id){return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM transport_tariff WHERE id=?)",Boolean.class,id));}
    private void audit(String actor,String action,String id,long revision){db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,"TRANSPORT_TARIFF_"+action,id,revision);}

    private static Values validate(Input input){
        if(input==null||input.active()==null)throw invalid();
        String route=clean(input.route(),160);String component=input.component()==null?"":input.component().strip().toUpperCase(Locale.ROOT);
        String currency=input.currency()==null?"":input.currency().strip().toUpperCase(Locale.ROOT);String note=cleanOptional(input.sourceNote(),500);
        if(route.isEmpty()||!COMPONENTS.contains(component)||!CURRENCIES.contains(currency))throw invalid();
        if(input.amount()==null||!input.amount().matches("(0|[1-9][0-9]{0,11})(\\.[0-9]{1,2})?"))throw invalid();
        BigDecimal amount;try{amount=new BigDecimal(input.amount()).setScale(2,RoundingMode.UNNECESSARY);}catch(NumberFormatException|ArithmeticException e){throw invalid();}
        String routeKey=Normalizer.normalize(route,Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        return new Values(route,routeKey,component,amount,currency,note,input.active());
    }
    private record Values(String route,String routeKey,String component,BigDecimal amount,String currency,String sourceNote,boolean active){}
    private static String clean(String value,int max){String result=cleanOptional(value,max);if(result.isEmpty())throw invalid();return result;}
    private static String cleanOptional(String value,int max){String result=value==null?"":value.strip();if(result.length()>max||result.indexOf('\0')>=0)throw invalid();return result;}
    private static ApiProblem invalid(){return new ApiProblem(400,"INVALID_TRANSPORT_TARIFF","Enter a route, an inland/ocean component, a non-negative amount, and a supported currency.");}
    private static ApiProblem duplicate(){return new ApiProblem(409,"TARIFF_ALREADY_EXISTS","A tariff for this route and transport type already exists.");}
}
