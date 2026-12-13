"use client";
import {analyticsConsent,browserCsrf,consentEvent,consentKey} from "../lib/browserAnalytics";
import {LocalizedContent} from "./LocalizedContent";
import {createContext,useContext,useEffect,useState} from "react";

type Statistics={vehicles:number;visitorsToday:number;day:string;timezone:string;updatedAt:string};
const Activity=createContext<{data:Statistics|null;stale:boolean}>({data:null,stale:false});
const storageKey="auto1-daily-visitor";
export function SiteActivity({children,trackVisits=true}:{children:React.ReactNode;trackVisits?:boolean}){
  const [data,setData]=useState<Statistics|null>(null),[stale,setStale]=useState(false);
  useEffect(()=>{
    let stopped=false,busy=false;const abort=new AbortController();
    async function read(){const response=await fetch("/api/v1/site-statistics",{cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(8000)])});if(!response.ok)throw new Error();const value:Statistics=await response.json();
      if(!Number.isSafeInteger(value.vehicles)||value.vehicles<0||!Number.isSafeInteger(value.visitorsToday)||value.visitorsToday<0||!/^\d{4}-\d{2}-\d{2}$/.test(value.day)||value.timezone!=="Asia/Tbilisi")throw new Error();return value;}
    async function record(day:string){
      if(!trackVisits||analyticsConsent()!=="granted"||navigator.webdriver||navigator.doNotTrack==="1")return;
      // If browser storage is blocked, do not inflate the number on every reload.
      let visitor:{day:string;id:string;recorded:boolean};
      try{const saved=JSON.parse(localStorage.getItem(storageKey)||"null");visitor=saved?.day===day&&typeof saved.id==="string"?saved:{day,id:crypto.randomUUID(),recorded:false};localStorage.setItem(storageKey,JSON.stringify(visitor));}catch{return;}
      if(visitor.recorded)return;
      const csrf=await browserCsrf();
      if(stopped||analyticsConsent()!=="granted")return;
      const response=await fetch("/api/v1/site-statistics/visit",{method:"POST",headers:{"Content-Type":"application/json",[csrf.headerName]:csrf.token},body:JSON.stringify({visitorId:visitor.id,day}),signal:AbortSignal.any([abort.signal,AbortSignal.timeout(8000)])});
      if(response.status!==204)return;
      try{if(analyticsConsent()==="granted")localStorage.setItem(storageKey,JSON.stringify({...visitor,recorded:true}));}catch{}
      return true;
    }
    async function refresh(){if(stopped||busy||document.visibilityState!=="visible")return;busy=true;try{let value=await read();
      const recorded=navigator.locks?await navigator.locks.request("auto1-daily-visitor",{signal:abort.signal},()=>record(value.day)):await record(value.day);
      if(recorded)value=await read();if(!stopped){setData(value);setStale(false);}
    }catch{if(!stopped)setStale(true);}finally{busy=false;}}
    const initial=setTimeout(refresh,1200),timer=setInterval(refresh,60000);document.addEventListener("visibilitychange",refresh);
    window.addEventListener(consentEvent,refresh);
    window.addEventListener("storage",onStorage);
    function onStorage(event:StorageEvent){
      if(event.key===consentKey)void refresh();
    }
    return()=>{
      stopped=true;abort.abort();clearTimeout(initial);clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener(consentEvent,refresh);
      window.removeEventListener("storage",onStorage);
    };
  },[trackVisits]);
  return <LocalizedContent><Activity.Provider value={{data,stale}}>{children}</Activity.Provider></LocalizedContent>;
}
export function SiteStatistics(){const {data,stale}=useContext(Activity);const number=(value:number|undefined)=>value===undefined?"—":new Intl.NumberFormat("ka-GE").format(value);
  return <LocalizedContent><section className="site-statistics container" aria-labelledby="site-statistics-title"><div><p className="eyebrow">AUTO1 დღეს</p><h2 id="site-statistics-title">რეალური არჩევანი.<br/>ცოცხალი მონაცემები.</h2></div><div className="site-statistics-values"><div><strong>{number(data?.vehicles)}</strong><span>ავტომობილი საიტზე</span></div><div><strong>{number(data?.visitorsToday)}</strong><span>მნახველი დღეს</span></div><p>{stale?"მონაცემები დროებით ვერ განახლდა.":data?"ავტომატურად ახლდება ყოველ წუთში.":"მონაცემები იტვირთება…"} მნახველების რაოდენობა მიახლოებითია: ერთი ბრაუზერი დღეში ერთხელ, თბილისის დროით.</p></div></section></LocalizedContent>;
}
