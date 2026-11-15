package ge.auto1.coreapi;

import java.math.BigDecimal;
import java.util.*;

/** Additional dealer conditions. SQL is shared by preview and the locked execution check. */
record AutomationConditions(BigDecimal priceMin,BigDecimal priceMax,String currency,Long mileageMin,Long mileageMax,
    String fuel,String transmission,String location,List<String> vins,List<String> excludedVins,List<String> sourceIds,List<String> excludedSourceIds) {
    static AutomationConditions empty(){return new AutomationConditions(null,null,"",null,null,"","","",List.of(),List.of(),List.of(),List.of());}
    static AutomationConditions normalize(AutomationConditions c){
        if(c==null)return empty();
        if(c.priceMin()!=null&&(c.priceMin().signum()<0||c.priceMin().compareTo(new BigDecimal("999999999999.99"))>0||c.priceMin().scale()>2)
            ||c.priceMax()!=null&&(c.priceMax().signum()<0||c.priceMax().compareTo(new BigDecimal("999999999999.99"))>0||c.priceMax().scale()>2)
            ||c.priceMin()!=null&&c.priceMax()!=null&&c.priceMin().compareTo(c.priceMax())>0
            ||c.mileageMin()!=null&&c.mileageMin()<0||c.mileageMax()!=null&&c.mileageMax()<0
            ||c.mileageMin()!=null&&c.mileageMax()!=null&&c.mileageMin()>c.mileageMax())throw invalid();
        String currency=text(c.currency(),3);
        if(!currency.isEmpty()&&!Set.of("USD","EUR","GEL").contains(currency))throw invalid();
        if((c.priceMin()!=null||c.priceMax()!=null)&&currency.isEmpty())throw invalid();
        return new AutomationConditions(c.priceMin(),c.priceMax(),currency,c.mileageMin(),c.mileageMax(),text(c.fuel(),80),text(c.transmission(),80),text(c.location(),200),values(c.vins(),false),values(c.excludedVins(),false),values(c.sourceIds(),true),values(c.excludedSourceIds(),true));
    }
    boolean hasPositive(){return priceMin!=null||priceMax!=null||!currency.isEmpty()||mileageMin!=null||mileageMax!=null||!fuel.isEmpty()||!transmission.isEmpty()||!location.isEmpty()||!vins.isEmpty()||!sourceIds.isEmpty();}
    String sql(List<Object> args){
        StringBuilder sql=new StringBuilder(" AND s.automation_ready=TRUE");
        range(sql,args,"s.automation_price",priceMin,priceMax);range(sql,args,"s.automation_mileage",mileageMin,mileageMax);
        equal(sql,args,"s.automation_currency",currency);equal(sql,args,"s.automation_fuel",fuel);equal(sql,args,"s.automation_transmission",transmission);equal(sql,args,"s.automation_location",location);
        in(sql,args,"s.automation_vin",vins,false);in(sql,args,"s.automation_vin",excludedVins,true);in(sql,args,"s.id",sourceIds,false);in(sql,args,"s.id",excludedSourceIds,true);
        return sql.toString();
    }
    private static void range(StringBuilder sql,List<Object> args,String col,Object min,Object max){if(min!=null){sql.append(" AND ").append(col).append(">=?");args.add(min);}if(max!=null){sql.append(" AND ").append(col).append("<=?");args.add(max);}}
    private static void equal(StringBuilder sql,List<Object> args,String col,String value){if(value!=null&&!value.isEmpty()){sql.append(" AND LOWER(").append(col).append(")=?");args.add(value.toLowerCase(Locale.ROOT));}}
    private static void in(StringBuilder sql,List<Object> args,String col,List<String> values,boolean except){if(values.isEmpty())return;sql.append(" AND ");if(except)sql.append("(").append(col).append(" IS NULL OR ");sql.append("LOWER(").append(col).append(except?") NOT IN (":") IN (").append(String.join(",",Collections.nCopies(values.size(),"?"))).append(")");if(except)sql.append(")");values.forEach(v->args.add(v.toLowerCase(Locale.ROOT)));}
    private static List<String> values(List<String> values,boolean ids){if(values==null)return List.of();if(values.size()>100)throw invalid();Set<String> result=new LinkedHashSet<>();for(String value:values){String v=text(value,80).toUpperCase(Locale.ROOT);if(v.isEmpty())throw invalid();if(ids){try{v=UUID.fromString(v).toString();}catch(Exception ex){throw invalid();}}else if(!v.matches("[A-Z0-9-]{1,80}"))throw invalid();result.add(v);}return List.copyOf(result);}
    private static String text(String value,int max){if(value==null)return "";if(value.length()>max||value.chars().anyMatch(Character::isISOControl))throw invalid();return value.trim();}
    private static ApiProblem invalid(){return new ApiProblem(400,"VALIDATION_ERROR","Check automation ranges, currency and vehicle identifiers.");}
}
