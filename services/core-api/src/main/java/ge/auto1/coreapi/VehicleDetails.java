package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.*;
import java.util.*;

final class VehicleDetails {
    private static final ObjectMapper JSON=new ObjectMapper();
    static final Set<String> PRICE_TYPES=Set.of("UNKNOWN","FIXED","BUY_NOW","CURRENT_BID","ESTIMATE");
    record Specifications(String vin,String engine,String engineDisplacement,String exteriorColor,String interiorColor,String condition,String conditionGrade,Integer cylinders,Integer doors,String driveType,List<String> features){}
    record Pricing(String sourcePrice,String currency,String markupFixed,String markupPercent,String inlandTransport,String oceanTransport,String insurance,String customs,String otherFees,Boolean confirmed,String route,String notes){}
    record Quote(String base,String markup,String transport,String knownSubtotal,String total,String currency,boolean confirmed,List<String> missing){}
    static Specifications normalize(Specifications s){
        if(s==null)return null;
        String vin=optional(s.vin(),32);if(vin!=null){vin=vin.toUpperCase(Locale.ROOT);if(!vin.matches("[A-HJ-NPR-Z0-9]{11,17}"))throw invalid("VIN must contain 11–17 valid VIN characters.");}
        if(s.cylinders()!=null&&(s.cylinders()<1||s.cylinders()>24))throw invalid("Invalid cylinder count.");
        if(s.doors()!=null&&(s.doors()<1||s.doors()>10))throw invalid("Invalid door count.");
        var features=s.features()==null?List.<String>of():s.features();if(features.size()>60)throw invalid("Too many equipment items.");
        var clean=new LinkedHashSet<String>();for(String f:features){String value=optional(f,120);if(value!=null)clean.add(value);}
        return new Specifications(vin,optional(s.engine(),160),optional(s.engineDisplacement(),60),optional(s.exteriorColor(),80),optional(s.interiorColor(),80),optional(s.condition(),500),optional(s.conditionGrade(),40),s.cylinders(),s.doors(),optional(s.driveType(),40),List.copyOf(clean));
    }
    static Pricing normalize(Pricing p,String listingCurrency,String priceType){
        if(p==null)return null;
        String currency=optional(p.currency(),3);if(currency!=null&&!currency.matches("[A-Z]{3}"))throw invalid("Pricing currency must be uppercase ISO code.");
        if(currency!=null&&listingCurrency!=null&&!currency.equals(listingCurrency))throw invalid("Pricing and listing currencies must match. No implicit conversion is performed.");
        String source=money(p.sourcePrice()),fixed=money(p.markupFixed()),percent=money(p.markupPercent()),inland=money(p.inlandTransport()),ocean=money(p.oceanTransport()),insurance=money(p.insurance()),customs=money(p.customs()),other=money(p.otherFees());
        if(percent!=null&&new BigDecimal(percent).compareTo(new BigDecimal("100"))>0)throw invalid("Markup percentage must be between 0 and 100.");
        if(Arrays.asList(source,fixed,percent,inland,ocean,insurance,customs,other).stream().anyMatch(Objects::nonNull)&&currency==null)throw invalid("Pricing currency is required.");
        Pricing result=new Pricing(source,currency,fixed,percent,inland,ocean,insurance,customs,other,Boolean.TRUE.equals(p.confirmed()),optional(p.route(),200),optional(p.notes(),1000));
        if(Boolean.TRUE.equals(result.confirmed())&&(Set.of("UNKNOWN","CURRENT_BID","ESTIMATE").contains(priceType)||quote(result,null,currency).total()==null))throw invalid("A confirmed calculation requires all costs and a fixed purchase price.");
        return result;
    }
    static Quote quote(Pricing p,String fallback,String fallbackCurrency){
        if(p==null)p=new Pricing(null,null,null,null,null,null,null,null,null,false,null,null);
        String base=p.sourcePrice()!=null?p.sourcePrice():fallback,currency=p.currency()!=null?p.currency():fallbackCurrency;
        List<String> missing=new ArrayList<>();if(base==null)missing.add("base");
        if(p.markupFixed()==null&&p.markupPercent()==null)missing.add("markup");
        if(p.inlandTransport()==null)missing.add("inlandTransport");if(p.oceanTransport()==null)missing.add("oceanTransport");if(p.insurance()==null)missing.add("insurance");if(p.customs()==null)missing.add("customs");if(p.otherFees()==null)missing.add("otherFees");
        BigDecimal amount=amount(base),markup=amount(p.markupFixed()).add(amount.multiply(amount(p.markupPercent())).divide(new BigDecimal("100"),2,RoundingMode.HALF_UP));
        BigDecimal transport=amount(p.inlandTransport()).add(amount(p.oceanTransport()));
        BigDecimal subtotal=amount.add(markup).add(transport).add(amount(p.insurance())).add(amount(p.customs())).add(amount(p.otherFees()));
        return new Quote(base,format(markup),format(transport),base==null?null:format(subtotal),missing.isEmpty()?format(subtotal):null,currency,Boolean.TRUE.equals(p.confirmed())&&missing.isEmpty(),List.copyOf(missing));
    }
    static String type(String value){if(value==null)return "UNKNOWN";if(!PRICE_TYPES.contains(value))throw invalid("Unknown price type.");return value;}
    static String encode(Object value){if(value==null)return null;try{return JSON.writeValueAsString(value);}catch(Exception e){throw invalid("Invalid vehicle details.");}}
    static <T>T read(String value,Class<T> type){if(value==null||value.isBlank())return null;try{var node=JSON.readTree(value);if(node.isTextual())node=JSON.readTree(node.asText());return JSON.treeToValue(node,type);}catch(Exception e){throw new IllegalStateException("Stored vehicle details cannot be read",e);}}
    private static String optional(String value,int max){if(value==null||value.isBlank())return null;String clean=value.trim();if(clean.length()>max||clean.indexOf('\0')>=0)throw invalid("Vehicle detail is too long or invalid.");return clean;}
    private static String money(String value){String clean=optional(value,15);if(clean==null)return null;if(!clean.matches("(0|[1-9][0-9]{0,11})(\\.[0-9]{1,2})?"))throw invalid("Costs must be non-negative decimal amounts with at most two decimals.");return format(new BigDecimal(clean));}
    private static BigDecimal amount(String value){return value==null?BigDecimal.ZERO:new BigDecimal(value);}
    private static String format(BigDecimal value){return value.setScale(2,RoundingMode.HALF_UP).toPlainString();}
    private static ApiProblem invalid(String message){return new ApiProblem(400,"VALIDATION_ERROR",message);}
}
