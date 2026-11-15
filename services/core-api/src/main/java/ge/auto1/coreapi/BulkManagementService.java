package ge.auto1.coreapi;

import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service @Profile({"database","infrastructure"})
class BulkManagementService {
    record Selection(String id,Long revision,Long managementRevision) {}
    record Input(String action,List<Selection> items) {}
    record Result(String id,boolean success,String code,String publicListingId) {}
    record Response(List<Result> results,long succeeded,long failed) {}
    private final SourceInventoryService inventory;
    private final ListingService listings;
    private final TransactionTemplate tx;
    BulkManagementService(SourceInventoryService inventory,ListingService listings,PlatformTransactionManager manager){this.inventory=inventory;this.listings=listings;tx=new TransactionTemplate(manager);}
    Response source(Input input,String actor){return execute(input,actor,true);}
    Response listings(Input input,String actor){return execute(input,actor,false);}
    private Response execute(Input input,String actor,boolean source){
        validate(input,source);List<Result> results=new ArrayList<>();
        for(Selection item:input.items()){
            try{
                String publicId=tx.execute(status->{
                    if(source){
                        inventory.lockManagement(item.id(),item.revision(),item.managementRevision());
                        if(input.action().equals("PUBLISH"))return inventory.publish(item.id(),item.revision(),actor).id();
                        return inventory.visibility(item.id(),item.revision(),item.managementRevision(),input.action().equals("EXCLUDE"),actor).publicListingId();
                    }
                    return listings.transition(item.id(),input.action().toLowerCase(Locale.ROOT),item.revision(),actor).id();
                });
                results.add(new Result(item.id(),true,"OK",publicId));
            }catch(ApiProblem problem){results.add(new Result(item.id(),false,problem.code,null));}
            catch(DataAccessException problem){results.add(new Result(item.id(),false,"DATA_UNAVAILABLE",null));}
        }
        long succeeded=results.stream().filter(Result::success).count();return new Response(results,succeeded,results.size()-succeeded);
    }
    private void validate(Input input,boolean source){
        if(input==null||input.action()==null||!(source?Set.of("PUBLISH","EXCLUDE","RESTORE"):Set.of("HIDE","DELETE")).contains(input.action())||input.items()==null||input.items().isEmpty()||input.items().size()>100)
            throw invalid();
        Set<String> ids=new HashSet<>();
        for(Selection item:input.items()){
            if(item==null||item.id()==null||!item.id().matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}")||!ids.add(item.id())||item.revision()==null||item.revision()<1||source&&(item.managementRevision()==null||item.managementRevision()<1))throw invalid();
        }
    }
    private ApiProblem invalid(){return new ApiProblem(400,"VALIDATION_ERROR","Select between one and 100 unique vehicles with current revisions and a supported action.");}
}
