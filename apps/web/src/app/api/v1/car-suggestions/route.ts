import {getCatalog,safeImage} from "../../../../lib/catalog";
import {parseFilters} from "../../../../lib/catalogFilters";

export async function GET(request:Request) {
  const params=new URL(request.url).searchParams;
  const {filters,error}=parseFilters({q:params.get("q")??""});
  if(error || params.getAll("q").length>1)return new Response(null,{status:400});
  const catalog=await getCatalog(filters);
  if(!catalog)return new Response(null,{status:503});
  const items=catalog.items.slice(0,4).map(({id,title,imageUrl,matchedVin})=>({id,title,matchedVin,imageUrl:safeImage(imageUrl)}));
  return Response.json({items,total:catalog.total},{headers:{
    "Cache-Control":"public, max-age=20, s-maxage=45",
    "X-Robots-Tag":"noindex",
  }});
}
