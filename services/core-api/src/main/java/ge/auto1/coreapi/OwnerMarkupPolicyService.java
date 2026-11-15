package ge.auto1.coreapi;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service @Profile({"database","infrastructure"})
class OwnerMarkupPolicyService {
    private static final String POLICY_ID="00000000-0000-0000-0000-000000000016";
    private static final Set<String> CURRENCIES=Set.of("USD","EUR","GEL");
    record Policy(boolean enabled,String markupFixed,String markupPercent,String currency,long revision,Instant updatedAt){}
    record Update(Boolean enabled,String markupFixed,String markupPercent,String currency,Long revision){}
    private final JdbcTemplate db;
    OwnerMarkupPolicyService(JdbcTemplate db){this.db=db;}

    Policy read(){
        return db.query("SELECT enabled,markup_fixed,markup_percent,fixed_currency,revision,updated_at FROM owner_markup_policy WHERE id=1",(r,n)->
            new Policy(r.getBoolean(1),r.getBigDecimal(2).setScale(2).toPlainString(),r.getBigDecimal(3).setScale(2).toPlainString(),r.getString(4),r.getLong(5),r.getTimestamp(6).toInstant())).getFirst();
    }

    @Transactional Policy update(Update input,String actor){
        if(input==null||input.enabled()==null||input.revision()==null||input.revision()<1)throw invalid();
        BigDecimal fixed=amount(input.markupFixed()),percent=amount(input.markupPercent());
        if(percent.compareTo(new BigDecimal("100.00"))>0)throw invalid();
        String currency=input.currency()==null||input.currency().isBlank()?null:input.currency().strip().toUpperCase(Locale.ROOT);
        if(currency!=null&&!CURRENCIES.contains(currency))throw invalid();
        if(fixed.signum()>0&&currency==null)throw invalid();
        if(db.update("UPDATE owner_markup_policy SET enabled=?,markup_fixed=?,markup_percent=?,fixed_currency=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=1 AND revision=?",
            input.enabled(),fixed,percent,currency,input.revision())!=1)throw new ApiProblem(409,"REVISION_CONFLICT","Pricing policy changed. Reload before saving.");
        db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,"OWNER_MARKUP_POLICY_UPDATE",POLICY_ID,input.revision()+1);
        return read();
    }

    private static BigDecimal amount(String value){
        if(value==null||!value.matches("(0|[1-9][0-9]{0,11})(\\.[0-9]{1,2})?"))throw invalid();
        try{return new BigDecimal(value).setScale(2,RoundingMode.UNNECESSARY);}
        catch(NumberFormatException|ArithmeticException ex){throw invalid();}
    }
    private static ApiProblem invalid(){return new ApiProblem(400,"INVALID_MARKUP_POLICY","Enter non-negative markup amounts with up to two decimals, a percentage up to 100, and a currency for any fixed amount.");}
}
