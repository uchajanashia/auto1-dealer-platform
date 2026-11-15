package ge.auto1.coreapi;

import java.math.BigDecimal;
import java.util.Set;

/** Public query only; publication state is never supplied by a caller. */
record CatalogQuery(Integer page,Integer size,String q,String make,String model,Integer yearMin,Integer yearMax,
    String priceMin,String priceMax,String currency,Long mileageMax,String fuelType,String transmission,String location,String source,String sort,String driveType,Boolean hasVideo) {
    CatalogQuery(Integer page,Integer size,String q,String make,String model,Integer yearMin,Integer yearMax,
        String priceMin,String priceMax,String currency,Long mileageMax,String fuelType,String transmission,String location,String source,String sort){
        this(page,size,q,make,model,yearMin,yearMax,priceMin,priceMax,currency,mileageMax,fuelType,transmission,location,source,sort,null,null);
    }
    CatalogQuery(Integer page,Integer size,String q,String make,String model,Integer yearMin,Integer yearMax,
        String priceMin,String priceMax,String currency,Long mileageMax,String fuelType,String transmission,String location,String source,String sort,String driveType){
        this(page,size,q,make,model,yearMin,yearMax,priceMin,priceMax,currency,mileageMax,fuelType,transmission,location,source,sort,driveType,null);
    }
    CatalogQuery {
        page=page==null?0:page;size=size==null?24:size;
        q=text(q,120);make=text(make,80);model=text(model,80);fuelType=text(fuelType,40);transmission=text(transmission,40);location=text(location,120);driveType=text(driveType,40);
        currency=text(currency,3);source=text(source,32);sort=sort==null||sort.isBlank()?"newest":sort.trim();
        priceMin=price(priceMin);priceMax=price(priceMax);
        hasVideo=Boolean.TRUE.equals(hasVideo);
        if(page<0||page>100000||size<1||size>100||yearMin!=null&&(yearMin<1900||yearMin>2100)||yearMax!=null&&(yearMax<1900||yearMax>2100)
            ||yearMin!=null&&yearMax!=null&&yearMin>yearMax||mileageMax!=null&&(mileageMax<0||mileageMax>Integer.MAX_VALUE))throw invalid();
        if(!currency.isEmpty()&&!currency.matches("[A-Z]{3}")||!source.isEmpty()&&!Set.of("manual","manheim","copart","iaa").contains(source)
            ||!Set.of("newest","priceAsc","priceDesc","yearDesc","mileageAsc").contains(sort))throw invalid();
        if(priceMin!=null&&priceMax!=null&&new BigDecimal(priceMin).compareTo(new BigDecimal(priceMax))>0)throw invalid();
        if(currency.isEmpty()&&(priceMin!=null||priceMax!=null||sort.equals("priceAsc")||sort.equals("priceDesc")))
            throw new ApiProblem(400,"CURRENCY_REQUIRED","Choose a currency for price filtering or sorting.");
    }
    static CatalogQuery defaults(){return new CatalogQuery(null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null);}
    private static String text(String value,int max){String result=value==null?"":value.trim();if(result.length()>max)throw invalid();return result;}
    private static String price(String value){if(value==null||value.isBlank())return null;String result=value.trim();if(!result.matches("(0|[1-9][0-9]{0,11})(\\.[0-9]{1,2})?"))throw invalid();return result;}
    private static ApiProblem invalid(){return new ApiProblem(400,"VALIDATION_ERROR","Invalid public catalog filters or pagination.");}
}
