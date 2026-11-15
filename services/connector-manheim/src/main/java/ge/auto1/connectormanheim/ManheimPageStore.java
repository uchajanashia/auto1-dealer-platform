package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/** Called inside the importer's page transaction; memory and SQL parameters are page-bounded. */
final class ManheimPageStore {
    private record Previous(String id,long revision,JsonNode data) {}
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    ManheimPageStore(JdbcTemplate db,ObjectMapper mapper){this.db=db;this.mapper=mapper;}

    long store(String account,Collection<ManheimClient.Vehicle> vehicles){
        if(vehicles.isEmpty())return 0;
        if(vehicles.size()>500)throw new ConnectorProblem(500,"IMPORT_FAILED");
        Map<String,ManheimClient.Vehicle> unique=new LinkedHashMap<>();
        for(var vehicle:vehicles)unique.putIfAbsent(vehicle.externalListingId(),vehicle);
        String slots=String.join(",",Collections.nCopies(unique.size(),"?"));
        List<Object> parameters=new ArrayList<>();parameters.add(account);parameters.addAll(unique.keySet());
        Map<String,Previous> previous=new HashMap<>();
        db.query("SELECT id,external_listing_id,revision,normalized_data FROM source_listing WHERE account_scope=? AND external_listing_id IN ("+slots+")",
            row->{previous.put(row.getString("external_listing_id"),new Previous(row.getString("id"),row.getLong("revision"),json(row.getString("normalized_data"))));},parameters.toArray());
        List<Object[]> inserts=new ArrayList<>(),updates=new ArrayList<>(),changes=new ArrayList<>();
        List<Object> unchanged=new ArrayList<>();
        // Keep the source-change order identical to the upstream page, including mixed inserts/updates.
        for(var vehicle:unique.values()){
            Previous old=previous.get(vehicle.externalListingId());
            com.fasterxml.jackson.databind.node.ObjectNode data=mapper.valueToTree(vehicle);
            // A failed album lookup must not erase an album already imported successfully.
            if(vehicle.imageUrls()==null&&old!=null&&old.data().path("imageUrls").isArray()){
                LinkedHashSet<String> images=new LinkedHashSet<>();
                if(vehicle.imageUrl()!=null)images.add(vehicle.imageUrl());
                for(JsonNode image:old.data().path("imageUrls"))if(images.size()<20)images.add(image.asText());
                data.set("imageUrls",mapper.valueToTree(images));
                if(!images.isEmpty())data.put("imageUrl",images.getFirst());
            }
            String payload=data.toString();
            // Parse both sides identically: valueToTree retains LongNode while JDBC JSON may use IntNode.
            JsonNode normalized=json(payload);
            if(old!=null&&old.data().equals(normalized)){unchanged.add(old.id());continue;}
            String id=old==null?UUID.randomUUID().toString():old.id();
            long revision=old==null?1:old.revision()+1;
            if(old==null)inserts.add(new Object[]{id,account,vehicle.externalListingId(),revision,payload});
            else updates.add(new Object[]{revision,payload,id});
            changes.add(new Object[]{UUID.randomUUID().toString(),id,revision,payload});
        }
        if(!inserts.isEmpty())db.batchUpdate("INSERT INTO source_listing(id,account_scope,external_listing_id,revision,source_state,normalized_data,observed_at) VALUES(?,?,?,?,'ACTIVE',?,CURRENT_TIMESTAMP(6))",inserts);
        if(!updates.isEmpty())db.batchUpdate("UPDATE source_listing SET revision=?,normalized_data=?,observed_at=CURRENT_TIMESTAMP(6) WHERE id=?",updates);
        if(!unchanged.isEmpty())db.update("UPDATE source_listing SET observed_at=CURRENT_TIMESTAMP(6) WHERE id IN ("+String.join(",",Collections.nCopies(unchanged.size(),"?"))+")",unchanged.toArray());
        if(!changes.isEmpty())db.batchUpdate("INSERT INTO source_change(event_id,source_id,revision,normalized_data) VALUES(?,?,?,?)",changes);
        return changes.size();
    }
    private JsonNode json(String value){
        try{JsonNode node=mapper.readTree(value);return node.isTextual()?mapper.readTree(node.asText()):node;}
        catch(Exception failure){throw new ConnectorProblem(500,"DATA_ENCODING_FAILED");}
    }
}
