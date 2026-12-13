"use client";
import {useEffect,useRef} from "react";
import {usePathname,useSearchParams} from "next/navigation";
import {analyticsConsent,consentEvent,recordBrowserEvent,searchDetail,searchFilterNames} from "../lib/browserAnalytics";
import {localeRoute} from "../lib/locale";
import {savedSearch,labelOf,readSaved,writeSaved,recentKey} from "../lib/saved";
import type {CatalogFilters} from "../lib/catalogFilters";
export function CatalogAnalytics({resultCount,filters}:{resultCount?:number;filters:CatalogFilters}){
 const path=usePathname(),query=useSearchParams(),recorded=useRef("");
 useEffect(()=>{
  const record=()=>{if(analyticsConsent()!=="granted"||query.has("_preview"))return;const key=path+"?"+query.toString();if(recorded.current===key)return;recorded.current=key;
  const selection=savedSearch(filters,localeRoute(path).path==="/electric"?"/electric":"/search");
  if(selection&&resultCount&&filters.page==="1"&&navigator.doNotTrack!=="1"){
    const entry={href:selection.href,label:labelOf(selection),at:Date.now()};
    writeSaved(recentKey,[entry,...readSaved(recentKey).filter(x=>x.href!==entry.href)].slice(0,4));
  }
  void recordBrowserEvent("catalog_search",{detail:searchDetail(filters),searchFilters:searchFilterNames(query),resultCount});};
  record();window.addEventListener(consentEvent,record);window.addEventListener("storage",record);return()=>{window.removeEventListener(consentEvent,record);window.removeEventListener("storage",record);};
 },[path,query,resultCount,filters]);
 return null;
}
