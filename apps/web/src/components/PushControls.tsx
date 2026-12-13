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
export function PushControls({count,match,ios}:{count:number;match:number;ios:boolean}){
 const locale=useLocale(),t=(ka:string,en:string,ru:string)=>({ka,en,ru}[locale]);
 const [key,setKey]=useState(""),[enabled,set]=useState(""),[busy,work]=useState(false),[status,note]=useState("");
 const [supported,support]=useState(false);
 useEffect(()=>{
  const read=()=>{try{set(localStorage.getItem(flag)||"");}catch{}};
  read();window.addEventListener(changed,read);
  if("serviceWorker" in navigator&&"Notification" in window&&window.isSecureContext){
   support(true);
   if("PushManager" in window){
    fetch("/api/v1/browser-alerts",{cache:"no-store"}).then(r=>r.json()).then(r=>{if(r.enabled)setKey(r.publicKey);}).catch(()=>{});
    navigator.serviceWorker.getRegistration("/").then(sw=>sw?.pushManager.getSubscription()).then(sub=>{if(!sub&&!busy)state("");}).catch(()=>{});
   }
  }
  return ()=>window.removeEventListener(changed,read);
 },[]);
 async function run(action:"test"|"start"|"stop"){
  work(true);note("");
  try{
   if(action!=="stop"&&Notification.permission!=="granted"&&await Notification.requestPermission()!=="granted"){note("blocked");return;}
   await navigator.serviceWorker.register("/auto1-alerts.js");
   const sw=await navigator.serviceWorker.ready;
   if(action==="test"){
    await sw.showNotification("AUTO1 · "+t("ტესტი","Test","Тест"),{
      body:t("შეტყობინებები მუშაობს. დააჭირე შენახული ძიების სანახავად.","Notifications work. Tap to view your saved searches.","Уведомления работают. Откройте сохранённые поиски."),
      icon:"/icon-192.png",data:{url:location.pathname+(match>=0?"?match="+match:"")},tag:"auto1-test"});
    note("ok");return;
   }
   let sub=await sw.pushManager.getSubscription();
   if(!sub&&action==="start")sub=await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   if(sub)await update(sub,locale,action==="stop");else state("");
  }catch{note("error");}finally{work(false);}
 }
 return <section className="discover-alert">
  <strong>{t("ბრაუზერის შეტყობინებები","Browser notifications","Уведомления браузера")}</strong>
  {ios?<p>{t("iPhone-ზე დაამატე AUTO1 მთავარ ეკრანზე და გახსენი ხატულიდან.","On iPhone add AUTO1 to your Home Screen and open its icon.","На iPhone добавьте AUTO1 на экран «Домой» и откройте по значку.")}</p>:
   !supported?<p>{t("სცადე ბრაუზერი, რომელსაც შეტყობინებების მხარდაჭერა აქვს.","Try a browser with notification support.","Попробуйте браузер с поддержкой уведомлений.")}</p>:<>
   <p>{t("ტესტი მხოლოდ ამ მოწყობილობაზე გამოჩნდება.","The test appears only on this device.","Тест появится только на этом устройстве.")}</p>
   <button type="button" disabled={busy} className="a1-action secondary" onClick={()=>run("test")}>{t("შეტყობინების ტესტი","Test notification","Тест уведомления")}</button>
   {status==="ok"&&<p role="status">{t("ტესტი გაიგზავნა. შეამოწმე შეტყობინებები.","Test sent. Check notifications.","Тест отправлен. Проверьте уведомления.")}</p>}
   {!count?<p>{t("ავტომატური შეტყობინებისთვის ჯერ შეინახე ძიება.","Save a search for automatic alerts.","Для уведомлений сохраните поиск.")}</p>:
    !key?<p>{t("ავტომატური შეტყობინებები ახლა მიუწვდომელია.","Automatic alerts are currently unavailable.","Автоуведомления сейчас недоступны.")}</p>:<>
     <p>{t("ჩართვისას ყველა შენახული ძიების ფილტრი სერვერს გადაეცემა. ახალ მანქანებზე შეგატყობინებთ მაქსიმუმ ერთხელ 24 საათში.","Enabling alerts shares all saved search filters with the server. Get at most one alert every 24 hours for new cars.","При включении фильтры всех сохранённых поисков передаются на сервер. Максимум одно уведомление о новых авто за 24 часа.")}</p>
     {enabled==="on"?<strong role="status">{t("შეტყობინებები ჩართულია","Alerts are on","Уведомления включены")}</strong>:
      <button type="button" disabled={busy} className="a1-action" onClick={()=>run("start")}>{t("შეტყობინებების ჩართვა","Enable alerts","Включить уведомления")}</button>}
    </>}
   </>}
  {enabled&&<button type="button" disabled={busy} className="a1-action secondary" onClick={()=>run("stop")}>{t("შეტყობინებების გამორთვა","Turn off alerts","Отключить уведомления")}</button>}
  {status==="blocked"?<p role="alert">{t("საიტის პარამეტრებში დაუშვი შეტყობინებები და ხელახლა სცადე.","Allow notifications in site settings and try again.","Разрешите уведомления в настройках сайта.")}</p>:
  (status==="error"||enabled==="retry")&&<p role="alert">{t("ვერ განვაახლეთ. შეამოწმე ნებართვა და სცადე ხელახლა.","Check permission and try again.","Проверьте разрешение и повторите.")}</p>}
 </section>;
}
