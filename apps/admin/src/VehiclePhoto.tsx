import { useState } from "react";

export function VehiclePhoto({url,title,eager=false}:{url:string|null;title:string;eager?:boolean}){
  const [failed,setFailed]=useState<string|null>(null);
  const source=url&&/^\/api\/v1\/media\/[a-f0-9-]{36}$/.test(url)?url+"?size=thumb":url;
  return url&&failed!==url
    ? <img src={source??undefined} alt={title} loading={eager?"eager":"lazy"} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(url)}/>
    : <span className="vehicle-photo-missing"><svg viewBox="0 0 64 40" fill="none" aria-hidden="true"><path d="m12 22 6-13h28l6 13M8 22h48v11H8zM17 15h30M18 33v4m28-4v4M14 26h7m22 0h7" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/></svg><span>{url?"ფოტო ვერ ჩაიტვირთა":"ფოტო არ არის"}</span></span>;
}
