import {decodeSearch} from "../../../../lib/saved";
import {catalogApiQuery} from "../../../../lib/catalogFilters";
import {isLocale} from "../../../../lib/locale";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex"};
const key=process.env.AUTO1_ALERTS_KEY??"";
async function relay(data?:object){
 if(key.length<32)return Response.json({enabled:false},{status:data?503:200,headers});
 try{
  const r=await fetch("http://127.0.0.1:39481/subscriptions",{method:data?"POST":"GET",
    headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},redirect:"error",cache:"no-store",
    body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(3000)});
  if(!r.ok)return new Response(null,{status:r.status,headers});
  if(data)return new Response(null,{status:204,headers});
  const {enabled,publicKey}=await r.json();
  return Response.json({enabled:enabled===true,publicKey},{headers});
 }catch{return Response.json({enabled:false},{status:503,headers});}
}
export async function GET(){return relay();}
const windows=new Map<string,{expires:number;requests:number}>();
function admit(request:Request){
 const ip=request.headers.get("x-forwarded-for")?.split(",")[0]?.slice(0,64)??"local";
 const now=Date.now();
 const count=windows.get(ip);
 if(count&&count.expires>now)return ++count.requests<=30;
 if(windows.size>=2048){
  for(const [key,value] of windows)if(value.expires<=now)windows.delete(key);
  if(windows.size>=2048)return false;
 }
 windows.set(ip,{requests:1,expires:now+60000});return true;
}
export async function POST(request:Request){
 const origin=request.headers.get("origin"),host=request.headers.get("host");
 if(!origin||!host||![process.env.AUTO1_PUBLIC_SITE_URL??"https://auto1.ge","http://localhost:"+host.split(":")[1],"http://127.0.0.1:"+host.split(":")[1]].includes(origin)
    ||new URL(origin).host!==host||request.headers.get("content-type")!=="application/json")return new Response(null,{status:403});
 if(!admit(request))return new Response(null,{status:429,headers:{"Retry-After":"60"}});
 const length=Number(request.headers.get("content-length"));
 if(!length||length>16384)return new Response(null,{status:413});
 try{
  const {locale,searches,subscription}=await request.json();
  if(!isLocale(locale)||!Array.isArray(searches)||searches.length>10)throw Error();
  const rules=searches.map(url=>{
    const s=decodeSearch(url);if(!s)throw Error();
    return catalogApiQuery({...s.filters,sort:"newest"},s.path==="/electric");
  });
  return relay({locale,rules,subscription});
 }catch{return new Response(null,{status:400});}
}
