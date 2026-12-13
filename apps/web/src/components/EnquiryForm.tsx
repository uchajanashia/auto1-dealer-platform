"use client";
import {analyticsContext,recordBrowserEvent} from "../lib/browserAnalytics";
import {LocalizedContent} from "./LocalizedContent";
import { useRef, useState } from "react";
import "./enquiry.css";

export function EnquiryForm({listingId,listingTitle,defaultSubject="",heading,intro}:{listingId?:string;listingTitle?:string;defaultSubject?:string;heading?:string;intro?:string}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[received,setReceived]=useState(false);
  const started=useRef(false);
  const attempt=useRef<{key:string;body:string}|null>(null);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;const form=event.currentTarget,data=new FormData(form);
    const fullName=[String(data.get("name")??"").trim(),String(data.get("surname")??"").trim()].filter(Boolean).join(" ");
    const fields={name:fullName,phone:String(data.get("phone")??"").trim(),email:String(data.get("email")??"").trim(),subject:String(data.get("subject")??"").trim(),message:String(data.get("message")??"").trim(),listingId:listingId??null,consent:data.get("consent")==="on"};
    const canonical=JSON.stringify(fields);if(attempt.current?.body!==canonical)attempt.current={key:crypto.randomUUID(),body:canonical};
    setBusy(true);setError("");
    try{
      const csrfResponse=await fetch("/api/v1/auth/csrf",{credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(10000)});if(!csrfResponse.ok)throw new Error();const csrf=await csrfResponse.json();
      const response=await fetch("/api/v1/enquiries",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json",[csrf.headerName]:csrf.token},body:JSON.stringify({...fields,analytics:analyticsContext(),requestId:attempt.current!.key}),signal:AbortSignal.timeout(15000)});
      if(!response.ok){setError(response.status===429?"ბევრი მცდელობა დაფიქსირდა. ერთი წუთის შემდეგ სცადეთ.":response.status===404?"ეს ავტომობილი აღარ არის ხელმისაწვდომი. მოგვწერეთ საკონტაქტო გვერდიდან.":response.status===400?"გადაამოწმეთ სახელი, ტელეფონი და შეტყობინება.":"გაგზავნა ვერ დადასტურდა. სცადეთ ხელახლა — მოთხოვნა არ გაორმაგდება.");return;}
      const receipt=await response.json();if(receipt.state!=="RECEIVED"||typeof receipt.id!=="string")throw new Error();
      form.reset();attempt.current=null;setReceived(true);
    }catch{setError("გაგზავნა ვერ დადასტურდა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");}
    finally{setBusy(false);}
  }
  return <LocalizedContent><section className="enquiry-form-section" aria-labelledby={listingId?"vehicle-enquiry-heading":"contact-enquiry-heading"}>
    <h2 id={listingId?"vehicle-enquiry-heading":"contact-enquiry-heading"}>{heading??(listingId?"ზარის მოთხოვნა":"მოგვწერეთ თქვენი შენიშვნები")}</h2>
    <p>{intro??(listingTitle?`მოთხოვნა შეეხება: ${listingTitle}`:"დაგვიტოვეთ შეკითხვა ან მოგვწერეთ, რა ავტომობილს ეძებთ.")}</p>
    {received?<div className="enquiry-success" role="status"><strong>მოთხოვნა მიღებულია.</strong><p>AUTO1-ის გუნდი მითითებულ ნომერზე დაგიკავშირდებათ.</p><button type="button" className="text-link" onClick={()=>{started.current=false;setReceived(false)}}>ახალი მოთხოვნა</button></div>:<form onInput={()=>{if(!started.current&&analyticsContext()){started.current=true;void recordBrowserEvent("form_start",{listingReference:listingId});}}} onSubmit={submit}>
      {error&&<p className="enquiry-error" role="alert">{error}</p>}
      <fieldset disabled={busy}><legend className="enquiry-sr">საკონტაქტო მონაცემები</legend><label>სახელი *<input name="name" autoComplete="given-name" maxLength={45} required/></label><label>გვარი *<input name="surname" autoComplete="family-name" maxLength={45} required/></label>
      <label>ტელეფონი *<input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} minLength={7} placeholder="მაგ. +995 5XX XX XX XX" required/></label>
      {!listingId&&<><label>ელ.ფოსტა<input name="email" type="email" autoComplete="email" maxLength={254}/></label><label>წერილის სათაური<input name="subject" maxLength={200} defaultValue={defaultSubject}/></label></>}
      <label>შეტყობინება<textarea name="message" maxLength={2000} rows={4} placeholder="რა გაინტერესებთ?"/></label>
      <label className="enquiry-consent"><input name="consent" type="checkbox" required/><span>ვეთანხმები, რომ AUTO1-ის გუნდმა ამ მოთხოვნასთან დაკავშირებით მითითებულ ნომერზე დამიკავშირდეს.</span></label>
      <button className="button" type="submit" disabled={busy}>{busy?"იგზავნება…":"მოთხოვნის გაგზავნა"}</button></fieldset>
      <p className="enquiry-privacy">საკონტაქტო მონაცემები და შეტყობინება გამოჩნდება მხოლოდ მოთხოვნებზე მომუშავე გუნდისთვის.</p>
    </form>}
  </section></LocalizedContent>;
}
