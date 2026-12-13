"use client";
import {LocalizedContent,useLocale} from "./LocalizedContent";
import {useState} from "react";
export function Newsletter({title="გსურს გამოწერა?",description="გამოწერის გააქტიურებით შენ მიიღებ შეტყობინებას ყოველ ახალდადებულ განცხადებაზე"}:{title?:string;description?:string}){
  const locale=useLocale();
  const defaultText=description.trim().replace(/[.。]$/,"")==="გამოწერის გააქტიურებით შენ მიიღებ შეტყობინებას ყოველ ახალდადებულ განცხადებაზე";
  const [busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState("");
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;const form=event.currentTarget,fields=new FormData(form);setBusy(true);setError("");
    try{
      const token=await fetch("/api/v1/auth/csrf",{cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(10000)});if(!token.ok)throw new Error();const csrf=await token.json();
      const result=await fetch("/api/v1/subscriptions",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json",[csrf.headerName]:csrf.token},body:JSON.stringify({email:String(fields.get("email")??"").trim(),consent:fields.get("consent")==="on"}),signal:AbortSignal.timeout(15000)});
      if(!result.ok){setError(result.status===429?"ცოტა ხანში სცადეთ ხელახლა.":result.status===400?"გადაამოწმეთ ელფოსტა და თანხმობა.":"მოთხოვნა ვერ დადასტურდა. სცადეთ ხელახლა.");return;}
      if((await result.json()).state!=="RECEIVED")throw new Error();form.reset();setDone(true);
    }catch{setError("მოთხოვნა ვერ დადასტურდა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");}finally{setBusy(false);}
  }
  return <LocalizedContent><section className="newsletter container" aria-labelledby="newsletter-heading"><div><h2 id="newsletter-heading">{title}</h2>{!defaultText&&<p>{description}</p>}<p>{{ka:"შეგიძლია დაგვიტოვო ელფოსტა. წერილებს ჯერ არ ვაგზავნით.",en:"You can leave your email address. Email delivery is not active yet.",ru:"Можно оставить адрес электронной почты. Рассылка пока не началась."}[locale]}</p></div>
    {done?<p className="newsletter-received" role="status">გამოწერის მოთხოვნა მიღებულია.</p>:<form onSubmit={submit}><fieldset disabled={busy}><legend className="enquiry-sr">გამოწერის მოთხოვნა</legend><label htmlFor="newsletter-email">თქვენი ელ-ფოსტა</label><div className="newsletter-input"><input id="newsletter-email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder="name@example.com"/><button className="button" type="submit" disabled={busy}>{busy?"იგზავნება…":"გამოწერა"}</button></div><label className="newsletter-consent"><input name="consent" type="checkbox" required/>ვეთანხმები სიახლეების მისაღებად ელფოსტის შენახვას.</label></fieldset>{error&&<p role="alert">{error}</p>}</form>}
  </section></LocalizedContent>;
}
