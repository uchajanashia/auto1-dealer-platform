package ge.auto1.coreapi;

import java.sql.*;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.type.TypeReference;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Owner-selected standing publication instructions. Ingestion alone still never publishes. */
@Service @Profile({"database","infrastructure"})
class InventoryRuleService {
    private static final String SOURCE_RULE_FROM=" FROM source_projection s FORCE INDEX (source_inventory_rule_preview)";
    private static final String SOURCE_RULE_SAMPLE_FROM=" FROM source_projection s FORCE INDEX (source_inventory_visible_observed)";
    private static final String SOURCE_RULE_CURSOR_FROM=" FROM source_projection s FORCE INDEX (source_inventory_rule_cursor)";
    record Input(String name,Boolean enabled,String make,String model,Integer yearMin,Integer yearMax,String action,Long revision,List<VehicleFilters.Group> filterGroups,AutomationConditions conditions) {
        Input(String name,Boolean enabled,String make,String model,Integer yearMin,Integer yearMax,String action,Long revision){this(name,enabled,make,model,yearMin,yearMax,action,revision,null,null);}
        Input(String name,Boolean enabled,String make,String model,Integer yearMin,Integer yearMax,String action,Long revision,List<VehicleFilters.Group> filterGroups){this(name,enabled,make,model,yearMin,yearMax,action,revision,filterGroups,null);}
    }
    record Rule(String id,String name,boolean enabled,String make,String model,Integer yearMin,Integer yearMax,String action,long revision,String lastEvaluatedAt,long publishedCount,List<VehicleFilters.Group> filterGroups,AutomationConditions conditions,long affectedCount,long lastAffected,String lastError) {}
    record Page(List<Rule> items) {}
    record Preview(long matched,long totalEligible,List<SourceInventoryService.Item> sample,long blocked,long indexing) {}
    record Reason(String id,String name,String action) {}
    record Explanation(List<Reason> matchingRules,boolean manuallyExcluded,boolean hiddenOrDeleted,String lastAction,String lastRule) {}
    private final JdbcTemplate db;
    private final SourceInventoryService inventory;
    private final TransactionTemplate tx;
    private final ObjectMapper json;
    private final ListingService listings;
    private final boolean mysql;
    InventoryRuleService(JdbcTemplate db,SourceInventoryService inventory,PlatformTransactionManager manager,ObjectMapper json,ListingService listings){this.db=db;this.inventory=inventory;this.json=json;this.listings=listings;tx=new TransactionTemplate(manager);tx.setTimeout(30);
        try(var connection=db.getDataSource().getConnection()){mysql=connection.getMetaData().getDatabaseProductName().equals("MySQL");}catch(SQLException ex){throw new IllegalStateException(ex);}
    }
    private String from(String indexed){return mysql?indexed:" FROM source_projection s";}
    private void guard(){db.queryForObject("SELECT id FROM bootstrap_guard WHERE id=1 FOR UPDATE",Integer.class);}
    Page list(){return new Page(db.query("SELECT * FROM inventory_rule WHERE deleted=FALSE ORDER BY updated_at DESC,id",this::map));}
    Explanation explain(String sourceId){
        var item=inventory.get(sourceId);List<Reason> reasons=new ArrayList<>();
        for(Rule rule:list().items())if(rule.enabled()){
            var in=new Input(rule.name(),true,null,null,null,null,rule.action(),null,rule.filterGroups(),rule.conditions());
            List<Object> args=new ArrayList<>();String where=where(in,args)+" AND s.id=?";args.add(sourceId);
            if(db.queryForObject("SELECT COUNT(*) FROM source_projection s"+where,Long.class,args.toArray())>0)reasons.add(new Reason(rule.id(),rule.name(),rule.action()));
        }
        var recent=db.queryForList("SELECT actor,action FROM audit_log WHERE entity_id IN (?,?) AND action IN ('SOURCE_PUBLISH','PUBLISH','HIDE','DELETE','RESTORE','SOURCE_EXCLUDE','SOURCE_RESTORE') ORDER BY created_at DESC LIMIT 1",sourceId,item.publicListingId()==null?sourceId:item.publicListingId());
        String action=null,name=null;
        if(!recent.isEmpty()){
            action=(String)recent.getFirst().get("action");String actor=(String)recent.getFirst().get("actor");
            if(actor.startsWith("rule:")){var names=db.queryForList("SELECT name FROM inventory_rule WHERE id=?",String.class,actor.substring(5));name=names.isEmpty()?null:names.getFirst();}
        }
        return new Explanation(reasons,item.excluded(),Set.of("HIDDEN","DELETED").contains(item.publicationStatus()==null?"":item.publicationStatus()),action,name);
    }
    Rule create(Input in,String actor){
        validate(in);if(in.revision()!=null)throw invalid();
        return tx.execute(status->{
            // Existing guard serializes capacity checks across concurrent requests.
            guard();
            if(db.queryForObject("SELECT COUNT(*) FROM inventory_rule WHERE deleted=FALSE",Long.class)>=50)throw new ApiProblem(409,"RULE_LIMIT","At most 50 active rule definitions are supported.");
            String id=UUID.randomUUID().toString();
            db.update("INSERT INTO inventory_rule(id,name,enabled,make,model,year_min,year_max,action,created_by,filter_groups,conditions) VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,in.name().trim(),Boolean.TRUE.equals(in.enabled()),text(in.make()),text(in.model()),in.yearMin(),in.yearMax(),action(in.action()),actor,encode(groups(in)),encodeConditions(in.conditions()));
            audit(actor,"RULE_CREATE",id,1);return get(id);
        });
    }
    Rule update(String id,Input in,String actor){
        validate(in);requireRevision(in.revision());
        return tx.execute(status->{
            guard();
            int changed=db.update("UPDATE inventory_rule SET name=?,enabled=?,make=?,model=?,year_min=?,year_max=?,action=?,filter_groups=?,conditions=?,last_error=NULL,revision=revision+1,cursor_id='',updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND revision=? AND deleted=FALSE",in.name().trim(),Boolean.TRUE.equals(in.enabled()),text(in.make()),text(in.model()),in.yearMin(),in.yearMax(),action(in.action()),encode(groups(in)),encodeConditions(in.conditions()),id,in.revision());
            if(changed!=1)throw conflict();audit(actor,"RULE_UPDATE",id,in.revision()+1);return get(id);
        });
    }
    void delete(String id,Long revision,String actor){
        requireRevision(revision);tx.executeWithoutResult(status->{
            guard();
            if(db.update("UPDATE inventory_rule SET deleted=TRUE,enabled=FALSE,revision=revision+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND revision=? AND deleted=FALSE",id,revision)!=1)throw conflict();
            audit(actor,"RULE_DELETE",id,revision+1);
        });
    }
    Preview preview(Input in){
        validate(in);
        return tx.execute(status->{
            List<Object> args=new ArrayList<>();String where=where(in,args);
            long matched=count(where,args),eligible;long blocked=0;
            if(action(in.action()).equals("PUBLISH")){
                String candidates=where+" AND NOT EXISTS (SELECT 1 FROM public_listing p WHERE p.source_projection_id=s.id)";
                long available=count(candidates,args);
                List<Object> eligibleArgs=new ArrayList<>(args);
                eligible=count(candidates+blockers(eligibleArgs),eligibleArgs);blocked=available-eligible;
            }else if(action(in.action()).equals("HIDE"))eligible=count(where+" AND EXISTS (SELECT 1 FROM public_listing p WHERE p.source_projection_id=s.id AND p.publication_state='PUBLISHED')",args);
            else eligible=matched;
            var ids=db.query("SELECT s.id"+from(SOURCE_RULE_SAMPLE_FROM)+where+" ORDER BY s.observed_at DESC,s.id LIMIT 5",(r,n)->r.getString(1),args.toArray());
            long indexing=db.queryForObject("SELECT COUNT(*) FROM source_projection WHERE source='manheim' AND automation_ready=FALSE",Long.class);
            return new Preview(matched,eligible,ids.stream().map(inventory::get).toList(),blocked,indexing);
        });
    }
    private long count(String where,List<Object> args){return db.queryForObject("SELECT COUNT(*)"+from(SOURCE_RULE_FROM)+where,Long.class,args.toArray());}
    @Scheduled(fixedDelayString="${INVENTORY_RULE_INTERVAL_MS:5000}",initialDelayString="${INVENTORY_RULE_INITIAL_DELAY_MS:7000}")
    void evaluate(){
        for(String id:db.query("SELECT id FROM inventory_rule WHERE enabled=TRUE AND deleted=FALSE ORDER BY CASE action WHEN 'HIDE' THEN 0 WHEN 'EXCLUDE' THEN 1 ELSE 2 END,id LIMIT 50",(r,n)->r.getString(1))){
            try{evaluateRule(id);}catch(Exception ignored){db.update("UPDATE inventory_rule SET last_error='EVALUATION_FAILED',last_evaluated_at=CURRENT_TIMESTAMP(6) WHERE id=?",id);}
        }
    }
    Rule runNow(String id,Long revision){
        requireRevision(revision);
        return tx.execute(status->{guard();Rule rule=get(id);if(rule.revision()!=revision)throw conflict();if(!rule.enabled())throw new ApiProblem(409,"RULE_DISABLED","Enable the rule first.");evaluateRule(id);return get(id);});
    }
    void evaluateRule(String id){
        tx.executeWithoutResult(status->{
            // Rule edits and all workers serialize here, so blockers cannot change mid-publication.
            guard();
            var rows=db.queryForList("SELECT * FROM inventory_rule WHERE id=? AND deleted=FALSE AND enabled=TRUE FOR UPDATE",id);
            if(rows.isEmpty())return;
            var row=rows.getFirst();Rule rule=get(id);
            if(!Set.of("PUBLISH","HIDE").contains(rule.action())){
                db.update("UPDATE inventory_rule SET last_affected=0,last_error=NULL,last_evaluated_at=CURRENT_TIMESTAMP(6) WHERE id=?",id);return;
            }
            Input input=new Input(rule.name(),rule.enabled(),null,null,null,null,rule.action(),rule.revision(),rule.filterGroups(),rule.conditions());
            List<Object> args=new ArrayList<>();String where=where(input,args);
            if(rule.action().equals("PUBLISH"))where+=" AND NOT EXISTS (SELECT 1 FROM public_listing p WHERE p.source_projection_id=s.id)"+blockers(args);
            if(rule.action().equals("HIDE"))where+=" AND EXISTS (SELECT 1 FROM public_listing p WHERE p.source_projection_id=s.id AND p.publication_state='PUBLISHED')";
            where+=" AND s.id>?";args.add(row.get("cursor_id"));
            if(rule.action().equals("HIDE")){
                hideBatch(id,where,args);
                return;
            }
            List<String> ids=db.query("SELECT s.id"+from(SOURCE_RULE_CURSOR_FROM)+where+" ORDER BY s.id LIMIT 100",(r,n)->r.getString(1),args.toArray());
            long affected=0;
            if(Set.of("PUBLISH","HIDE").contains(rule.action()))for(String sourceId:ids){
                db.queryForObject("SELECT id FROM source_projection WHERE id=? FOR UPDATE",String.class,sourceId);
                // Re-read the exact SQL predicate after locking: preview and execution never disagree on unknown values.
                List<Object> check=new ArrayList<>();String checkWhere=where(input,check);
                if(rule.action().equals("PUBLISH"))checkWhere+=blockers(check);
                checkWhere+=" AND s.id=?";check.add(sourceId);
                if(db.queryForObject("SELECT COUNT(*) FROM source_projection s"+checkWhere,Long.class,check.toArray())==0)continue;
                SourceInventoryService.Item item=inventory.get(sourceId);
                if(rule.action().equals("PUBLISH")){
                    if(item.excluded()||item.publicListingId()!=null||!item.sourceState().equals("ACTIVE"))continue;
                    inventory.publish(sourceId,item.revision(),"rule:"+id);affected++;
                }else if(item.publicListingId()!=null){
                    var listing=listings.get(item.publicListingId());
                    if(listing.status().equals("PUBLISHED")){listings.transition(listing.id(),"hide",listing.revision(),"rule:"+id);affected++;}
                }
            }
            String cursor=ids.size()<100?"":ids.getLast();
            db.update("UPDATE inventory_rule SET cursor_id=?,published_count=published_count+?,affected_count=affected_count+?,last_affected=?,last_error=NULL,last_evaluated_at=CURRENT_TIMESTAMP(6) WHERE id=?",cursor,rule.action().equals("PUBLISH")?affected:0,affected,affected,id);
        });
    }
    private record HideTarget(String sourceId,String listingId,long revision) {}
    private void hideBatch(String ruleId,String where,List<Object> args){
        // Lock matching stored rows once; no vehicle JSON or repeated per-car reads are needed.
        List<HideTarget> targets=db.query("SELECT s.id,p.id,p.revision FROM source_projection s JOIN public_listing p ON p.source_projection_id=s.id"+where+" AND p.publication_state='PUBLISHED' ORDER BY s.id LIMIT 1000 FOR UPDATE",
            (r,n)->new HideTarget(r.getString(1),r.getString(2),r.getLong(3)),args.toArray());
        if(!targets.isEmpty()){
            db.batchUpdate("UPDATE public_listing SET publication_state='HIDDEN',suppressed=TRUE,revision=revision+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND revision=? AND publication_state='PUBLISHED'",
                targets,1000,(ps,t)->{ps.setString(1,t.listingId());ps.setLong(2,t.revision());});
            db.batchUpdate("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,'HIDE',?,?)",
                targets,1000,(ps,t)->{ps.setString(1,UUID.randomUUID().toString());ps.setString(2,"rule:"+ruleId);ps.setString(3,t.listingId());ps.setLong(4,t.revision()+1);});
        }
        String cursor=targets.size()<1000?"":targets.getLast().sourceId();
        db.update("UPDATE inventory_rule SET cursor_id=?,affected_count=affected_count+?,last_affected=?,last_error=NULL,last_evaluated_at=CURRENT_TIMESTAMP(6) WHERE id=?",cursor,targets.size(),targets.size(),ruleId);
    }
    private String where(Input in,List<Object> args){return " WHERE s.source='manheim'"+(action(in.action()).equals("HIDE")?"":" AND s.source_state='ACTIVE'")+(Set.of("PUBLISH","INVENTORY").contains(action(in.action()))?" AND s.excluded=FALSE":"")+VehicleFilters.sql(groups(in),args)+AutomationConditions.normalize(in.conditions()).sql(args);}
    private String blockers(List<Object> args){
        List<String> alternatives=new ArrayList<>();
        for(Rule rule:db.query("SELECT * FROM inventory_rule WHERE enabled=TRUE AND deleted=FALSE AND action IN ('EXCLUDE','HIDE')",this::map)){
            alternatives.add("COALESCE((1=1"+VehicleFilters.sql(rule.filterGroups(),args)+rule.conditions().sql(args)+"),FALSE)");
        }
        return alternatives.isEmpty()?"":" AND NOT ("+String.join(" OR ",alternatives)+")";
    }
    private void validate(Input in){
        if(in==null||in.name()==null||in.name().isBlank()||in.name().length()>120||!Set.of("INVENTORY","PUBLISH","HIDE","EXCLUDE").contains(action(in.action())))throw invalid();
        if(groups(in).isEmpty()&&!AutomationConditions.normalize(in.conditions()).hasPositive())
            throw new ApiProblem(400,"FILTER_REQUIRED","Choose at least one make, model or year condition before saving a rule.");
    }
    private List<VehicleFilters.Group> groups(Input in){
        var legacy=VehicleFilters.legacy(in.make(),in.model(),in.yearMin(),in.yearMax());
        if(in.filterGroups()==null)return legacy;
        if(!legacy.isEmpty())throw new ApiProblem(400,"VALIDATION_ERROR","Use filterGroups or legacy scalar filters, not both.");
        return VehicleFilters.normalize(in.filterGroups());
    }
    private String encodeConditions(AutomationConditions conditions){try{return json.writeValueAsString(AutomationConditions.normalize(conditions));}catch(Exception ex){throw invalid();}}
    private AutomationConditions decodeConditions(String stored){if(stored==null)return AutomationConditions.normalize(null);try{var node=json.readTree(stored);if(node.isTextual())node=json.readTree(node.asText());return AutomationConditions.normalize(json.treeToValue(node,AutomationConditions.class));}catch(Exception ex){throw new ApiProblem(503,"INVALID_RULE_DATA","Stored automation conditions could not be read safely.");}}
    private String encode(List<VehicleFilters.Group> groups){try{return json.writeValueAsString(groups);}catch(Exception ex){throw invalid();}}
    private List<VehicleFilters.Group> decode(String stored,String make,String model,Integer min,Integer max){
        if(stored==null)return VehicleFilters.legacy(make,model,min,max);
        try{
            var node=json.readTree(stored);if(node.isTextual())node=json.readTree(node.asText());
            if(!node.isArray())throw invalid();
            List<VehicleFilters.Group> groups=VehicleFilters.normalize(json.convertValue(node,new TypeReference<List<VehicleFilters.Group>>(){}));
            return groups;
        }catch(Exception ex){throw new ApiProblem(503,"INVALID_RULE_DATA","Stored rule filters could not be read safely.");}
    }
    private Rule get(String id){return db.query("SELECT * FROM inventory_rule WHERE id=? AND deleted=FALSE",this::map,id).stream().findFirst().orElseThrow(()->new ApiProblem(404,"NOT_FOUND","Rule not found."));}
    private Rule map(ResultSet r,int n)throws SQLException{
        String make=r.getString("make"),model=r.getString("model");Integer min=r.getObject("year_min",Integer.class),max=r.getObject("year_max",Integer.class);
        Timestamp evaluated=r.getTimestamp("last_evaluated_at");return new Rule(r.getString("id"),r.getString("name"),r.getBoolean("enabled"),make,model,min,max,r.getString("action"),r.getLong("revision"),evaluated==null?null:evaluated.toInstant().toString(),r.getLong("published_count"),decode(r.getString("filter_groups"),make,model,min,max),decodeConditions(r.getString("conditions")),r.getLong("affected_count"),r.getLong("last_affected"),r.getString("last_error"));
    }
    private void audit(String actor,String action,String id,long revision){db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,action,id,revision);}
    private static String text(String value){return value==null?"":value.trim();}
    private static String action(String value){return value==null?"INVENTORY":value;}
    private static void requireRevision(Long revision){if(revision==null||revision<1)throw invalid();}
    private static ApiProblem invalid(){return new ApiProblem(400,"VALIDATION_ERROR","Enter a valid rule name, filter and publication mode.");}
    private static ApiProblem conflict(){return new ApiProblem(409,"REVISION_CONFLICT","Rule changed. Refresh first.");}
}
