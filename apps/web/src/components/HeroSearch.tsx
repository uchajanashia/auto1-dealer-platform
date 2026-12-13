"use client";

import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {localizedHref} from "../lib/locale";
import {translate} from "../lib/translations";
import {useLocale} from "./LocalizedContent";
import {VehiclePhoto} from "./VehiclePhoto";
import "./hero-search.css";

type Results={items:{id:string;title:string;imageUrl:string|null;matchedVin?:string}[];total:number};
function Magnifier(){
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>
  </svg>;
}

export function HeroSearch(){
  const locale=useLocale(),t=(text:string)=>translate(text,locale);
  const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null);
  const [open,setOpen]=useState(false),[value,setValue]=useState("");
  const [response,setResponse]=useState<{query:string;data:Results|null}>();
  const query=value.trim(),results=response?.query===query?response.data:undefined;
  const path=localizedHref("/search",locale);
  const returnTo="/search"+(query?"?"+new URLSearchParams({q:query}):"");

  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch("/api/v1/car-suggestions?"+new URLSearchParams({q:query}),{signal:controller.signal});
        if(!res.ok)throw new Error("Catalog unavailable");
        const data:Results=await res.json();
        if(!controller.signal.aborted)setResponse({query,data});
      }catch{
        if(!controller.signal.aborted)setResponse({query,data:null});
      }
    },query?320:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[open,query]);

  return <>
    <a href={path} className="home-explore hero-search-trigger" aria-haspopup="dialog" onClick={event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!dialog.current?.showModal)return;
      event.preventDefault();
      dialog.current.showModal();
      setOpen(true);
      input.current?.focus();
    }}>{t("ძებნა")} <span><Magnifier/></span></a>
    <dialog ref={dialog} className="hero-search" aria-labelledby="hero-search-title" onClose={()=>setOpen(false)}
      onClick={event=>{if(event.target===event.currentTarget)dialog.current?.close();}}>
      <div className="hero-search-body">
        <div className="hero-search-heading">
          <h2 id="hero-search-title">{t("ავტომობილის ძიება")}</h2>
          <button type="button" aria-label={t("დახურვა")} onClick={()=>dialog.current?.close()}>×</button>
        </div>
        <form role="search" action={path}>
          <div className="hero-search-field">
            <input ref={input} type="search" name="q" maxLength={120} autoComplete="off" enterKeyHint="search"
              aria-label={t("VIN, მარკა, მოდელი ან წელი")} placeholder={t("VIN, მარკა, მოდელი ან წელი")} spellCheck={false}
              value={value} onChange={event=>setValue(event.target.value)}/>
            <button aria-label={t("ძებნა")} type="submit"><Magnifier/></button>
          </div>
          <small className="vin-hint">{t("ჩაწერე სრული VIN ან მისი ნაწილი (მინიმუმ 4 სიმბოლო).")}</small>
          <p role="status">{results===undefined?t("მანქანები იტვირთება…"):results===null?t("სწრაფი ძიება დროებით მიუწვდომელია"):
            results.total?t(results.total.toLocaleString("en-US")+" ავტომობილი"):t("შედეგი ვერ მოიძებნა. გადაამოწმე VIN ან შეცვალე ძიება.")}</p>
          {results?.items.map(car=><Link key={car.id} prefetch={false} className="hero-search-car"
            href={localizedHref("/details/"+encodeURIComponent(car.id)+"?returnTo="+encodeURIComponent(returnTo),locale)}
            onNavigate={()=>dialog.current?.close()}>
            <span aria-hidden="true"><VehiclePhoto title={car.title} sizes="80px" url={car.imageUrl?.startsWith("/api/v1/media/")?car.imageUrl+"?size=thumb":car.imageUrl}/></span>
            <span className="hero-search-name">{car.title}{car.matchedVin&&<small>VIN {car.matchedVin}</small>}</span><span aria-hidden="true">↗</span>
          </Link>)}
          <button type="submit" className="button hero-search-all">{t("ყველა შედეგის ნახვა")} <span aria-hidden="true">→</span></button>
        </form>
      </div>
    </dialog>
  </>;
}
