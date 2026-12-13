import {readFile,stat} from "node:fs/promises";
import {Reader,type CityResponse} from "mmdb-lib";

let reader:Reader<CityResponse>|undefined,modified=0,nextCheck=0;
let loading:Promise<void>|undefined;
async function refresh(file:string){
 const info=await stat(file);
 if(info.mtimeMs!==modified){
  reader=new Reader<CityResponse>(await readFile(file));
  modified=info.mtimeMs;
 }
}

// Only the address supplied by the trusted edge is used. Never log or return it.
export async function visitorGeo(ip:string){
 const file=process.env.AUTO1_CITY_MMDB;
 if(!file||!ip)return {};
 try{
  if(Date.now()>=nextCheck&&!loading){
   nextCheck=Date.now()+300000;
   loading=refresh(file).catch(()=>{console.warn("City database unavailable");}).finally(()=>{loading=undefined});
  }
  await loading;
  const record=reader?.get(ip);
  const country=record?.country?.iso_code||"";
  const city=(record?.city?.names?.en||"").replace(/\s*\([^()]*\)\s*$/,"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/['’]/g,"").trim();
  return {...(/^[A-Z]{2}$/.test(country)?{country}:{}),...(/^[A-Za-zა-ჰА-Яа-я .-]{1,64}$/.test(city)?{city}:{})};
 }catch{return {};}
}
