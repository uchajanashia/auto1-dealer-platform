// Local fixture server only. No forwarding, analytics writes or outbound messaging.
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {moduleUrl} from "../apps/web/test/loadTypescript.mjs";
const {directory}=await import(moduleUrl(new URL("../apps/web/src/lib/modelDirectory.ts",import.meta.url)));
const makes=[...new Set(directory.map(x=>x.make))].map(name=>({name,models:directory.filter(m=>m.make===name).map(m=>m.model)}));
import sharp from "sharp";
const pictures=await Promise.all(["toyota-4runner-2027","sedan-or-suv","trim-levels","used-ev-battery","electric-or-hybrid","electric-porsche-718","us-car-import-cost","toyota-mirai-2027"].map(name=>sharp(readFileSync(new URL("../apps/web/public/assets/journal/"+name+".webp",import.meta.url))).jpeg().toBuffer()));
const autos=directory.flatMap(({make,model,group},i)=>Array.from({length:4},(_,k)=>{
 const n=i*4+k,id="30000000-0000-4000-8000-"+String(n).padStart(12,"0"),imageUrl="/api/v1/media/"+id;
 return {id,make,model,title:"DEMO · "+(2024-k)+" "+make+" "+model,year:2024-k,price:null,currency:null,
 status:"published",mileageKm:24000+n*135,fuelType:group==="ev"?"Electric":"Gasoline",transmission:"Automatic",
 driveType:"AWD",location:"GA",description:"Local preview",imageUrl,imageUrls:[imageUrl]};
}));
createServer((req,res)=>{
 const {pathname,searchParams:q}=new URL(req.url,"http://localhost");
 const send=x=>{res.setHeader("Content-Type","application/json");res.end(JSON.stringify(x));};
 const part=pathname.split("/").pop();
 if(pathname.startsWith("/api/v1/media/")&&autos.some(a=>a.id===part)){
  const name=pictures[Number(part.slice(-12))%pictures.length];res.setHeader("Content-Type","image/jpeg");
  return res.end(name);
 }
 if(pathname==="/api/v1/catalog/filter-options")return send({makes,currencies:["USD"],fuelTypes:["Gasoline","Electric"],transmissions:["Automatic"],driveTypes:["AWD"],locations:["GA"],sources:[],truncated:false});
 if(pathname==="/api/v1/catalog/popular-models")return send([0,5,9,30,20,37,18,23,33,48].map(i=>({make:directory[i].make,model:directory[i].model})));
 if(pathname==="/api/v1/catalog"){
  const selected=autos.filter(a=>(!q.has("make")||q.get("make")===a.make)&&(!q.has("model")||q.get("model")===a.model)&&(!q.has("electric")||a.fuelType==="Electric")&&a.year>=Number(q.get("yearMin")||0)&&a.year<=Number(q.get("yearMax")||2100));
  const page=Number(q.get("page"))||0;
  return send({items:selected.slice(page*24,page*24+24),page,size:24,total:selected.length});
 }
 if(pathname==="/api/v1/catalog/sitemap")return send({items:[],total:0,page:0,size:1});
 const item=autos.find(a=>a.id===part);if(item)return send(item);
 res.writeHead(404);res.end();
}).listen(3248,"127.0.0.1");
