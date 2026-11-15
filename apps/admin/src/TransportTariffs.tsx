import { useEffect, useState } from "react";
import { ApiError, get, message, mutate } from "./api";
import "./transport-tariffs.css";

type Component="INLAND"|"OCEAN";
type Tariff={id:string;route:string;component:Component;amount:string;currency:"USD"|"EUR"|"GEL";sourceNote:string;active:boolean;revision:number;updatedBy:string|null;updatedAt:string};
type Draft={route:string;component:Component;amount:string;currency:string;sourceNote:string;active:boolean};
const empty=():Draft=>({route:"",component:"INLAND",amount:"",currency:"USD",sourceNote:"",active:true});
const path="/api/v1/admin/transport-tariffs";

export function TransportTariffs({onExpired}:{onExpired:()=>void}){
  const [items,setItems]=useState<Tariff[]>([]),[draft,setDraft]=useState<Draft>(empty),[editing,setEditing]=useState<Tariff|null>(null);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("");
  async function refresh(){setLoading(true);setError("");try{setItems(await get<Tariff[]>(path));}catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(message(e));}finally{setLoading(false);}}
  useEffect(()=>{void refresh();},[]);
  function beginEdit(item:Tariff){setEditing(item);setDraft({route:item.route,component:item.component,amount:item.amount,currency:item.currency,sourceNote:item.sourceNote,active:item.active});setError("");setNotice("");}
  function cancelEdit(){setEditing(null);setDraft(empty());setError("");}
  async function save(event:React.FormEvent<HTMLFormElement>){event.preventDefault();if(busy)return;setBusy(true);setError("");setNotice("");
    try{
      const body={...draft,route:draft.route.trim(),amount:draft.amount.trim(),currency:draft.currency,sourceNote:draft.sourceNote.trim(),revision:editing?.revision??null};
      const saved=editing?await mutate<Tariff>(`${path}/${encodeURIComponent(editing.id)}`,"PUT",body):await mutate<Tariff>(path,"POST",body);
      setItems(current=>editing?current.map(item=>item.id===saved.id?saved:item):[saved,...current]);setDraft(empty());setEditing(null);setNotice(editing?"ტარიფი განახლდა. მანამდე შენახული მანქანების ხარჯები უცვლელია.":"ტარიფი დაემატა. მანქანის ხარჯთაღრიცხვაში მისი გამოყენება ცალკე უნდა დაადასტუროთ.");
    }catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof ApiError&&e.code==="TARIFF_ALREADY_EXISTS"?"ამ მარშრუტისა და ტრანსპორტის ტიპისთვის ტარიფი უკვე არსებობს.":message(e));}finally{setBusy(false);}
  }
  const valid=Boolean(draft.route.trim())&&/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(draft.amount)&&["USD","EUR","GEL"].includes(draft.currency);
  return <section className="transport-tariffs">
    <div className="heading"><div><h1>ტრანსპორტირების ტარიფები</h1><p>შეინახეთ მხოლოდ დადასტურებული მარშრუტები. ეს ცხრილი არსებულ განცხადებებს არ ცვლის; ტარიფის მანქანაზე გადატანა მანქანის ფორმიდან ცალკე ხდება.</p></div><button type="button" className="secondary" disabled={loading||busy} onClick={()=>void refresh()}>განახლება ↻</button></div>
    {error&&<div className="notice error" role="alert">{error}{error.includes("განახლეთ")&&<button type="button" className="secondary" disabled={busy} onClick={()=>void refresh()}>ტარიფების განახლება</button>}</div>}
    {notice&&<div className="notice success" role="status">{notice}</div>}
    <form className="transport-tariff-form" onSubmit={save}>
      <h2>{editing?"ტარიფის რედაქტირება":"ტარიფის დამატება"}</h2>
      <div className="transport-tariff-grid">
        <label>მარშრუტი *<input required maxLength={160} value={draft.route} disabled={busy} onChange={e=>setDraft({...draft,route:e.target.value})} placeholder="შეიყვანეთ დადასტურებული მარშრუტი"/></label>
        <label>ტრანსპორტი *<select value={draft.component} disabled={busy} onChange={e=>setDraft({...draft,component:e.target.value as Component})}><option value="INLAND">სახმელეთო</option><option value="OCEAN">საზღვაო</option></select></label>
        <label>თანხა *<input required inputMode="decimal" pattern="(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?" maxLength={15} value={draft.amount} disabled={busy} onChange={e=>setDraft({...draft,amount:e.target.value})} placeholder="მაგ. 0.00"/></label>
        <label>ვალუტა *<select value={draft.currency} disabled={busy} onChange={e=>setDraft({...draft,currency:e.target.value})}><option value="USD">USD</option><option value="EUR">EUR</option><option value="GEL">GEL</option></select></label>
        <label className="transport-tariff-note">ტარიფის წყარო / შიდა შენიშვნა<input maxLength={500} value={draft.sourceNote} disabled={busy} onChange={e=>setDraft({...draft,sourceNote:e.target.value})} placeholder="მაგ. გადამზიდავის მოქმედი შეთავაზება"/></label>
        {editing&&<label className="transport-tariff-active"><input type="checkbox" checked={draft.active} disabled={busy} onChange={e=>setDraft({...draft,active:e.target.checked})}/> ტარიფი აქტიურია</label>}
      </div>
      <div className="transport-tariff-actions"><button className="primary" disabled={busy||!valid}>{busy?"ინახება…":editing?"ცვლილების შენახვა":"ტარიფის დამატება"}</button>{editing&&<button type="button" className="secondary" disabled={busy} onClick={cancelEdit}>გაუქმება</button>}<small>ტარიფი ნაგულისხმევად არ იქმნება და ვალუტის კონვერტაცია არ სრულდება.</small></div>
    </form>
    <div className="transport-tariff-list" aria-busy={loading}><h2>შენახული ტარიფები</h2>{loading?<p role="status">იტვირთება…</p>:!items.length?<p className="transport-tariff-empty">ტარიფები ჯერ არ არის. პირველ რიგში გადაამოწმეთ გადამზიდავის თანხა და ვალუტა.</p>:<div className="table-wrap"><table><thead><tr><th>მარშრუტი</th><th>ტიპი</th><th>თანხა</th><th>სტატუსი</th><th>ბოლო განახლება</th><th>მოქმედება</th></tr></thead><tbody>{items.map(item=><tr key={item.id}><td><strong>{item.route}</strong>{item.sourceNote&&<small>{item.sourceNote}</small>}</td><td>{item.component==="INLAND"?"სახმელეთო":"საზღვაო"}</td><td>{item.amount} {item.currency}</td><td><span className={item.active?"badge published":"badge hidden"}>{item.active?"აქტიური":"გამორთული"}</span></td><td>{new Intl.DateTimeFormat("ka-GE",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Tbilisi"}).format(new Date(item.updatedAt))}{item.updatedBy&&<small>{item.updatedBy}</small>}</td><td><button type="button" className="secondary" disabled={busy} onClick={()=>beginEdit(item)}>რედაქტირება</button></td></tr>)}</tbody></table></div>}</div>
  </section>;
}
