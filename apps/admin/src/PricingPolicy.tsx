import { type FormEvent, useEffect, useState } from "react";
import { ApiError, get, message, mutate } from "./api";
import "./pricing-policy.css";

type Policy={enabled:boolean;markupFixed:string;markupPercent:string;currency:string|null;revision:number;updatedAt:string};
type Draft={enabled:boolean;markupFixed:string;markupPercent:string;currency:string};
const path="/api/v1/admin/pricing-policy";

export function PricingPolicy({onExpired}:{onExpired:()=>void}){
  const [policy,setPolicy]=useState<Policy|null>(null),[draft,setDraft]=useState<Draft>({enabled:false,markupFixed:"0.00",markupPercent:"0.00",currency:""});
  const [refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState(false),[conflict,setConflict]=useState(false);
  useEffect(()=>{const abort=new AbortController();setBusy(true);setError("");get<Policy>(path,abort.signal).then(value=>{if(!abort.signal.aborted){setPolicy(value);setDraft({enabled:value.enabled,markupFixed:value.markupFixed,markupPercent:value.markupPercent,currency:value.currency??""});setConflict(false);setSaved(false);}}).catch(e=>{if(!abort.signal.aborted){if(e instanceof ApiError&&e.status===401)onExpired();else setError(message(e));}}).finally(()=>{if(!abort.signal.aborted)setBusy(false);});return()=>abort.abort();},[refresh,onExpired]);
  async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!policy||busy)return;setError("");setSaved(false);setBusy(true);
    try{const value=await mutate<Policy>(path,"PUT",{...draft,currency:draft.currency||null,revision:policy.revision});setPolicy(value);setDraft({enabled:value.enabled,markupFixed:value.markupFixed,markupPercent:value.markupPercent,currency:value.currency??""});setSaved(true);setConflict(false);}
    catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else{setError(message(e));setConflict(e instanceof ApiError&&e.status===409);}}
    finally{setBusy(false);}
  }
  const fixed=Number(draft.markupFixed),percent=Number(draft.markupPercent);
  const valid=/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(draft.markupFixed)&&/^(0|[1-9][0-9]{0,2})(\.[0-9]{1,2})?$/.test(draft.markupPercent)&&Number.isFinite(fixed)&&Number.isFinite(percent)&&percent<=100&&(fixed===0||Boolean(draft.currency));
  return <section className="pricing-policy">
    <div className="heading"><div><h1>დანამატის წესი</h1><p>ეს წესი არაფერს ცვლის შენახულ განცხადებებში. მისი გამოყენება მხოლოდ მფლობელს შეუძლია ახალი მანქანის დამატების ფორმიდან.</p></div><button type="button" className="secondary" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>განახლება ↻</button></div>
    {error&&<div className="notice error" role="alert">{error}{conflict&&<button type="button" onClick={()=>setRefresh(n=>n+1)} disabled={busy}>პარამეტრის განახლება</button>}</div>}
    {saved&&<div className="notice success" role="status">წესი შენახულია. არსებულ მანქანებსა და მათ ხარჯთაღრიცხვაზე ცვლილება არ გავრცელებულა.</div>}
    {!policy&&busy?<p role="status">იტვირთება…</p>:policy&&<form className="policy-form" onSubmit={save}>
      <label className="policy-enable"><input type="checkbox" checked={draft.enabled} disabled={busy} onChange={e=>setDraft({...draft,enabled:e.target.checked})}/><span>წესი ჩართულია</span></label>
      <p className="policy-note">ახალი ინსტალაციის საწყისი მდგომარეობაა გამორთული და ორივე დანამატი ნულია. შენახვა წესს მხოლოდ აქ ცვლის — არც ერთ ფასს ავტომატურად არ გადაანგარიშებს.</p>
      <div className="policy-grid">
        <label>ფიქსირებული დანამატი<input inputMode="decimal" required pattern="(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?" maxLength={15} value={draft.markupFixed} disabled={busy} onChange={e=>setDraft({...draft,markupFixed:e.target.value})}/><small>ვალუტის არჩევა სავალდებულოა, თუ თანხა ნულზე მეტია.</small></label>
        <label>დანამატი შესყიდვის ფასიდან (%)<input inputMode="decimal" required pattern="(0|[1-9][0-9]{0,2})(\.[0-9]{1,2})?" maxLength={6} value={draft.markupPercent} disabled={busy} onChange={e=>setDraft({...draft,markupPercent:e.target.value})}/><small>დასაშვები დიაპაზონი: 0–100.</small></label>
        <label>ფიქსირებული დანამატის ვალუტა<select value={draft.currency} disabled={busy} onChange={e=>setDraft({...draft,currency:e.target.value})}><option value="">არ არის მითითებული</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="GEL">GEL</option></select></label>
      </div>
      <div className="policy-preview" role="status"><strong>მოქმედება:</strong> {draft.enabled&&valid?`ახალ განცხადებაში ხელით გამოყენებისას დაემატება ${fixed>0?`${draft.markupFixed} ${draft.currency}`:""}${fixed>0&&percent>0?" + ":""}${percent>0?`${draft.markupPercent}%`:""}${fixed===0&&percent===0?"0.00":""}.`:"ამჟამად გამორთულია ან არასწორადაა შევსებული; განცხადებებზე არ მოქმედებს."}</div>
      <div className="policy-actions"><button className="primary" disabled={busy||!valid}>{busy?"ინახება…":"წესის შენახვა"}</button><span>{policy.updatedAt?`ბოლო შენახვა: ${new Date(policy.updatedAt).toLocaleString("ka-GE")}`:""}</span></div>
    </form>}
  </section>;
}
