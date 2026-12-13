import {isLocale,localizedHref,type Locale} from "./locale";
import {catalogHref,defaultSort,parseFilters,type CatalogFilters,type CatalogPath} from "./catalogFilters";

export const recentKey="auto1-recent-searches-v1",savedKey="auto1-saved-v1";
export type Saved={href:string;label:string;at:number};
export type Search={filters:CatalogFilters;path:CatalogPath;href:string};
export function savedSearch(filters:CatalogFilters,path:CatalogPath):Search|null{
 if(filters.q||(!filters.make&&!filters.model&&path!=="/electric"&&!filters.yearMin&&!filters.priceMax&&!filters.fuelType))return null;
 if([filters.make,filters.model,filters.location,filters.fuelType,filters.driveType,filters.transmission].some(value=>/[\u0000-\u001f@<>]|[A-Za-z0-9]{17}|\d{7}/.test(value)))return null;
 const cleaned={...filters,page:"1",sort:defaultSort};
 return {filters:cleaned,path,href:catalogHref(cleaned,1,path)};
}
export function decodeSearch(href:string):Search|null{
 if(typeof href!=="string"||href.length>1500||!/^\/(search|electric)(\?|$)/.test(href))return null;
 const {pathname,searchParams}=new URL(href,"https://auto1.invalid");
 const path=pathname as CatalogPath;
 const {filters,error}=parseFilters(Object.fromEntries(searchParams),path);
 const value=error?null:savedSearch(filters,path);
 return value?.href===href?value:null;
}
export function labelOf({filters:f,path}:Search){
 return [[f.make,f.model].filter(Boolean).join(" ")||(path==="/electric"?"EV":"AUTO1"),f.yearMin||f.yearMax?[f.yearMin||"…",f.yearMax||"…"].join("–"):"",
   f.fuelType,f.driveType,f.transmission,f.location,f.priceMin||f.priceMax?(f.priceMin||"0")+"–"+(f.priceMax||"…")+" "+f.currency:"",
   f.mileageMax&&"≤ "+f.mileageMax+" km",f.rangeMin&&"≥ "+f.rangeMin+" km",f.batteryMin&&"≥ "+f.batteryMin+" kWh",f.hasVideo==="true"?"Video":""].filter(Boolean).join(" · ");
}
export const detailLink=(s:string)=>/^\/details\/[0-9a-f-]{36}$/i.test(s);
export function readSaved(key:string):Saved[]{
 try{
  const data:unknown=JSON.parse(localStorage.getItem(key)??"[]");
  if(!Array.isArray(data))return [];
  const valid=data.filter(x=>x&&typeof x.href==="string"&&typeof x.label==="string"&&Number.isSafeInteger(x.at)
    &&(key===savedKey&&detailLink(x.href)||decodeSearch(x.href))
    &&(key!==recentKey||Date.now()-x.at<30*86400000)).slice(0,key===savedKey?60:4);
  if(key===recentKey&&valid.length!==data.length)localStorage.setItem(key,JSON.stringify(valid));
  return valid;
 }catch{return [];}
}
const launchKey="auto1-app-filter-v1";
export function appFilter():{href:string;locale:Locale}|null{
 try{
  const pin=JSON.parse(localStorage.getItem(launchKey)??"null");
  if(!pin||!isLocale(pin.locale)||!decodeSearch(pin.href)||!readSaved(savedKey).some(row=>row.href===pin.href))return null;
  return {href:pin.href,locale:pin.locale};
 }catch{return null;}
}
export function appStart(){
 const pin=appFilter();
 return pin?localizedHref(pin.href,pin.locale):"/search";
}
export function chooseAppFilter(href:string,locale:Locale){
 try{
  if(!href)localStorage.removeItem(launchKey);
  else{
   if(!decodeSearch(href)||!readSaved(savedKey).some(row=>row.href===href))return false;
   localStorage.setItem(launchKey,JSON.stringify({href,locale}));
  }
  window.dispatchEvent(new Event("auto1-saved-changed"));
  return true;
 }catch{return false;}
}
export function writeSaved(key:string,items:Saved[]){
 try{if(items.length)localStorage.setItem(key,JSON.stringify(items));else localStorage.removeItem(key);
 if(key===savedKey&&!appFilter())localStorage.removeItem(launchKey);
 window.dispatchEvent(new Event("auto1-saved-changed"));return true;}catch{return false;}
}
