package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import java.math.BigDecimal;
import java.sql.*;
import java.util.*;
import java.util.function.LongSupplier;
import java.util.concurrent.TimeUnit;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;

@Configuration
@Profile({"database","infrastructure"})
@EnableScheduling
class SourcePollingConfiguration {}

@Service
@Profile({"database","infrastructure"})
class SourceInventoryService {
    record Vehicle(String externalListingId,String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
        String fuelType,String transmission,String location,String description,String imageUrl,String sourceState,VehicleDetails.Specifications specifications,String priceType,List<String> imageUrls) {}
    record Item(String id,String source,String externalListingId,String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
        String fuelType,String transmission,String location,String description,String imageUrl,String sourceState,long revision,String observedAt,
        String publicListingId,String publicationStatus,boolean excluded,long managementRevision) {}
    record Page(List<Item> items,long total,int page,int size) {}
    record Search(Integer page,Integer size,String q,String source,String excluded,List<VehicleFilters.Group> filterGroups) {}
    record MakeOptions(String name,List<String> models) {}
    record FilterOptions(List<MakeOptions> makes,boolean truncated) {}
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final ManheimClient client;
    private final ListingService listings;
    private final TransactionTemplate tx;
    private final int maxPollBatches;
    private final long pollBudgetNanos;
    private volatile String pollState="IDLE";
    SourceInventoryService(JdbcTemplate db,ObjectMapper json,ManheimClient client,ListingService listings,PlatformTransactionManager manager,Environment env){
        this.db=db;this.json=json;this.client=client;this.listings=listings;this.tx=new TransactionTemplate(manager);
        maxPollBatches=env.getProperty("MANHEIM_POLL_MAX_BATCHES",Integer.class,50);
        long budget=env.getProperty("MANHEIM_POLL_BUDGET_MS",Long.class,10000L);
        if(maxPollBatches<1||maxPollBatches>100||budget<100||budget>30000)
            throw new IllegalStateException("Core inventory polling requires 1–100 batches and a 100–30000 millisecond budget.");
        pollBudgetNanos=TimeUnit.MILLISECONDS.toNanos(budget);
    }
    @Scheduled(fixedDelayString="${MANHEIM_POLL_INTERVAL_MS:5000}",initialDelayString="${MANHEIM_POLL_INITIAL_DELAY_MS:5000}")
    void poll(){
        if(!client.configured())return;
        try{drainAvailable(System::nanoTime);pollState="READY";}catch(Exception ex){pollState="ERROR";}
    }
    String pollState(){return pollState;}
    @Bean ApplicationRunner indexExistingSourceYears(){return args->{
        // Upgrade only missing indexed years; normal restarts do not rewrite the entire inventory.
        String after="";
        while(true){
            var rows=db.queryForList("SELECT id,revision,source_data FROM source_projection WHERE inventory_year IS NULL AND id>? ORDER BY id LIMIT 500",after);
            if(rows.isEmpty())break;
            for(var row:rows){String id=(String)row.get("id");Object data=row.get("source_data");
                String encoded=data instanceof byte[] bytes?new String(bytes,java.nio.charset.StandardCharsets.UTF_8):data.toString();
                Integer year=decode(encoded).year();
                if(year!=null)db.update("UPDATE source_projection SET inventory_year=? WHERE id=? AND revision=? AND inventory_year IS NULL",year,id,row.get("revision"));after=id;
            }
        }
    };}
    @Bean ApplicationRunner indexAutomationValues(){return args->{
        String after="";
        while(true){
            var rows=db.queryForList("SELECT id,revision,source_data FROM source_projection WHERE automation_ready=FALSE AND id>? ORDER BY id LIMIT 1000",after);
            if(rows.isEmpty())break;
            List<Object[]> batch=new ArrayList<>();
            for(var row:rows){
                String id=(String)row.get("id");Object raw=row.get("source_data");
                Vehicle v=decode(raw instanceof byte[] b?new String(b,java.nio.charset.StandardCharsets.UTF_8):raw.toString());
                batch.add(automationValues(v,id,row.get("revision")));after=id;
            }
            // Commit once per bounded batch; committing every row makes large upgrades unnecessarily slow.
            for(int attempt=0;;attempt++)try{
                tx.executeWithoutResult(status->db.batchUpdate(AUTOMATION_UPDATE,batch));break;
            }catch(org.springframework.dao.TransientDataAccessException ex){if(attempt>=2)throw ex;}
        }
    };}
    private static final String AUTOMATION_UPDATE="UPDATE source_projection SET automation_price=?,automation_currency=?,automation_mileage=?,automation_fuel=?,automation_transmission=?,automation_location=?,automation_vin=?,automation_ready=TRUE WHERE id=? AND revision=?";
    private Object[] automationValues(Vehicle v,String id,Object revision){return new Object[]{decimal(v.price()),v.currency(),v.mileageKm(),text(v.fuelType()),text(v.transmission()),text(v.location()),v.specifications()==null?null:v.specifications().vin(),id,revision};}
    /** Yield between atomic 100-event batches; never restart the budget when a cursor advances. */
    synchronized int drainAvailable(LongSupplier nanoTime){
        long started=nanoTime.getAsLong();int batches=0;
        while(batches<maxPollBatches&&nanoTime.getAsLong()-started<pollBudgetNanos){
            BatchProgress progress=pullBatch();batches++;
            if(!progress.advanced()||progress.items()<100)break;
        }
        return batches;
    }
    record BatchProgress(int items,boolean advanced) {}
    synchronized void pullOnce(){pullBatch();}
    private BatchProgress pullBatch(){
        long cursor=db.queryForObject("SELECT last_sequence FROM connector_cursor WHERE source='manheim'",Long.class);
        JsonNode page=client.changes(cursor);
        boolean applied=applyPage(page,cursor);
        return new BatchProgress(page.path("items").size(),applied&&page.path("nextCursor").asLong()>cursor);
    }
    boolean applyPage(JsonNode page,long requestedCursor){
        return Boolean.TRUE.equals(tx.execute(status->{
            long cursor=db.queryForObject("SELECT last_sequence FROM connector_cursor WHERE source='manheim' FOR UPDATE",Long.class);
            if(cursor!=requestedCursor)return false;
            if(!page.path("items").isArray()||page.path("items").size()>100||!validLong(page.path("nextCursor")))throw invalidFeed();
            long last=cursor;
            for(JsonNode event:page.path("items")){
                if(!validLong(event.path("sequence"))||!validLong(event.path("revision")))throw invalidFeed();
                long sequence=event.path("sequence").asLong(-1);
                if(sequence<=last)throw invalidFeed();
                UUID eventId=uuid(event.path("eventId").asText()),sourceId=uuid(event.path("sourceId").asText());
                long revision=event.path("revision").asLong(-1);if(revision<1)throw invalidFeed();
                Vehicle vehicle=parseVehicle(event.path("data"));
                if(db.queryForObject("SELECT COUNT(*) FROM event_inbox WHERE event_id=?",Long.class,eventId.toString())==0){
                    List<Long> old=db.query("SELECT revision FROM source_projection WHERE id=? FOR UPDATE",(r,n)->r.getLong(1),sourceId.toString());
                    if(old.isEmpty()){
                        db.update("INSERT INTO source_projection(id,source,account_scope,external_listing_id,revision,source_state,source_data,observed_at,search_title,search_make,search_model,inventory_year) VALUES(?,'manheim','default',?,?,?,?,CURRENT_TIMESTAMP(6),?,?,?,?)",
                            sourceId.toString(),vehicle.externalListingId(),revision,vehicle.sourceState(),encode(vehicle),vehicle.title(),text(vehicle.make()),text(vehicle.model()),vehicle.year());
                    }else if(revision>old.getFirst()){
                        String external=db.queryForObject("SELECT external_listing_id FROM source_projection WHERE id=?",String.class,sourceId.toString());
                        if(!vehicle.externalListingId().equals(external))throw invalidFeed();
                        db.update("UPDATE source_projection SET revision=?,source_state=?,source_data=?,observed_at=CURRENT_TIMESTAMP(6),search_title=?,search_make=?,search_model=?,inventory_year=? WHERE id=?",
                            revision,vehicle.sourceState(),encode(vehicle),vehicle.title(),text(vehicle.make()),text(vehicle.model()),vehicle.year(),sourceId.toString());
                        // Null override means no dealer edit since publication. Never change public state or suppression.
                        db.update("UPDATE public_listing SET title=?,make=?,model=?,model_year=?,price=?,currency=?,mileage_km=?,fuel_type=?,transmission=?,location=?,description=?,image_url=?,image_urls=COALESCE(?,image_urls),specifications_json=COALESCE(?,specifications_json),drive_type=COALESCE(?,drive_type),price_type=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP(6) WHERE source_projection_id=? AND dealer_overrides IS NULL AND publication_state<>'DELETED'",
                            vehicle.title(),text(vehicle.make()),text(vehicle.model()),vehicle.year(),decimal(vehicle.price()),vehicle.currency(),vehicle.mileageKm(),text(vehicle.fuelType()),text(vehicle.transmission()),text(vehicle.location()),text(vehicle.description()),vehicle.imageUrl(),vehicle.imageUrls()==null?null:ImageGallery.encode(ImageGallery.normalize(vehicle.imageUrls())),VehicleDetails.encode(VehicleDetails.normalize(vehicle.specifications())),vehicle.specifications()==null?null:vehicle.specifications().driveType(),sourcePriceType(vehicle),sourceId.toString());
                    }
                    db.update(AUTOMATION_UPDATE,automationValues(vehicle,sourceId.toString(),revision));
                    db.update("INSERT INTO event_inbox(event_id) VALUES(?)",eventId.toString());
                }
                last=sequence;
            }
            if(page.path("nextCursor").asLong()!=last)throw invalidFeed();
            db.update("UPDATE connector_cursor SET last_sequence=? WHERE source='manheim'",last);
            return true;
        }));
    }
    Page list(int page,int size,String q,String source){
        return list(page,size,q,source,"","",null,null,"false");
    }
    Page list(int page,int size,String q,String source,String make,String model,Integer yearMin,Integer yearMax,String excluded){
        return search(page,size,q,source,excluded,VehicleFilters.legacy(make,model,yearMin,yearMax));
    }
    Page search(Search input){
        if(input==null)throw new ApiProblem(400,"VALIDATION_ERROR","Invalid inventory search.");
        return search(input.page()==null?0:input.page(),input.size()==null?20:input.size(),input.q()==null?"":input.q(),
            input.source()==null?"manheim":input.source(),input.excluded()==null?"false":input.excluded(),VehicleFilters.normalize(input.filterGroups()));
    }
    private Page search(int page,int size,String q,String source,String excluded,List<VehicleFilters.Group> groups){
        if(page<0||page>100000||size<1||size>100||q.length()>120||(!source.isEmpty()&&!source.equals("manheim")))throw new ApiProblem(400,"VALIDATION_ERROR","Invalid source inventory filter.");
        if(!Set.of("false","true","all").contains(excluded))throw new ApiProblem(400,"VALIDATION_ERROR","Invalid inventory visibility filter.");
        String where=" WHERE s.source='manheim'";List<Object> params=new ArrayList<>();
        if(!excluded.equals("all")){where+=" AND s.excluded=?";params.add(excluded.equals("true"));}
        where+=VehicleFilters.sql(groups,params);
        if(!q.isBlank()){where+=" AND (LOWER(s.search_title) LIKE ? OR LOWER(s.search_make) LIKE ? OR LOWER(s.search_model) LIKE ?)";String term="%"+q.toLowerCase(Locale.ROOT)+"%";params.addAll(List.of(term,term,term));}
        // MySQL 8.4 selected a non-covering account identity index on the live 235k-row inventory.
        // Keep predicate evaluation on covering values; load normalized JSON for the chosen page only.
        // Optimizer comments remain ordinary comments in the H2 compatibility tests.
        String hint=!groups.isEmpty()||!q.isBlank()?"/*+ INDEX(s source_inventory_search_values) */ ":
            !excluded.equals("all")?"/*+ INDEX(s source_inventory_visible_observed) */ ":"";
        long total=db.queryForObject("SELECT "+hint+"COUNT(*) FROM source_projection s"+where,Long.class,params.toArray());
        params.add(size);params.add((long)page*size);
        // Sort and page only identities; large normalized JSON must be loaded for the selected page only.
        String identities="SELECT "+hint+"s.id FROM source_projection s"+where+" ORDER BY s.observed_at DESC,s.id DESC LIMIT ? OFFSET ?";
        String selected="SELECT s.*,p.id public_id,p.publication_state public_state FROM ("+identities+") chosen "+
            "JOIN source_projection s ON s.id=chosen.id LEFT JOIN public_listing p ON p.source_projection_id=s.id "+
            "ORDER BY s.observed_at DESC,s.id DESC";
        return new Page(db.query(selected,this::map,params.toArray()),total,page,size);
    }
    FilterOptions filterOptions(){
        var rows=db.queryForList("SELECT DISTINCT search_make,search_model FROM source_projection WHERE source='manheim' AND search_make<>'' ORDER BY search_make,search_model LIMIT 5001");
        Map<String,String> labels=new TreeMap<>();Map<String,Map<String,String>> models=new TreeMap<>();
        for(var row:rows.subList(0,Math.min(5000,rows.size()))){
            String make=Objects.toString(row.get("search_make"),"").trim(),model=Objects.toString(row.get("search_model"),"").trim();
            if(make.isEmpty())continue;String key=make.toLowerCase(Locale.ROOT);labels.putIfAbsent(key,make);
            var names=models.computeIfAbsent(key,ignored->new TreeMap<>());if(!model.isEmpty())names.putIfAbsent(model.toLowerCase(Locale.ROOT),model);
        }
        return new FilterOptions(labels.entrySet().stream().map(entry->new MakeOptions(entry.getValue(),List.copyOf(models.get(entry.getKey()).values()))).toList(),rows.size()>5000);
    }
    Item get(String id){return db.query(select()+" WHERE s.id=? AND s.source='manheim'",this::map,id).stream().findFirst().orElseThrow(()->new ApiProblem(404,"NOT_FOUND","Source vehicle not found."));}
    static void validateFilters(String make,String model,Integer yearMin,Integer yearMax){
        if(make==null||model==null||make.length()>80||model.length()>80||yearMin!=null&&(yearMin<1900||yearMin>2100)||yearMax!=null&&(yearMax<1900||yearMax>2100)||yearMin!=null&&yearMax!=null&&yearMin>yearMax)
            throw new ApiProblem(400,"VALIDATION_ERROR","Invalid make, model or year range.");
    }
    static String filterSql(String make,String model,Integer yearMin,Integer yearMax,List<Object> args){
        String sql="";
        if(!make.isBlank()){sql+=" AND LOWER(s.search_make)=?";args.add(make.trim().toLowerCase(Locale.ROOT));}
        if(!model.isBlank()){sql+=" AND LOWER(s.search_model)=?";args.add(model.trim().toLowerCase(Locale.ROOT));}
        if(yearMin!=null){sql+=" AND s.inventory_year>=?";args.add(yearMin);}
        if(yearMax!=null){sql+=" AND s.inventory_year<=?";args.add(yearMax);}
        return sql;
    }
    Item visibility(String id,Long revision,Long managementRevision,boolean excluded,String actor){
        return tx.execute(status->{
            lockManagement(id,revision,managementRevision);
            db.update("UPDATE source_projection SET excluded=?,management_revision=management_revision+1 WHERE id=?",excluded,id);
            db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,excluded?"SOURCE_EXCLUDE":"SOURCE_RESTORE",id,managementRevision+1);
            return get(id);
        });
    }
    void lockManagement(String id,Long revision,Long managementRevision){
        if(revision==null||revision<1||managementRevision==null||managementRevision<1)throw new ApiProblem(400,"VALIDATION_ERROR","Positive source and management revisions are required.");
        var rows=db.queryForList("SELECT revision,management_revision FROM source_projection WHERE id=? AND source='manheim' FOR UPDATE",id);
        if(rows.isEmpty())throw new ApiProblem(404,"NOT_FOUND","Source vehicle not found.");
        var row=rows.getFirst();
        if(((Number)row.get("revision")).longValue()!=revision||((Number)row.get("management_revision")).longValue()!=managementRevision)
            throw new ApiProblem(409,"REVISION_CONFLICT","Source vehicle changed. Refresh first.");
    }
    ListingService.Listing publish(String id,Long revision,String actor){
        return tx.execute(status->{
            if(revision==null||revision<1)throw new ApiProblem(400,"VALIDATION_ERROR","A positive source revision is required.");
            List<Long> locked=db.query("SELECT revision FROM source_projection WHERE id=? AND source='manheim' FOR UPDATE",(r,n)->r.getLong(1),id);
            if(locked.isEmpty())throw new ApiProblem(404,"NOT_FOUND","Source vehicle not found.");
            if(!locked.getFirst().equals(revision))throw new ApiProblem(409,"REVISION_CONFLICT","Source vehicle changed. Refresh first.");
            Item source=get(id);
            if(source.excluded())throw new ApiProblem(409,"SOURCE_EXCLUDED","Restore this vehicle in inventory before publishing.");
            if(!source.sourceState().equals("ACTIVE"))throw new ApiProblem(409,"SOURCE_NOT_ACTIVE","Source vehicle is not active.");
            if(source.publicListingId()!=null){
                ListingService.Listing existing=listings.get(source.publicListingId());
                if(!existing.status().equals("PUBLISHED"))throw new ApiProblem(409,"ALREADY_LINKED","Manage the existing listing; source import cannot restore it.");
                return existing;
            }
            String publicId=UUID.randomUUID().toString();
            db.update("INSERT INTO public_listing(id,source_projection_id,catalog_source,publication_state,title,make,model,model_year,price,currency,mileage_km,fuel_type,transmission,location,description,image_url) VALUES(?,?,?,'PUBLISHED',?,?,?,?,?,?,?,?,?,?,?,?)",
                publicId,id,source.source(),source.title(),source.make(),source.model(),source.year(),decimal(source.price()),source.currency(),source.mileageKm(),source.fuelType(),source.transmission(),source.location(),source.description(),source.imageUrl());
            Vehicle details=decode(db.queryForObject("SELECT source_data FROM source_projection WHERE id=?",String.class,id));
            db.update("UPDATE public_listing SET specifications_json=?,drive_type=?,price_type=?,image_urls=? WHERE id=?",VehicleDetails.encode(VehicleDetails.normalize(details.specifications())),details.specifications()==null?null:details.specifications().driveType(),sourcePriceType(details),details.imageUrls()==null?null:ImageGallery.encode(ImageGallery.normalize(details.imageUrls())),publicId);
            db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,'SOURCE_PUBLISH',?,1)",UUID.randomUUID().toString(),actor,publicId);
            return listings.get(publicId);
        });
    }
    private String select(){return "SELECT s.*,p.id public_id,p.publication_state public_state FROM source_projection s LEFT JOIN public_listing p ON p.source_projection_id=s.id";}
    private Item map(ResultSet r,int n)throws SQLException{
        Vehicle v=decode(r.getString("source_data"));return new Item(r.getString("id"),"manheim",v.externalListingId(),v.title(),text(v.make()),text(v.model()),v.year(),v.price(),v.currency(),v.mileageKm(),text(v.fuelType()),text(v.transmission()),text(v.location()),text(v.description()),v.imageUrl(),v.sourceState(),r.getLong("revision"),r.getTimestamp("observed_at").toInstant().toString(),r.getString("public_id"),r.getString("public_state"),r.getBoolean("excluded"),r.getLong("management_revision"));
    }
    private Vehicle parseVehicle(JsonNode node){
        try{
            Vehicle v=json.treeToValue(node,Vehicle.class);
            if(v.externalListingId()==null||v.externalListingId().isBlank()||v.externalListingId().length()>100||!"ACTIVE".equals(v.sourceState()))throw invalidFeed();
            ListingService.validate(new ListingService.Input(v.title(),v.make(),v.model(),v.year(),v.price(),v.currency(),v.mileageKm(),v.fuelType(),v.transmission(),v.location(),v.description(),v.imageUrl(),null));VehicleDetails.normalize(v.specifications());if(v.imageUrls()!=null){ImageGallery.normalize(v.imageUrls());if(!v.imageUrls().isEmpty()&&!Objects.equals(v.imageUrl(),v.imageUrls().getFirst()))throw invalidFeed();}sourcePriceType(v);return v;
        }catch(Exception ex){throw invalidFeed();}
    }
    private Vehicle decode(String value){try{JsonNode n=json.readTree(value);if(n.isTextual())n=json.readTree(n.asText());return parseVehicle(n);}catch(Exception ex){throw invalidFeed();}}
    private static String sourcePriceType(Vehicle v){return v.priceType()==null?(v.price()==null?"UNKNOWN":"BUY_NOW"):VehicleDetails.type(v.priceType());}
    private String encode(Vehicle vehicle){try{return json.writeValueAsString(vehicle);}catch(Exception ex){throw invalidFeed();}}
    private static UUID uuid(String id){try{return UUID.fromString(id);}catch(Exception ex){throw invalidFeed();}}
    private static boolean validLong(JsonNode node){return node.isIntegralNumber()&&node.canConvertToLong();}
    private static ApiProblem invalidFeed(){return new ApiProblem(503,"INVALID_CONNECTOR_DATA","Source inventory could not be synchronized safely.");}
    private static String text(String s){return s==null?"":s;}
    private static BigDecimal decimal(String s){return s==null?null:new BigDecimal(s);}
}
