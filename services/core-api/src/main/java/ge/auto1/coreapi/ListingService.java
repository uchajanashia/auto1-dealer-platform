package ge.auto1.coreapi;

import java.math.BigDecimal;
import java.net.URI;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile({"database","infrastructure"})
class ListingService {
    record Input(String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
                 String fuelType,String transmission,String location,String description,String imageUrl,Long revision,String driveType,String videoUrl,List<String> imageUrls,VehicleDetails.Specifications specifications,VehicleDetails.Pricing pricing,String priceType) {
        Input(String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
            String fuelType,String transmission,String location,String description,String imageUrl,Long revision,String driveType,String videoUrl,List<String> imageUrls){
            this(title,make,model,year,price,currency,mileageKm,fuelType,transmission,location,description,imageUrl,revision,driveType,videoUrl,imageUrls,null,null,null);
        }
        Input(String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
            String fuelType,String transmission,String location,String description,String imageUrl,Long revision,String driveType,String videoUrl){
            this(title,make,model,year,price,currency,mileageKm,fuelType,transmission,location,description,imageUrl,revision,driveType,videoUrl,null);
        }
        Input(String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
            String fuelType,String transmission,String location,String description,String imageUrl,Long revision){
            this(title,make,model,year,price,currency,mileageKm,fuelType,transmission,location,description,imageUrl,revision,null,null);
        }
    }
    record Listing(String id,String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
                   String fuelType,String transmission,String location,String description,String imageUrl,String status,long revision,String driveType,String videoUrl,List<String> imageUrls,VehicleDetails.Specifications specifications,VehicleDetails.Pricing pricing,String priceType,String updatedAt) {}
    record Page(List<Listing> items,long total,int page,int size) {}
    record Search(Integer page,Integer size,String q,String status,List<VehicleFilters.Group> filterGroups) {}
    record PublicItem(String id,String title,String price,String currency,String imageUrl,String status,String make,String model,Integer year,
        Long mileageKm,String fuelType,String transmission,String location,String driveType,String videoUrl,String priceType) {}
    record PublicPage(List<PublicItem> items,long total,int page,int size) {}
    record PublicSitemapItem(String id,String updatedAt) {}
    record PublicSitemapPage(List<PublicSitemapItem> items,long total,int page,int size) {}
    record CatalogOptions(List<SourceInventoryService.MakeOptions> makes,List<String> currencies,List<String> fuelTypes,
        List<String> transmissions,List<String> locations,List<String> sources,boolean truncated,List<String> driveTypes) {
        CatalogOptions(List<SourceInventoryService.MakeOptions> makes,List<String> currencies,List<String> fuelTypes,
            List<String> transmissions,List<String> locations,List<String> sources,boolean truncated){
            this(makes,currencies,fuelTypes,transmissions,locations,sources,truncated,List.of());
        }
    }
    record PublicDetail(String id,String title,String make,String model,Integer year,String price,String currency,Long mileageKm,
                        String fuelType,String transmission,String location,String description,String imageUrl,String status,String driveType,String videoUrl,List<String> imageUrls,VehicleDetails.Specifications specifications,VehicleDetails.Pricing pricing,String priceType,String updatedAt,VehicleDetails.Quote quote) {}
    private final JdbcTemplate db;
    ListingService(JdbcTemplate db) {this.db=db;}
    private static final Set<String> STATES=Set.of("DRAFT","PUBLISHED","HIDDEN","DELETED");

    Page list(int page,int size,String q,String status) {
        return list(page,size,q,status,"","",null,null);
    }
    Page list(int page,int size,String q,String status,String make,String model,Integer yearMin,Integer yearMax) {
        return search(page,size,q,status,VehicleFilters.legacy(make,model,yearMin,yearMax));
    }
    Page search(Search input){
        if(input==null)throw invalid("Invalid listing search.");
        return search(input.page()==null?0:input.page(),input.size()==null?20:input.size(),input.q()==null?"":input.q(),
            input.status()==null?"":input.status(),VehicleFilters.normalize(input.filterGroups()));
    }
    private Page search(int page,int size,String q,String status,List<VehicleFilters.Group> groups){
        if(page<0||page>100_000||size<1||size>100)throw invalid("Invalid page or size.");
        if(q.length()>120)throw invalid("Search text is too long.");
        if(!status.isEmpty()&&!STATES.contains(status))throw invalid("Invalid status.");
        String where=" WHERE 1=1";
        List<Object> params=new ArrayList<>();
        where+=VehicleFilters.sql(groups,params,VehicleFilters.Target.LISTING);
        if(!q.isBlank()){where+=" AND (LOWER(title) LIKE ? OR LOWER(make) LIKE ? OR LOWER(model) LIKE ?)";String pattern="%"+q.toLowerCase(Locale.ROOT)+"%";params.addAll(List.of(pattern,pattern,pattern));}
        if(!status.isEmpty()){where+=" AND publication_state=?";params.add(status);}
        long count=Objects.requireNonNull(db.queryForObject("SELECT COUNT(*) FROM public_listing"+where,Long.class,params.toArray()));
        params.add(size);params.add((long)page*size);
        return new Page(db.query("SELECT * FROM public_listing"+where+" ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",ListingService::map,params.toArray()),count,page,size);
    }
    SourceInventoryService.FilterOptions filterOptions(){
        var rows=db.queryForList("SELECT DISTINCT make,model FROM public_listing WHERE make<>'' ORDER BY make,model LIMIT 5001");
        Map<String,String> labels=new TreeMap<>();Map<String,Map<String,String>> models=new TreeMap<>();
        for(var row:rows.subList(0,Math.min(5000,rows.size()))){
            String make=Objects.toString(row.get("make"),"").trim(),model=Objects.toString(row.get("model"),"").trim();
            if(make.isEmpty())continue;String key=make.toLowerCase(Locale.ROOT);labels.putIfAbsent(key,make);
            var names=models.computeIfAbsent(key,ignored->new TreeMap<>());if(!model.isEmpty())names.putIfAbsent(model.toLowerCase(Locale.ROOT),model);
        }
        return new SourceInventoryService.FilterOptions(labels.entrySet().stream().map(entry->new SourceInventoryService.MakeOptions(entry.getValue(),List.copyOf(models.get(entry.getKey()).values()))).toList(),rows.size()>5000);
    }
    Listing get(String id) {
        return db.query("SELECT * FROM public_listing WHERE id=?",ListingService::map,id).stream().findFirst().orElseThrow(() -> new ApiProblem(404,"NOT_FOUND","Vehicle not found."));
    }
    @Transactional
    Listing create(Input input,String actor) {
        validate(input);
        if(input.revision()!=null)throw invalid("Revision is not accepted when creating a vehicle.");
        String id=UUID.randomUUID().toString();
        List<String> images=ImageGallery.resolve(input.imageUrls(),input.imageUrl(),List.of());
        db.update("INSERT INTO public_listing(id,title,make,model,model_year,price,currency,mileage_km,fuel_type,transmission,location,description,image_url,drive_type,video_url) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            id,input.title().trim(),text(input.make()),text(input.model()),input.year(),decimal(input.price()),input.currency(),input.mileageKm(),text(input.fuelType()),text(input.transmission()),text(input.location()),text(input.description()),input.imageUrl(),optionalText(input.driveType()),optionalText(input.videoUrl()));
        saveGallery(id,images);saveDetails(id,input.specifications(),input.pricing(),VehicleDetails.type(input.priceType()),input.currency());audit(actor,"CREATE",id,1);return get(id);
    }
    @Transactional
    Listing update(String id,Input input,String actor) {
        if(input==null)throw invalid("Vehicle input is required.");requireRevision(input.revision());
        Listing old=get(id);
        validate(input,input.priceType()==null?old.priceType():input.priceType());
        if(old.status().equals("DELETED"))throw new ApiProblem(409,"INVALID_TRANSITION","Restore the deleted vehicle before editing.");
        List<String> images=ImageGallery.resolve(input.imageUrls(),input.imageUrl(),old.imageUrls());
        // Legacy clients omit these fields. Null preserves the existing value; an explicit empty string clears it.
        String drive=input.driveType()==null?old.driveType():optionalText(input.driveType()),video=input.videoUrl()==null?old.videoUrl():optionalText(input.videoUrl());
        int changed=db.update("UPDATE public_listing SET title=?,make=?,model=?,model_year=?,price=?,currency=?,mileage_km=?,fuel_type=?,transmission=?,location=?,description=?,image_url=?,drive_type=?,video_url=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND revision=? AND publication_state<>'DELETED'",
            input.title().trim(),text(input.make()),text(input.model()),input.year(),decimal(input.price()),input.currency(),input.mileageKm(),text(input.fuelType()),text(input.transmission()),text(input.location()),text(input.description()),input.imageUrl(),drive,video,id,input.revision());
        conflictIfEmpty(changed);
        saveGallery(id,images);
        saveDetails(id,input.specifications()==null?old.specifications():input.specifications(),input.pricing()==null?old.pricing():input.pricing(),input.priceType()==null?old.priceType():input.priceType(),input.currency());
        // A dealer edit freezes the editable snapshot against subsequent source refreshes.
        db.update("UPDATE public_listing SET dealer_overrides=? WHERE id=? AND source_projection_id IS NOT NULL","{\"all\":true}",id);
        audit(actor,"UPDATE",id,input.revision()+1);return get(id);
    }
    @Transactional
    Listing transition(String id,String action,Long revision,String actor) {
        requireRevision(revision);
        Listing old=get(id);
        if(old.revision()!=revision)throw conflict();
        String next;
        boolean suppressed;
        switch(action) {
            case "publish" -> {
                if(!Set.of("DRAFT","HIDDEN").contains(old.status()))throw transitionError();
                next="PUBLISHED";suppressed=false;
            }
            case "hide" -> {if(!old.status().equals("PUBLISHED"))throw transitionError();next="HIDDEN";suppressed=true;}
            case "delete" -> {if(old.status().equals("DELETED"))throw transitionError();next="DELETED";suppressed=true;}
            case "restore" -> {if(!Set.of("DELETED","HIDDEN").contains(old.status()))throw transitionError();next="DRAFT";suppressed=false;}
            default -> throw new ApiProblem(404,"NOT_FOUND","Action not found.");
        }
        String source=db.queryForObject("SELECT source_projection_id FROM public_listing WHERE id=?",String.class,id);
        if(source!=null && action.equals("publish")){
            String state=db.queryForObject("SELECT source_state FROM source_projection WHERE id=?",String.class,source);
            if(!"ACTIVE".equals(state))throw new ApiProblem(409,"SOURCE_NOT_ACTIVE","Source vehicle is not active.");
            if(Boolean.TRUE.equals(db.queryForObject("SELECT excluded FROM source_projection WHERE id=?",Boolean.class,source)))throw new ApiProblem(409,"SOURCE_EXCLUDED","Restore the source vehicle before publishing.");
        }
        int changed=db.update("UPDATE public_listing SET publication_state=?,suppressed=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND revision=?",next,suppressed,id,revision);
        conflictIfEmpty(changed);audit(actor,action.toUpperCase(Locale.ROOT),id,revision+1);return get(id);
    }
    PublicPage catalog() {
        return catalog(CatalogQuery.defaults());
    }
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ,timeout=5)
    PublicPage catalog(CatalogQuery query) {
        String where=" WHERE p.publication_state='PUBLISHED'";List<Object> args=new ArrayList<>();
        for(var field:List.of(new String[]{"catalog_make_key",query.make()},new String[]{"catalog_model_key",query.model()},new String[]{"catalog_fuel_key",query.fuelType()},new String[]{"catalog_transmission_key",query.transmission()})){
            if(!field[1].isEmpty()){where+=" AND p."+field[0]+"=?";args.add(field[1].toLowerCase(Locale.ROOT));}
        }
        for(var field:List.of(new String[]{"location",query.location()},new String[]{"drive_type",query.driveType()})){
            if(!field[1].isEmpty()){where+=" AND LOWER(p."+field[0]+")=?";args.add(field[1].toLowerCase(Locale.ROOT));}
        }
        if(!query.q().isEmpty()){
            where+=" AND (p.catalog_title_key LIKE ? ESCAPE '!' OR p.catalog_make_key LIKE ? ESCAPE '!' OR p.catalog_model_key LIKE ? ESCAPE '!')";
            String pattern="%"+query.q().toLowerCase(Locale.ROOT).replace("!","!!").replace("%","!%").replace("_","!_")+"%";args.addAll(List.of(pattern,pattern,pattern));
        }
        if(query.yearMin()!=null){where+=" AND p.model_year>=?";args.add(query.yearMin());}
        if(query.yearMax()!=null){where+=" AND p.model_year<=?";args.add(query.yearMax());}
        if(!query.currency().isEmpty()){where+=" AND p.currency=?";args.add(query.currency());}
        if(query.priceMin()!=null){where+=" AND p.price>=?";args.add(new BigDecimal(query.priceMin()));}
        if(query.priceMax()!=null){where+=" AND p.price<=?";args.add(new BigDecimal(query.priceMax()));}
        if(query.mileageMax()!=null){where+=" AND p.mileage_km<=?";args.add(query.mileageMax());}
        if(query.hasVideo())where+=" AND p.catalog_has_video=TRUE";
        if(!query.source().isEmpty()){where+=" AND p.catalog_source=?";args.add(query.source());}
        String order=switch(query.sort()){
            case "priceAsc"->"p.catalog_price_missing,p.price ASC,";case "priceDesc"->"p.catalog_price_missing,p.price DESC,";
            case "yearDesc"->"p.catalog_year_missing,p.model_year DESC,";case "mileageAsc"->"p.catalog_mileage_missing,p.mileage_km ASC,";default->"";
        };
        String countIndex=catalogCountIndex(query);
        long count=Objects.requireNonNull(db.queryForObject("SELECT /*+ MAX_EXECUTION_TIME(3000) */ COUNT(*)"+catalogFrom(countIndex)+where,Long.class,args.toArray()));
        long offset=(long)query.page()*query.size();
        if(offset>=count)return new PublicPage(List.of(),count,query.page(),query.size());
        // Redundant null-key constraints help ordered pages, but make MySQL misestimate covering COUNT scans.
        // Range predicates already exclude nulls, so keep the count predicate minimal and equivalent.
        String pageWhere=where;
        String pageIndex=catalogPageIndex(query,countIndex);
        boolean priceOrderIndex=pageIndex.equals("listing_public_price_asc")||pageIndex.equals("listing_public_price_desc");
        boolean yearOrderIndex=pageIndex.equals("listing_public_year_desc"),mileageOrderIndex=pageIndex.equals("listing_public_mileage_asc");
        if(yearOrderIndex&&(query.yearMin()!=null||query.yearMax()!=null))pageWhere+=" AND p.catalog_year_missing=FALSE";
        if(priceOrderIndex&&(query.priceMin()!=null||query.priceMax()!=null))pageWhere+=" AND p.catalog_price_missing=FALSE";
        if(mileageOrderIndex&&query.mileageMax()!=null)pageWhere+=" AND p.catalog_mileage_missing=FALSE";
        args.add(query.size());args.add(offset);
        // Keep every predicate and ordering value in the chosen compact index. The
        // MySQL executable comment is inert on H2; it prevents date-index full-row scans.
        String pageOrder=order;
        if(!priceOrderIndex)pageOrder=pageOrder.replace("p.catalog_price_missing","(p.price IS NULL)");
        if(!yearOrderIndex)pageOrder=pageOrder.replace("p.catalog_year_missing","(p.model_year IS NULL)");
        if(!mileageOrderIndex)pageOrder=pageOrder.replace("p.catalog_mileage_missing","(p.mileage_km IS NULL)");
        var ids=db.query("SELECT /*+ MAX_EXECUTION_TIME(3000) */ p.id"+catalogFrom(pageIndex)+pageWhere+" ORDER BY "+pageOrder+"p.created_at DESC,p.id DESC LIMIT ? OFFSET ?",(r,n)->r.getString(1),args.toArray());
        if(ids.isEmpty())return new PublicPage(List.of(),count,query.page(),query.size());
        var rows=db.query("SELECT /*+ MAX_EXECUTION_TIME(3000) */ p.id,p.title,p.price,p.currency,p.image_url,p.make,p.model,p.model_year,p.mileage_km,p.fuel_type,p.transmission,p.location,p.drive_type,p.video_url,p.price_type FROM public_listing p WHERE p.publication_state='PUBLISHED' AND p.id IN ("+String.join(",",Collections.nCopies(ids.size(),"?"))+")",
            (r,n)->new PublicItem(r.getString("id"),r.getString("title"),r.getBigDecimal("price")==null?null:r.getBigDecimal("price").toPlainString(),r.getString("currency"),r.getString("image_url"),"published",
                r.getString("make"),r.getString("model"),r.getObject("model_year",Integer.class),r.getObject("mileage_km",Long.class),r.getString("fuel_type"),r.getString("transmission"),r.getString("location"),r.getString("drive_type"),r.getString("video_url"),r.getString("price_type")),ids.toArray());
        var byId=new HashMap<String,PublicItem>();for(var row:rows)byId.put(row.id(),row);
        return new PublicPage(ids.stream().map(byId::get).filter(Objects::nonNull).toList(),count,query.page(),query.size());
    }
    private static String catalogFrom(String index){return " FROM public_listing p /*!80000 FORCE INDEX ("+index+") */";}
    private static boolean catalogPlainFilters(CatalogQuery q){
        return q.q().isEmpty()&&q.fuelType().isEmpty()&&q.transmission().isEmpty()&&q.location().isEmpty()&&q.driveType().isEmpty()&&!q.hasVideo();
    }
    private static String catalogCountIndex(CatalogQuery q){
        boolean makeModel=!q.make().isEmpty()||!q.model().isEmpty(),year=q.yearMin()!=null||q.yearMax()!=null;
        boolean price=!q.currency().isEmpty()||q.priceMin()!=null||q.priceMax()!=null,mileage=q.mileageMax()!=null;
        if(!catalogPlainFilters(q))return "listing_public_catalog_scan";
        if(!q.source().isEmpty())return !makeModel&&!year&&!price&&!mileage?"listing_public_source_classification":"listing_public_catalog_scan";
        if(!price&&!mileage)return makeModel?"listing_public_make_model_year":year?"listing_public_year_desc":"listing_publication_created";
        if(!makeModel&&!year){
            if(price&&!mileage)return "listing_public_price_asc";
            if(mileage&&!price)return "listing_public_mileage_asc";
        }
        return "listing_public_catalog_scan";
    }
    private static String catalogPageIndex(CatalogQuery q,String countIndex){
        return switch(q.sort()){
            case "priceAsc","priceDesc"->countIndex.equals("listing_public_price_asc")?"listing_public_price_"+(q.sort().equals("priceAsc")?"asc":"desc"):"listing_public_catalog_scan";
            case "yearDesc"->countIndex.equals("listing_publication_created")?"listing_public_year_desc":Set.of("listing_public_make_model_year","listing_public_year_desc","listing_public_catalog_scan").contains(countIndex)?countIndex:"listing_public_catalog_scan";
            case "mileageAsc"->countIndex.equals("listing_publication_created")?"listing_public_mileage_asc":Set.of("listing_public_mileage_asc","listing_public_catalog_scan").contains(countIndex)?countIndex:"listing_public_catalog_scan";
            default->countIndex;
        };
    }
    PublicSitemapPage sitemap(int page,int size){
        if(page<0||page>50_000||size<1||size>1_000)throw new ApiProblem(400,"INVALID_REQUEST","Invalid sitemap page.");
        long total=Objects.requireNonNull(db.queryForObject("SELECT COUNT(*) FROM public_listing WHERE publication_state='PUBLISHED'",Long.class));
        long offset=(long)page*size;
        var items=db.query("SELECT id,updated_at FROM public_listing WHERE publication_state='PUBLISHED' ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",
            (r,n)->new PublicSitemapItem(r.getString("id"),r.getTimestamp("updated_at").toInstant().toString()),size,offset);
        return new PublicSitemapPage(items,total,page,size);
    }
    CatalogOptions catalogOptions(){
        // Including the constant publication key in GROUP BY enables loose index-group scans in MySQL.
        var rows=db.queryForList("SELECT make,model FROM public_listing WHERE publication_state='PUBLISHED' AND make<>'' GROUP BY publication_state,make,model ORDER BY make,model LIMIT 5001");
        Map<String,Map<String,String>> grouped=new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for(var row:rows.subList(0,Math.min(5000,rows.size()))){
            String make=Objects.toString(row.get("make"),"").trim(),model=Objects.toString(row.get("model"),"").trim();if(make.isEmpty())continue;
            var models=grouped.computeIfAbsent(make,ignored->new TreeMap<>(String.CASE_INSENSITIVE_ORDER));if(!model.isEmpty())models.putIfAbsent(model,model);
        }
        var makes=grouped.entrySet().stream().map(entry->new SourceInventoryService.MakeOptions(entry.getKey(),List.copyOf(entry.getValue().values()))).toList();
        List<List<String>> choices=new ArrayList<>();boolean truncated=rows.size()>5000;
        List<String> prefix=new ArrayList<>();
        for(String column:List.of("currency","fuel_type","transmission","location","drive_type")){
            if(column.equals("location")||column.equals("drive_type")){
                int limit=column.equals("location")?5000:200;
                var values=db.queryForList("SELECT "+column+" FROM public_listing WHERE publication_state='PUBLISHED' AND "+column+" IS NOT NULL AND "+column+"<>'' GROUP BY publication_state,"+column+" ORDER BY "+column+" LIMIT "+(limit+1),String.class);
                truncated|=values.size()>limit;choices.add(List.copyOf(values.subList(0,Math.min(limit,values.size()))));continue;
            }
            prefix.add(column);String columns=String.join(",",prefix);
            // Grouping the covering index's leading fields avoids clustered row reads, while the outer
            // DISTINCT retains each facet's original semantics even when preceding fields vary.
            var values=db.queryForList("SELECT DISTINCT f."+column+" AS option_value FROM (SELECT "+columns+" FROM public_listing WHERE publication_state='PUBLISHED' GROUP BY publication_state,"+columns+") f WHERE f."+column+" IS NOT NULL AND f."+column+"<>'' ORDER BY option_value LIMIT 201",String.class);
            truncated|=values.size()>200;choices.add(List.copyOf(values.subList(0,Math.min(200,values.size()))));
        }
        var sources=db.queryForList("SELECT catalog_source FROM public_listing WHERE publication_state='PUBLISHED' GROUP BY publication_state,catalog_source ORDER BY catalog_source LIMIT 201",String.class);
        truncated|=sources.size()>200;
        return new CatalogOptions(makes,choices.get(0),choices.get(1),choices.get(2),choices.get(3),List.copyOf(sources.subList(0,Math.min(200,sources.size()))),truncated,choices.get(4));
    }
    PublicDetail detail(String id) {
        Listing v=get(id);
        if(!v.status().equals("PUBLISHED"))throw new ApiProblem(404,"NOT_FOUND","Vehicle not found.");
        return new PublicDetail(v.id(),v.title(),v.make(),v.model(),v.year(),v.price(),v.currency(),v.mileageKm(),v.fuelType(),v.transmission(),v.location(),v.description(),v.imageUrl(),"published",v.driveType(),v.videoUrl(),v.imageUrls(),v.specifications(),v.pricing(),v.priceType(),v.updatedAt(),VehicleDetails.quote(v.pricing(),v.price(),v.currency()));
    }
    private void audit(String actor,String action,String id,long revision) {
        db.update("INSERT INTO audit_log(id,actor,action,entity_id,entity_revision) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,action,id,revision);
    }
    private static Listing map(ResultSet r,int n)throws SQLException {
        BigDecimal price=r.getBigDecimal("price");
        return new Listing(r.getString("id"),r.getString("title"),r.getString("make"),r.getString("model"),r.getObject("model_year",Integer.class),
            price==null?null:price.toPlainString(),r.getString("currency"),r.getObject("mileage_km",Long.class),r.getString("fuel_type"),r.getString("transmission"),r.getString("location"),text(r.getString("description")),r.getString("image_url"),r.getString("publication_state"),r.getLong("revision"),r.getString("drive_type"),r.getString("video_url"),ImageGallery.read(r.getString("image_urls"),r.getString("image_url")),VehicleDetails.read(r.getString("specifications_json"),VehicleDetails.Specifications.class),VehicleDetails.read(r.getString("pricing_json"),VehicleDetails.Pricing.class),r.getString("price_type"),r.getTimestamp("updated_at").toInstant().toString());
    }
    private void saveDetails(String id,VehicleDetails.Specifications specifications,VehicleDetails.Pricing pricing,String priceType,String currency){
        String type=VehicleDetails.type(priceType);
        db.update("UPDATE public_listing SET specifications_json=?,pricing_json=?,price_type=? WHERE id=?",VehicleDetails.encode(VehicleDetails.normalize(specifications)),VehicleDetails.encode(VehicleDetails.normalize(pricing,currency,type)),type,id);
    }
    private void saveGallery(String id,List<String> images){
        db.update("UPDATE public_listing SET image_url=?,image_urls=? WHERE id=?",images.isEmpty()?null:images.getFirst(),ImageGallery.encode(images),id);
        db.update("DELETE FROM listing_media WHERE listing_id=?",id);
        for(String url:images){String mediaId=ImageGallery.mediaId(url);if(mediaId==null)continue;
            if(db.queryForObject("SELECT COUNT(*) FROM media_asset WHERE id=?",Long.class,mediaId)!=1)throw invalid("Uploaded photo not found.");
            db.update("INSERT INTO listing_media(listing_id,media_id) VALUES(?,?)",id,mediaId);
        }
    }
    static void validate(Input i) {
        validate(i,i==null?null:i.priceType());
    }
    private static void validate(Input i,String effectivePriceType) {
        if(i==null||i.title()==null||i.title().isBlank()||i.title().length()>200)throw invalid("Title is required and must be at most 200 characters.");
        limit(i.make(),80);limit(i.model(),80);limit(i.fuelType(),40);limit(i.transmission(),40);limit(i.location(),120);limit(i.description(),10000);limit(i.driveType(),40);
        if(i.year()!=null&&(i.year()<1900||i.year()>2100))throw invalid("Year must be between 1900 and 2100.");
        if(i.mileageKm()!=null&&(i.mileageKm()<0||i.mileageKm()>Integer.MAX_VALUE))throw invalid("Invalid mileage.");
        if(i.price()!=null&&!i.price().matches("(0|[1-9][0-9]{0,11})(\\.[0-9]{1,2})?"))throw invalid("Price must be a non-negative decimal with at most two fractional digits.");
        if(i.currency()!=null&&!i.currency().matches("[A-Z]{3}"))throw invalid("Currency must be a three-letter uppercase code.");
        if(i.price()!=null&&i.currency()==null)throw invalid("Currency is required with price.");
        if(i.imageUrl()!=null)ImageGallery.validate(i.imageUrl());
        if(i.imageUrls()!=null)ImageGallery.normalize(i.imageUrls());
        VehicleDetails.normalize(i.specifications());VehicleDetails.normalize(i.pricing(),i.currency(),VehicleDetails.type(effectivePriceType));
        String video=optionalText(i.videoUrl());
        if(video!=null){
            try{
                URI uri=URI.create(video);String scheme=uri.getScheme(),path=uri.getPath();
                if(video.length()>2048||scheme==null||!Set.of("http","https").contains(scheme.toLowerCase(Locale.ROOT))||uri.getHost()==null||uri.getUserInfo()!=null
                    ||path==null||!path.toLowerCase(Locale.ROOT).matches(".*\\.(mp4|webm)$"))throw invalid("Video URL must be a direct HTTP(S) MP4 or WebM URL without credentials.");
            }catch(IllegalArgumentException ex){throw invalid("Invalid video URL.");}
        }
    }
    private static BigDecimal decimal(String price){return price==null?null:new BigDecimal(price);}
    private static String text(String text){return text==null?"":text;}
    private static String optionalText(String value){return value==null||value.isBlank()?null:value.trim();}
    private static void limit(String text,int size){if(text!=null&&text.length()>size)throw invalid("Text field is too long.");}
    private static void requireRevision(Long revision){if(revision==null||revision<1)throw invalid("A positive revision is required.");}
    private static void conflictIfEmpty(int changed){if(changed!=1)throw conflict();}
    private static ApiProblem conflict(){return new ApiProblem(409,"REVISION_CONFLICT","Vehicle changed. Reload before saving.");}
    private static ApiProblem transitionError(){return new ApiProblem(409,"INVALID_TRANSITION","This action is not valid for the current status.");}
    private static ApiProblem invalid(String message){return new ApiProblem(400,"VALIDATION_ERROR",message);}
}
