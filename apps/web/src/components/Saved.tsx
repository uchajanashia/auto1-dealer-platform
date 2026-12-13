"use client";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {useEffect,useState} from "react";
import {useLocale} from "./LocalizedContent";
import {localizedHref} from "../lib/locale";
import {analyticsConsent,consentEvent} from "../lib/browserAnalytics";
import {decodeSearch,detailLink,labelOf,readSaved,recentKey,savedKey,savedSearch,writeSaved,type Saved} from "../lib/saved";
import type {CatalogFilters,CatalogPath} from "../lib/catalogFilters";
import {Matches,type Match} from "./Matches";
import {syncIfEnabled} from "./PushControls";
import {AppTools} from "./AppTools";
import {appStart} from "../lib/saved";

function useText(){
 const locale=useLocale();
 return (ka:string,en:string,ru:string)=>({ka,en,ru}[locale]);
}
function useEntries(key:string){
 const [entries,setEntries]=useState<Saved[]>([]);
 useEffect(()=>{
  const read=()=>setEntries(key===recentKey&&(analyticsConsent()!=="granted"||navigator.doNotTrack==="1")?[]:readSaved(key));
  const events=["storage","auto1-saved-changed",consentEvent,"pageshow"];
  read();events.forEach(name=>window.addEventListener(name,read));
  return ()=>events.forEach(name=>window.removeEventListener(name,read));
 },[key]);
 return entries;
}
function Toggle({href,label,remove=false}:{href:string;label:string;remove?:boolean}){
 const t=useText(),locale=useLocale();
 const saved=useEntries(savedKey);
 const exists=saved.some(x=>x.href===href);
 const [error,setError]=useState("");
 async function toggle(){
  const rows=readSaved(savedKey),has=rows.some(x=>x.href===href);
  if(!has&&!remove&&(rows.length>=60||(!detailLink(href)&&rows.filter(x=>!detailLink(x.href)).length>=10))){
   setError(t("ლიმიტი ამოიწურა. წაშალე ძველი ჩანაწერი.","Limit reached. Remove an older item.","Лимит исчерпан. Удалите старую запись."));return;
  }
  const next=has||remove?rows.filter(x=>x.href!==href):[{href,label,at:Date.now()},...rows];
  if(!writeSaved(savedKey,next)){setError(t("შენახვა ვერ მოხერხდა","Unable to save","Ошибка сохранения"));return;}
  setError("");
  if(!detailLink(href))await syncIfEnabled(locale);
 }
 return <div className="save-controls"><button className="save-button" type="button" onClick={toggle} aria-pressed={remove?undefined:exists}>
 {remove?t("წაშლა","Remove","Убрать"):exists?t("✓ შენახულია","✓ Saved","✓ Сохранено"):detailLink(href)?t("♡ შეინახე მანქანა","♡ Save car","♡ Сохранить авто"):t("+ შეინახე ძიება","+ Save search","+ Сохранить поиск")}</button>
 {!remove&&<Link className="saved-link" href={localizedHref("/saved",locale)}>{t("შენახული","Saved","Сохранённое")} ↗</Link>}
 {exists&&!remove&&!detailLink(href)&&<Link className="saved-link" href={localizedHref("/saved?match="+saved.filter(x=>decodeSearch(x.href)).findIndex(x=>x.href===href)+"#app",locale)}>{t("აპი და შეტყობინებები","App and alerts","Приложение и уведомления")} ↗</Link>}
 {error&&<span role="alert">{error}</span>}</div>;
}
export function SaveSearch({filters,path}:{filters:CatalogFilters;path:CatalogPath}){
 const query=savedSearch(filters,path);
 return query?<Toggle href={query.href} label={labelOf(query)}/>:null;
}
export function SaveVehicle({id,title}:{id:string;title:string}){
 const href="/details/"+id;
 return detailLink(href)?<Toggle href={href} label={title}/>:null;
}
function Preview({entry}:{entry:Saved}){
 const locale=useLocale(),t=useText();
 const [cars,setCars]=useState<Match[]|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  fetch("/api/v1/discovery?search="+encodeURIComponent(entry.href),{signal:controller.signal})
    .then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!controller.signal.aborted)setCars(data);})
    .catch(()=>{if(!controller.signal.aborted)setCars([]);});
  return ()=>controller.abort();
 },[entry.href]);
 return <><div className="discover-head"><h3>{entry.label}</h3><Link prefetch={false} className="discover-action" href={localizedHref(entry.href,locale)}>{t("ყველა შედეგი","All results","Все результаты")} ↗</Link></div>
 {cars?.length?<Matches items={cars} locale={locale} back={entry.href}/>:<p role="status">{cars?t("წინასწარი ნახვა მიუწვდომელია. გახსენი ყველა შედეგი.","Preview unavailable. Open all results.","Предпросмотр недоступен. Откройте все результаты."):t("ვარჩევთ მანქანებს…","Loading matches…","Ищем автомобили…")}</p>}</>;
}
export function RecentMatches(){
 const entries=useEntries(recentKey),t=useText();
 const [selected,select]=useState("");
 const active=entries.find(e=>e.href===selected)??entries[0];
 if(!active)return null;
 return <section className="container discovery-personal">
  <div className="discover-head"><h2>{t("შენი ბოლო ძიებების მიხედვით","Based on your recent searches","По вашим последним поискам")}</h2>
  <button type="button" className="saved-link" onClick={()=>writeSaved(recentKey,[])}>{t("ისტორიის გასუფთავება","Clear history","Очистить историю")}</button></div>
  {entries.length>1&&<div className="recent-options">{entries.map(e=><button type="button" key={e.href} aria-pressed={active.href===e.href} onClick={()=>select(e.href)}>{e.label}</button>)}</div>}
  <Preview key={active.href} entry={active}/>
 </section>;
}
export function SavedList(){
 const rows=useEntries(savedKey),locale=useLocale(),t=useText(),query=useSearchParams();
 const searches=rows.filter(row=>decodeSearch(row.href)),cars=rows.filter(row=>detailLink(row.href));
 const [selected,select]=useState("");
 const launching=query.get("launch")==="1";
 useEffect(()=>{if(launching)window.location.replace(appStart());},[launching]);
 if(launching)return <p className="container" role="status">{t("ვხსნით ძიებას…","Opening search…","Открываем поиск…")}</p>;
 const active=searches.find(e=>e.href===selected)||searches[Number(query.get("match"))]||searches[0];
 return <section className="container saved-page"><div className="discover-head"><h1>{t("შენახული","Saved","Сохранённое")}</h1>
 <Link href={localizedHref("/search",locale)} className="discover-action">{t("მანქანის ძიება","Find cars","Найти авто")} ↗</Link></div>
 <p>{t("მანქანები და ძიებები ამ მოწყობილობაზე ინახება. ახალი მანქანების შეტყობინებებისთვის შეინახე ძიება.","Cars and searches are saved in this browser. Notifications are optional.","Машины и поиски хранятся в этом браузере. Уведомления можно включить отдельно.")}</p>
 {!rows.length&&<p className="saved-empty">{t("მანქანის გვერდზე ან ძიების შედეგებში დააჭირე შენახვას.","Save a vehicle or a filtered search to see it here.","Сохраните автомобиль или поиск по фильтрам.")}</p>}
 {!!cars.length&&<><h2>{t("მანქანები","Cars","Автомобили")}</h2>{cars.map(row=><div className="saved-row" key={row.href}><Link href={localizedHref(row.href,locale)} prefetch={false}>{row.label} ↗</Link><Toggle {...row} remove/></div>)}</>}
 {!!searches.length&&<><h2>{t("შენახული ძიებები","Saved searches","Сохранённые поиски")}</h2>{searches.map(row=><div className="saved-row" key={row.href}><button type="button" aria-pressed={active?.href===row.href} onClick={()=>select(row.href)}>{row.label}</button><Toggle {...row} remove/></div>)}</>}
 <AppTools searches={searches} active={active}/>
 {active&&<Preview entry={active} key={active.href}/>}</section>;
}
