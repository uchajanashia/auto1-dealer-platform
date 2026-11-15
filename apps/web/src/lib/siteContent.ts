import {headers} from "next/headers";
import {cache} from "react";
import original from "./legacy-auto1-content.json";
import defaults from "./site-content-defaults.json";
import {companyFromValues} from "./company";
export type SiteContent={values:Record<string,string>;revision:number;updatedAt:string|null;source:"published"|"default"|"preview"};
export const defaultSiteValues:Record<string,string>={...original.ge,...defaults};
// Shared across components in one server render; published settings revalidate every 30 seconds.
export const getSiteContent=cache(async():Promise<SiteContent>=>{
  const fallback:SiteContent={values:defaultSiteValues,revision:0,updatedAt:null,source:"default"};
  const preview=(await headers()).get("x-auto1-preview");
  if(preview){
    const response=await fetch(new URL("/api/v1/site-content/preview/"+preview,process.env.CORE_API_URL??"http://127.0.0.1:8080"),{cache:"no-store",signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw new Error("წინასწარი ხედი ვადაგასულია. ადმინიდან თავიდან გახსენით.");
    const data=await response.json();const values={...defaultSiteValues,...data.values};
    for(const key of Object.keys(defaults))if(/^\/api\/v1\/(media|site-videos)\//.test(values[key]))values[key]+="?preview="+preview;
    return {values,revision:data.revision,updatedAt:data.updatedAt,source:"preview"};
  }
  try{
    const response=await fetch(new URL("/api/v1/site-content",process.env.CORE_API_URL??"http://127.0.0.1:8080"),{next:{revalidate:30},signal:AbortSignal.timeout(1200)});
    if(!response.ok)return fallback;const data=await response.json();
    if(!data||!Number.isSafeInteger(data.revision)||data.revision<1||!data.values||typeof data.values!=="object"||typeof data.updatedAt!=="string")return fallback;
    const values:Record<string,string>={...defaultSiteValues};
    for(const key of Object.keys(defaults)){const value=data.values[key];if(typeof value!=="string"||value.length>3000||/[<>]/.test(value))return fallback;values[key]=value;}
    return {values,revision:data.revision,updatedAt:data.updatedAt,source:"published"};
  }catch{return fallback;}
});
export const getCompanyContent=cache(async()=>companyFromValues((await getSiteContent()).values));
export function buyingStepsFromValues(values:Record<string,string>){return [
  {title:values.buy_dream_car_i1,text:values.buy_dream_car_i1_descr,href:"/search",action:values.l_quick_search},
  {title:values.buy_dream_car_i2,text:values.buy_dream_car_i2_descr,href:"/search",action:values.l_quick_search},
  {title:values.buy_dream_car_i3,text:values.buy_dream_car_i3_descr,href:companyFromValues(values).company.phoneHref,action:values.l_call},
];}

export function shown(values:Record<string,string>,key:string){return values[key]!=="false";}
export function filmMedia(values:Record<string,string>,scene:string){return {imageDesktop:values[`media.${scene}.desktop.image`],imageMobile:values[`media.${scene}.mobile.image`],videoDesktop:shown(values,`media.${scene}.video.enabled`)?values[`media.${scene}.desktop.video`]:"",videoMobile:shown(values,`media.${scene}.video.enabled`)?values[`media.${scene}.mobile.video`]:""};}
