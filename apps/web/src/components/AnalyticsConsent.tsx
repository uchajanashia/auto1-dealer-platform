"use client";
import {useEffect,useRef,useState} from "react";
import {usePathname,useSearchParams} from "next/navigation";
import {analyticsConsent,consentEvent,recordBrowserEvent,setAnalyticsConsent} from "../lib/browserAnalytics";
import {LocalizedContent,useLocale} from "./LocalizedContent";

const consentDescription = {
 ka: "შენი თანხმობით 90 დღის განმავლობაში ვინახავთ ამ ბრაუზერის ძიების ფილტრებს, მითითებულ ფასებს, გვერდებისა და მანქანების ნახვებს, ხილულ დროს, დაჭერის ზონებს და ფორმის დაწყებას. IP მისამართით სერვერზე ვადგენთ სავარაუდო ქალაქსა და ქვეყანას. ადმინისტრატორს შეუძლია ეს ისტორია შენს მოთხოვნას დაუკავშიროს. ეკრანსა და აკრეფილ ტექსტს არ ვიწერთ.",
 en: "With permission we keep this browser’s filters, price ranges, page and vehicle views, visible time, click regions and form starts for 90 days. Our server estimates city and country from IP. Administrators can link this history to your enquiry. We do not record screens or typing.",
 ru: "С вашего согласия 90 дней храним фильтры, цены, просмотры, время, зоны кликов и начало заполнения формы. Сервер определяет примерный город и страну по IP. Администратор может связать историю браузера с заявкой. Экран и ввод текста не записываем.",
};

export function AnalyticsConsent({enabled}:{enabled:boolean}){
 const locale=useLocale();
 const path=usePathname(),query=useSearchParams(),[consent,setConsent]=useState<"granted"|"denied"|null>(null),[ready,setReady]=useState(false),[editing,setEditing]=useState(false);const recorded=useRef("");
 useEffect(()=>{const read=()=>{setConsent(analyticsConsent());setReady(true);};read();window.addEventListener(consentEvent,read);window.addEventListener("storage",read);return()=>{window.removeEventListener(consentEvent,read);window.removeEventListener("storage",read);};},[]);
 useEffect(()=>{if(!enabled||consent!=="granted"||query.has("_preview"))return;const key=path+"?"+query.toString();if(recorded.current===key)return;recorded.current=key;void recordBrowserEvent("page_view");const listing=path.match(/\/details\/([a-f0-9-]{36})$/i)?.[1];if(listing)void recordBrowserEvent("vehicle_view",{listingReference:listing});},[path,query,consent,enabled]);
 useEffect(()=>{if(!enabled||consent!=="granted")return;const click=(event:MouseEvent)=>{const link=event.target instanceof Element?event.target.closest("a"):null;if(!link)return;const href=link.getAttribute("href")??"";const contactChannel=href.startsWith("tel:")?"phone":href.startsWith("mailto:")?"email":/^https:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//.test(href)?"whatsapp":null;if(contactChannel)void recordBrowserEvent("contact_click",{contactChannel,listingReference:path.match(/\/details\/([a-f0-9-]{36})$/i)?.[1]});};document.addEventListener("click",click);return()=>document.removeEventListener("click",click);},[enabled,consent,path]);
 const allowed=enabled&&consent==="granted"&&!query.has("_preview");
 const listingReference=path.match(/\/details\/([a-f0-9-]{36})$/i)?.[1];
  useEffect(()=>{
    if(!allowed)return;
    let since=document.hidden?0:performance.now(), clicks=0;
    const flush=()=>{
      const now=performance.now();
      const seconds=since?Math.min(60,Math.round((now-since)/1000)):0;
      since=document.hidden?0:now;
      if(seconds)void recordBrowserEvent("visible_time",{viewPath:path,listingReference,detail:{seconds:String(seconds)}});
    };
    const click=(e:MouseEvent)=>{
      if(!e.isTrusted||!e.detail||!(e.target instanceof Element)||e.target.closest("form,input,textarea,select,[contenteditable],.analytics-consent,.privacy-choice")||clicks++>=40)return;
      const bin=(n:number)=>Math.min(9,Math.max(0,Math.floor(n*10)));
      const cell=bin(e.clientX/innerWidth)+"-"+bin(e.clientY/innerHeight);
      const scroll=String(bin(scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)));
      const target=e.target.closest("a")?"link":e.target.closest("button")?"button":"other";
      void recordBrowserEvent("page_click",{listingReference,detail:{cell,scroll,target}});
    };
    const timer=setInterval(flush,60000);
    document.addEventListener("visibilitychange",flush);
    document.addEventListener("click",click,true);
    return ()=>{clearInterval(timer);document.removeEventListener("click",click,true);document.removeEventListener("visibilitychange",flush);flush();};
  },[allowed,path,query,listingReference]);

 if(!enabled||!ready)return null;
 const choose=(value:"granted"|"denied")=>{setAnalyticsConsent(value);setEditing(false);if(value==="denied")recorded.current="";};
 return <LocalizedContent>{consent&&!editing?<button type="button" className="privacy-choice" onClick={()=>setEditing(true)}>ანალიტიკის პარამეტრები</button>:<section className="analytics-consent" aria-label="ანალიტიკის არჩევანი"><p>{consentDescription[locale]}</p><p>{{ka:"თანხმობის შემთხვევაში ამ ბრაუზერში ბოლო 4 ძიებას 30 დღით ვინახავთ, რომ მთავარ გვერდზე შესაბამისი მანქანები გაჩვენოთ.",en:"With your consent, this browser remembers four recent searches for 30 days to show matching cars on the homepage.",ru:"С вашего согласия браузер запомнит 4 последних поиска на 30 дней для подбора автомобилей на главной."}[locale]}</p><div><button type="button" onClick={()=>choose("granted")}>ანალიტიკის დაშვება</button><button type="button" onClick={()=>choose("denied")}>მხოლოდ აუცილებელი</button></div></section>}</LocalizedContent>;
}
