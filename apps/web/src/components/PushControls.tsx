"use client";
import {useEffect,useState} from "react";
import {useLocale} from "./LocalizedContent";
import type {Locale} from "../lib/locale";
import {decodeSearch,savedKey,readSaved} from "../lib/saved";

const flag="auto1-alert-state-v1",changed="auto1-alert-state";
function state(value:string){
 try{if(value)localStorage.setItem(flag,value);else localStorage.removeItem(flag);}catch{}
 window.dispatchEvent(new Event(changed));
}
async function update(sub:PushSubscription,locale:Locale,stop=false){
 const searches=stop?[]:readSaved(savedKey).filter(e=>decodeSearch(e.href)).map(e=>e.href);
 const response=await fetch("/api/v1/browser-alerts",{method:"POST",headers:{"Content-Type":"application/json"},
 body:JSON.stringify({subscription:sub.toJSON(),searches,locale}),cache:"no-store",signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw Error("update");
 if(!searches.length){await sub.unsubscribe();state("");}
 else state("on");
}
export async function syncIfEnabled(locale:Locale){
 try{
  if(!localStorage.getItem(flag))return;
  const sw=await navigator.serviceWorker.getRegistration("/");
  const sub=await sw?.pushManager.getSubscription();
  if(!sub){state("");return;}
  await update(sub,locale);
 }catch{state("retry");}
}
export function PushControls({count}:{count:number}){
 const locale=useLocale(),t=(ka:string,en:string,ru:string)=>({ka,en,ru}[locale]);
 const [demo,setDemo]=useState(false);
 const [key,setKey]=useState(""),[enabled,set]=useState(""),[busy,work]=useState(false),[failure,fail]=useState(false);
 useEffect(()=>{
  const read=()=>{try{set(localStorage.getItem(flag)||"");}catch{}};
  read();window.addEventListener(changed,read);
  if("serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window&&window.isSecureContext){
   setDemo(["127.0.0.1","localhost"].includes(location.hostname));
   fetch("/api/v1/browser-alerts",{cache:"no-store"}).then(r=>r.json()).then(r=>{if(r.enabled)setKey(r.publicKey);}).catch(()=>{});
   navigator.serviceWorker.getRegistration("/").then(sw=>sw?.pushManager.getSubscription()).then(sub=>{if(!sub)state("");}).catch(()=>{});
  }
  return ()=>window.removeEventListener(changed,read);
 },[]);
 async function example(){
  work(true);fail(false);
  try{
   if(await Notification.requestPermission()!=="granted")throw Error();
   await navigator.serviceWorker.register("/auto1-alerts.js");
   const sw=await navigator.serviceWorker.ready;
   await sw.showNotification("AUTO1 · "+t("ტესტი","Test","Тест"),{body:t("შენახულ ძიებაში ახალი მანქანაა. ეს საცდელი შეტყობინებაა.","New match in your saved searches. This is a test.","Новое совпадение в сохранённом поиске. Это тест."),icon:"/icon-192.png",data:{url:location.pathname}});
  }catch{fail(true);}finally{work(false);}
 }
 async function change(stop:boolean){
  work(true);fail(false);
  try{
   if(!stop&&await Notification.requestPermission()!=="granted")throw Error("permission");
   await navigator.serviceWorker.register("/auto1-alerts.js");
   const sw=await navigator.serviceWorker.ready;
   let sub=await sw.pushManager.getSubscription();
   if(!sub&&!stop)sub=await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   if(sub)await update(sub,locale,stop);else state("");
  }catch{fail(true);}finally{work(false);}
 }
 if(!count&&!enabled)return null;
 return <section className="discover-alert">
 <strong>{t("ბრაუზერის შეტყობინებები","Browser notifications","Уведомления браузера")}</strong>
 <p>{key?t("ჩართვისას შენახული ძიებების ფილტრებს სერვერს გავუზიარებთ. ახალ დამთხვევებზე მიიღებ მაქსიმუმ ერთ შეტყობინებას 24 საათში.","Enabling alerts shares your saved filters with the server. Get at most one alert every 24 hours for new matches.","При включении фильтры передаются на сервер. При новых совпадениях придёт не более одного уведомления за 24 часа."):t("ამ გარემოში გაგზავნა გამორთულია ან ბრაუზერს მხარდაჭერა არ აქვს. iPhone-ზე დაამატე საიტი მთავარ ეკრანზე.","Delivery is disabled or unsupported. On iPhone, add the site to your Home Screen.","Отправка отключена или не поддерживается. На iPhone добавьте сайт на домашний экран.")}</p>
 {demo&&!key&&<button type="button" disabled={busy} className="save-button" onClick={example}>{t("სატესტო შეტყობინება ამ მოწყობილობაზე","Test on this device","Тест на этом устройстве")}</button>}
 {key&&(!enabled||enabled==="retry")&&<button type="button" className="save-button" disabled={busy} onClick={()=>change(false)}>{t("შეტყობინებების ჩართვა","Enable alerts","Включить уведомления")}</button>}
 {enabled&&<button type="button" className="save-button" disabled={busy} onClick={()=>change(true)}>{t("შეტყობინებების გამორთვა","Turn off alerts","Выключить уведомления")}</button>}
 {(failure||enabled==="retry")&&<p role="alert">{t("ვერ განვაახლეთ. შეამოწმე ნებართვა და სცადე ხელახლა.","Update failed. Check permission and try again.","Не удалось обновить. Проверьте разрешение и повторите.")}</p>}
 </section>;
}
