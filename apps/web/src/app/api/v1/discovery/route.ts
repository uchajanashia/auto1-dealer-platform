import {getCatalog} from "../../../../lib/catalog";
import {decodeSearch,type Search} from "../../../../lib/saved";

async function find(search:Search){
 const catalog=await getCatalog({...search.filters,sort:"newest"},search.path==="/electric");
 if(!catalog)return null;
 return catalog.items.slice(0,4).map(({id,title,imageUrl,mileageKm,year,fuelType})=>({id,title,imageUrl,mileageKm,year,fuelType}));
}
type Result=ReturnType<typeof find>;
const flights=new Map<string,Result>();
const results=new Map<string,{until:number;items:Awaited<Result>}>();
export async function GET(request:Request){
 const value=new URL(request.url).searchParams.get("search");
 const query=value&&decodeSearch(value);
 if(!query)return new Response(null,{status:400});
 const previous=results.get(query.href);
 let items=previous&&previous.until>Date.now()?previous.items:null;
 if(!items){
   let request=flights.get(query.href);
   if(!request){
    if(flights.size>=4)return new Response(null,{status:503,headers:{"Retry-After":"30"}});
    request=find(query).finally(()=>flights.delete(query.href));flights.set(query.href,request);
   }
   items=await request;
   if(!items)return new Response(null,{status:503});
   if(results.size>=128)results.delete(results.keys().next().value!);
   results.set(query.href,{items,until:Date.now()+60000});
 }
 return Response.json(items,{headers:{"Cache-Control":"private, max-age=30","X-Robots-Tag":"noindex"}});
}
