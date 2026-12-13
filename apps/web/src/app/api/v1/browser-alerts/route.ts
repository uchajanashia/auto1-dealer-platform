import {request as httpRequest} from "node:http";
import {existsSync} from "node:fs";
import {decodeSearch} from "../../../../lib/saved";
import {catalogApiQuery} from "../../../../lib/catalogFilters";
import {isLocale} from "../../../../lib/locale";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex"};
const key=process.env.AUTO1_ALERTS_KEY??"";
// A private Unix socket uses filesystem permissions. TCP previews require a shared key.
function localRequest(socketPath:string,data?:object):Promise<Response>{
 return new Promise((resolve,reject)=>{
  const body=data?JSON.stringify(data):undefined;
  const req=httpRequest({socketPath,path:"/subscriptions",method:body?"POST":"GET",
    headers:body?{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}:{},
    signal:AbortSignal.timeout(3000)},res=>{
    let content="";
    res.setEncoding("utf8");
    res.on("data",chunk=>{content+=chunk;if(content.length>1024)res.destroy(new Error("Invalid reply"));});
    res.on("error",reject);
    res.on("end",()=>resolve(new Response(content||null,{status:res.statusCode??503})));
  });
  req.on("error",reject);
  req.end(body);
 });
}
async function relay(data?:object){
 const socketPath=process.env.AUTO1_ALERTS_SOCKET??"";
 const local=existsSync(socketPath);
 if(!local&&key.length<32)return Response.json({enabled:false},{status:data?503:200,headers});
 try{
  const r=local?await localRequest(socketPath,data):await fetch("http://127.0.0.1:39481/subscriptions",{method:data?"POST":"GET",
    headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},redirect:"error",cache:"no-store",
    body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(3000)});
  if(!r.ok)return new Response(null,{status:r.status,headers});
  if(data)return new Response(null,{status:204,headers});
  const {enabled,publicKey}=await r.json();
  return Response.json({enabled:enabled===true,publicKey},{headers});
 }catch{return Response.json({enabled:false},{status:503,headers});}
}
function isApp(request:Request){
 const host=request.headers.get("host");
 return host===new URL(process.env.AUTO1_PUBLIC_SITE_URL??"https://auto1.ge").host||/^(localhost|127\.0\.0\.1):\d+$/.test(host??"");
}
export async function GET(request:Request){return isApp(request)?relay():Response.json({enabled:false},{headers});}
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
 if(!isApp(request)||!origin||!host||![process.env.AUTO1_PUBLIC_SITE_URL??"https://auto1.ge","http://localhost:"+host.split(":")[1],"http://127.0.0.1:"+host.split(":")[1]].includes(origin)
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
  if(!subscription||typeof subscription.endpoint!=="string"||!subscription.keys)return new Response(null,{status:400});
  return relay({locale,rules,subscription:{endpoint:subscription.endpoint,keys:{auth:subscription.keys.auth,p256dh:subscription.keys.p256dh}}});
 }catch{return new Response(null,{status:400});}
}
