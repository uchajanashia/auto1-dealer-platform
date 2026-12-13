"use client";
import {useEffect,useState} from "react";
import {usePathname} from "next/navigation";
import {useLocale} from "./LocalizedContent";
import {localeRoute,localizedHref} from "../lib/locale";
import {appFilter,chooseAppFilter,type Saved} from "../lib/saved";
import {PushControls} from "./PushControls";

type InstallEvent=Event & {prompt:()=>Promise<unknown>;userChoice:Promise<{outcome:string}>};
type Platform="ios"|"android"|"desktop"|"installed";
let invitation:InstallEvent|null=null;
const refresh="auto1-install-update",reminder="auto1-install-after-v1";
function platform():Platform{
 if(matchMedia("(display-mode: standalone)").matches||(navigator as Navigator&{standalone?:boolean}).standalone)return "installed";
 if(/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1))return "ios";
 return /Android/i.test(navigator.userAgent)?"android":"desktop";
}
function postpone(){
 try{localStorage.setItem(reminder,String(Date.now()+7*86400000));}catch{}
}
function useText(){
 const locale=useLocale();
 return (ka:string,en:string,ru:string)=>({ka,en,ru}[locale]);
}
function Guide({os}:{os:Platform}){
 const t=useText();
 if(os==="ios")return <p>{t("Safari-ში დააჭირე გაზიარებას → მთავარ ეკრანზე დამატება → აპად გახსნა → დამატება. შემდეგ გახსენი AUTO1 ხატულიდან და იქ შეინახე ფილტრი.","In Safari tap Share → Add to Home Screen → Open as Web App → Add. Open AUTO1 from the icon and save your filter there.","В Safari нажмите Поделиться → На экран «Домой» → Открывать как веб-приложение → Добавить. Откройте AUTO1 по значку и сохраните фильтр там.")}</p>;
 if(os==="android")return <p>{t("Chrome-ში დააჭირე ⋮ → აპის დაყენება ან მთავარ ეკრანზე დამატება → დაყენება.","In Chrome tap ⋮ → Install app or Add to Home screen → Install.","В Chrome нажмите ⋮ → Установить приложение или Добавить на главный экран → Установить.")}</p>;
 return <p>{t("Chrome-ში ან Edge-ში მისამართის ველთან მოძებნე დაყენების ხატულა. ტელეფონზე გახსენი auto1.ge Safari-ში ან Chrome-ში.","In Chrome or Edge look for the install icon in the address bar. On your phone open auto1.ge in Safari or Chrome.","В Chrome или Edge найдите значок установки в адресной строке. На телефоне откройте auto1.ge в Safari или Chrome.")}</p>;
}
function InstallAction({os,done}:{os:Platform;done?:()=>void}){
 const t=useText();
 const [guide,toggle]=useState(false);
 async function open(){
  const prompt=invitation;
  if(!prompt){toggle(!guide);return;}
  invitation=null;
  try{
   await prompt.prompt();
   const choice=await prompt.userChoice;
   if(choice.outcome==="accepted"){postpone();done?.();return;}
   if(done){done();return;}
  }catch{}
  toggle(true);
 }
 return <div className="a1-install">
   <button type="button" className="a1-action" onClick={open} aria-expanded={guide}>{guide?t("დახურვა","Close","Закрыть"):t("დააყენე AUTO1","Install AUTO1","Установить AUTO1")}</button>
   {guide&&<Guide os={os}/>}
 </div>;
}

export function InstallNudge(){
 const t=useText(),locale=useLocale(),path=localeRoute(usePathname()).path;
 const [os,setOs]=useState<Platform>("desktop"),[visible,show]=useState(false);
 useEffect(()=>{
  const inspect=()=>setOs(platform());
  const capture=(e:Event)=>{e.preventDefault();invitation=e as InstallEvent;};
  const installed=()=>{invitation=null;postpone();show(false);setOs("installed");window.dispatchEvent(new Event(refresh));};
  inspect();
  window.addEventListener("beforeinstallprompt",capture);
  window.addEventListener("appinstalled",installed);
  return ()=>{window.removeEventListener("beforeinstallprompt",capture);window.removeEventListener("appinstalled",installed);};
 },[]);
 useEffect(()=>{
  show(false);
  if(os==="installed"||!["/","/search","/electric"].includes(path))return;
  let timer:number;
  function suggest(){
   if(document.visibilityState!=="visible"||document.querySelector(".analytics-consent,dialog[open],.header-menu[open]")||
     document.activeElement?.matches("input,select,textarea,[contenteditable=true]")){
    timer=window.setTimeout(suggest,6000);return;
   }
   try{if(Number(localStorage.getItem(reminder))>Date.now())return;}catch{return;}
   if(os==="desktop"&&!invitation)return;
   postpone();show(true);
  }
  timer=window.setTimeout(suggest,14000);
  return ()=>clearTimeout(timer);
 },[os,path]);
 useEffect(()=>{
  if(!visible)return;
  const close=(e:KeyboardEvent)=>{if(e.key==="Escape")show(false);};
  window.addEventListener("keydown",close);return ()=>window.removeEventListener("keydown",close);
 },[visible]);
 if(!visible)return null;
 return <aside className="a1-nudge" aria-label="AUTO1">
  <button className="a1-dismiss" type="button" onClick={()=>show(false)} aria-label={t("დახურვა","Close","Закрыть")}>×</button>
  <strong>{t("შენი ძიება ერთი შეხებით","Your search in one tap","Ваш поиск в одно касание")}</strong>
  <p>{t("დააყენე AUTO1 და ხატულიდან პირდაპირ შენი ფილტრით მოძებნე მანქანა.","Install AUTO1 to open your chosen search from its icon.","Установите AUTO1, чтобы открывать свой поиск по значку.")}</p>
  <InstallAction os={os} done={()=>show(false)}/>
  <a href={localizedHref("/saved#app",locale)}>{t("ფილტრი და შეტყობინებები","Filters and alerts","Фильтры и уведомления")}</a>
 </aside>;
}

export function AppTools({searches,active}:{searches:Saved[];active?:Saved}){
 const t=useText(),locale=useLocale();
 const [os,setOs]=useState<Platform|null>(null),[pinned,setPin]=useState(""),[failure,fail]=useState(false);
 useEffect(()=>{
  const read=()=>setPin(appFilter()?.href??"");
  const installed=()=>setOs("installed");
  read();setOs(platform());
  window.addEventListener(refresh,installed);
  window.addEventListener("storage",read);
  window.addEventListener("auto1-saved-changed",read);
  return ()=>{window.removeEventListener(refresh,installed);window.removeEventListener("storage",read);window.removeEventListener("auto1-saved-changed",read);};
 },[]);
 const selected=searches.find(x=>x.href===pinned),isPinned=!!active&&active.href===pinned;
 return <section id="app" className="a1-tools">
  <div className="a1-open">
   <strong>{t("რას გახსნის AUTO1-ის ხატულა?","What opens from the AUTO1 icon?","Что откроет значок AUTO1?")}</strong>
   <p role="status">{selected?t("გაიხსნება","Opens","Откроется")+" · "+selected.label:t("გაიხსნება მანქანების ძიება.","Opens vehicle search.","Откроется поиск автомобилей.")}</p>
   {active?<button className="a1-action secondary" type="button" aria-pressed={isPinned} onClick={()=>fail(!chooseAppFilter(isPinned?"":active.href,locale))}>
    {isPinned?t("ფილტრის მოხსნა ხატულიდან","Clear icon filter","Убрать фильтр со значка"):t("ხატულით გახსენი","Open from icon","Открывать по значку")+" · "+active.label}
   </button>:<a className="a1-action secondary" href={localizedHref("/search",locale)}>{t("აირჩიე ფილტრი და შეინახე ძიება","Choose filters and save a search","Выбрать фильтры и сохранить поиск")}</a>}
   {failure&&<p role="alert">{t("ფილტრი ვერ შევინახეთ.","Could not save this filter.","Не удалось сохранить фильтр.")}</p>}
   {os&&os!=="installed"&&<InstallAction os={os}/>}
  </div>
  <PushControls count={searches.length} match={searches.findIndex(x=>x.href===active?.href)} ios={os==="ios"}/>
 </section>;
}
