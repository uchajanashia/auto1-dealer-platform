package ge.auto1.coreapi;

import java.util.*;

/** One shared predicate for search, rule preview, selection and locked publication checks. */
final class VehicleFilters {
    record Group(List<String> makes,List<String> models,Integer yearMin,Integer yearMax) {}
    enum Target {
        SOURCE("s.search_make","s.search_model","s.inventory_year"),LISTING("make","model","model_year");
        final String make,model,year;
        Target(String make,String model,String year){this.make=make;this.model=model;this.year=year;}
    }
    private VehicleFilters() {}

    static List<Group> normalize(List<Group> groups) {
        if(groups==null)return List.of();
        if(groups.size()>10)throw invalid();
        List<Group> result=new ArrayList<>();
        for(Group group:groups){
            if(group==null)throw invalid();
            var makes=names(group.makes());var models=names(group.models());
            SourceInventoryService.validateFilters("","",group.yearMin(),group.yearMax());
            if(makes.isEmpty()&&models.isEmpty()&&group.yearMin()==null&&group.yearMax()==null)throw invalid();
            result.add(new Group(makes,models,group.yearMin(),group.yearMax()));
        }
        return List.copyOf(result);
    }
    static List<Group> legacy(String make,String model,Integer min,Integer max){
        make=make==null?"":make.trim();model=model==null?"":model.trim();
        SourceInventoryService.validateFilters(make,model,min,max);
        if(make.isEmpty()&&model.isEmpty()&&min==null&&max==null)return List.of();
        return normalize(List.of(new Group(make.isEmpty()?List.of():List.of(make),model.isEmpty()?List.of():List.of(model),min,max)));
    }
    private static List<String> names(List<String> values){
        if(values==null)return List.of();
        if(values.size()>50)throw invalid();
        Map<String,String> distinct=new LinkedHashMap<>();
        for(String raw:values){
            if(raw==null||raw.isBlank()||raw.length()>80||raw.chars().anyMatch(Character::isISOControl))throw invalid();
            String value=raw.trim();distinct.putIfAbsent(value.toLowerCase(Locale.ROOT),value);
        }
        return List.copyOf(distinct.values());
    }
    static String sql(List<Group> groups,List<Object> args){
        return sql(groups,args,Target.SOURCE);
    }
    static String sql(List<Group> groups,List<Object> args,Target target){
        if(groups.isEmpty())return "";
        List<String> alternatives=new ArrayList<>();
        for(Group group:groups){
            List<String> clauses=new ArrayList<>();
            clause(clauses,args,target.make,group.makes());clause(clauses,args,target.model,group.models());
            if(group.yearMin()!=null){clauses.add(target.year+">=?");args.add(group.yearMin());}
            if(group.yearMax()!=null){clauses.add(target.year+"<=?");args.add(group.yearMax());}
            alternatives.add("("+String.join(" AND ",clauses)+")");
        }
        return " AND ("+String.join(" OR ",alternatives)+")";
    }
    private static void clause(List<String> clauses,List<Object> args,String column,List<String> names){
        if(names.isEmpty())return;
        clauses.add("LOWER("+column+") IN ("+String.join(",",Collections.nCopies(names.size(),"?"))+")");
        names.forEach(value->args.add(value.toLowerCase(Locale.ROOT)));
    }
    static boolean matches(List<Group> groups,SourceInventoryService.Item item){
        return groups.isEmpty()||groups.stream().anyMatch(group->
            contains(group.makes(),item.make())&&contains(group.models(),item.model())
            &&(group.yearMin()==null||item.year()!=null&&item.year()>=group.yearMin())
            &&(group.yearMax()==null||item.year()!=null&&item.year()<=group.yearMax()));
    }
    private static boolean contains(List<String> values,String value){return values.isEmpty()||values.stream().anyMatch(candidate->candidate.equalsIgnoreCase(value));}
    private static ApiProblem invalid(){return new ApiProblem(400,"VALIDATION_ERROR","Use up to 10 nonempty filter groups, at most 50 makes or models per group, and valid year ranges.");}
}
