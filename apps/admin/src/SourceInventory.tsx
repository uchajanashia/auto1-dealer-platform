import { useEffect, useRef, useState } from "react";
import { ApiError, BulkResult, get, Listing, mutate, statuses, User } from "./api";
import { BulkReport } from "./BulkReport";
import { dateLabel, SourceListing, SourcePage, sourceError, stateLabel } from "./manheim";
import { useVehicleFilterOptions, VehicleFilterEditor } from "./VehicleFilterEditor";
import { blankGroup, FilterGroupDraft, filterGroups, groupError, groupSummary } from "./vehicleFilters";
import type { RuleSeed } from "./automation";
import { VehiclePhoto } from "./VehiclePhoto";

type Explanation={matchingRules:{id:string;name:string;action:string}[];manuallyExcluded:boolean;hiddenOrDeleted:boolean;lastAction:string|null;lastRule:string|null};
const PAGE_SIZE=100;
const numberLabel=(value:number)=>value.toLocaleString("en-US");
const blankFilters=()=>({q:"",excluded:"false",groups:[blankGroup()]});
export function SourceInventory({user,onExpired,onPublished,onListings,onAutomate}:{user:User;onExpired:()=>void;onPublished:()=>void;onListings:()=>void;onAutomate:(seed:RuleSeed)=>void}){
  const [page,setPage]=useState(0),[filters,setFilters]=useState(blankFilters),[applied,setApplied]=useState(blankFilters),[reload,setReload]=useState(0);
  const [explanation,setExplanation]=useState<Explanation|null>(null);
  const [data,setData]=useState<SourcePage|null>(null),[detailItem,setDetailItem]=useState<SourceListing|null>(null);
  const [selected,setSelected]=useState<string[]>([]),[report,setReport]=useState<BulkResult|null>(null),[reportLabels,setReportLabels]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(false),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const expire=useRef(onExpired);expire.current=onExpired;
  const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const detailRequest=useRef<AbortController|null>(null);useEffect(()=>()=>detailRequest.current?.abort(),[]);
  const canAutomate=["OWNER","ADMIN"].includes(user.role);
  const canWrite=["OWNER","ADMIN","MANAGER"].includes(user.role),locked=loading||busy!==null;
  const choices=useVehicleFilterOptions(onExpired,undefined,true,reload);
  const dirty=JSON.stringify(filters)!==JSON.stringify(applied),selectionLocked=locked||dirty;
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError("");setData(null);setSelected([]);
    mutate<SourcePage>("/api/v1/admin/source-listings/search","POST",{page,size:PAGE_SIZE,source:"manheim",q:applied.q,excluded:applied.excluded,filterGroups:filterGroups(applied.groups)},15000,controller.signal).then(value=>{
      if(!controller.signal.aborted){if(!value.items.length&&page>0)setPage(p=>p-1);else setData(value);}
    }).catch(err=>{if(!controller.signal.aborted){if(err instanceof ApiError&&err.status===401)expire.current();else setError(sourceError(err));}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[page,applied,reload]);
  function change(key:"q"|"excluded",value:string){setFilters(old=>({...old,[key]:value}));setSelected([]);setReport(null);}
  function changeGroups(groups:FilterGroupDraft[]){setFilters(old=>({...old,groups}));setSelected([]);setReport(null);setError("");}
  async function detail(item:SourceListing){
    detailRequest.current?.abort();const controller=new AbortController();detailRequest.current=controller;setBusy(item.id);setError("");setExplanation(null);
    try{const value=await get<SourceListing>("/api/v1/admin/source-listings/"+encodeURIComponent(item.id),controller.signal);if(!controller.signal.aborted){setDetailItem(value);try{const reason=await get<Explanation>("/api/v1/admin/source-listings/"+encodeURIComponent(item.id)+"/automation",controller.signal);if(!controller.signal.aborted)setExplanation(reason);}catch(err){if(err instanceof ApiError&&err.status===401)expire.current();}}}
    catch(err){if(!controller.signal.aborted){if(err instanceof ApiError&&err.status===401)expire.current();else setError(sourceError(err));}}
    finally{if(!controller.signal.aborted)setBusy(null);}
  }
  async function publish(item:SourceListing){
    if(!window.confirm("„"+item.title+"“ — გამოქვეყნდეს AUTO1-ის საიტზე?"))return;
    setBusy(item.id);setError("");setNotice("");setReport(null);
    try{const result=await mutate<Listing>("/api/v1/admin/source-listings/"+encodeURIComponent(item.id)+"/publish","POST",{revision:item.revision});if(mounted.current){setNotice(result.status==="PUBLISHED"?"ავტომობილი გამოქვეყნებულია საიტზე.":"არსებული განცხადება მართეთ საიტის მანქანებში.");setDetailItem(null);setReload(v=>v+1);onPublished();}}
    catch(err){if(mounted.current){if(err instanceof ApiError&&err.status===401)expire.current();else{setError(sourceError(err));if(err instanceof ApiError&&err.status===409){setDetailItem(null);setReload(v=>v+1);}}}}
    finally{if(mounted.current)setBusy(null);}
  }
  async function bulk(action:"PUBLISH"|"EXCLUDE"|"RESTORE",items:SourceListing[]){
    if(!items.length)return;
    const prompt=action==="PUBLISH"?`გამოქვეყნდეს ${items.length} მონიშნული მანქანა საიტზე?`:action==="EXCLUDE"?`${items.length} მანქანა ამოიღოთ მარაგიდან? განმეორებითი იმპორტი მათ არ დააბრუნებს. უკვე გამოქვეყნებული განცხადებები ცალკე, საიტის მანქანებში იმართება.`:`${items.length} მანქანა დაბრუნდეს მარაგში? საიტის დამალული ან წაშლილი განცხადებები არ აღდგება.`;
    if(!window.confirm(prompt))return;
    setBusy("bulk");setError("");setNotice("");setReport(null);setReportLabels(Object.fromEntries(items.map(item=>[item.id,item.title+" · "+item.externalListingId])));
    try{const value=await mutate<BulkResult>("/api/v1/admin/source-listings/bulk","POST",{action,items:items.map(({id,revision,managementRevision})=>({id,revision,managementRevision}))});if(mounted.current){setReport(value);setDetailItem(null);setSelected([]);setReload(v=>v+1);onPublished();}}
    catch(err){if(mounted.current){if(err instanceof ApiError&&err.status===401)expire.current();else setError(sourceError(err));}}
    finally{if(mounted.current)setBusy(null);}
  }
  const chosen=data?.items.filter(item=>selected.includes(item.id))??[];
  function actions(item:SourceListing){return <div className="row-actions">
    {item.publicListingId?<><span className={"badge "+(item.publicationStatus??"").toLowerCase()}>{item.publicationStatus?statuses[item.publicationStatus]:"დაკავშირებულია"}</span><button onClick={onListings}>საიტის მანქანებში →</button></>:canWrite&&!item.excluded?<button disabled={busy!==null||item.sourceState!=="ACTIVE"} onClick={()=>publish(item)}>გამოქვეყნება</button>:null}
    {canWrite&&<button className={item.excluded?"":"danger-text"} disabled={busy!==null} onClick={()=>bulk(item.excluded?"RESTORE":"EXCLUDE",[item])}>{item.excluded?"მარაგში დაბრუნება":"მარაგიდან ამოღება"}</button>}
    {canAutomate&&<button disabled={busy!==null} onClick={()=>onAutomate({sourceIds:[item.id],action:"EXCLUDE"})}>გამონაკლისის წესი</button>}
    {!canWrite&&!item.publicListingId&&<span className="muted">მხოლოდ ნახვა</span>}
  </div>;}
  function pagination(){return <div className="pagination inventory-pagination"><span>{loading?"იტვირთება…":data?`${numberLabel(data.total)} შენახული მანქანა · ${data.items.length?numberLabel(page*PAGE_SIZE+1):0}–${numberLabel(page*PAGE_SIZE+data.items.length)}`:"მარაგი მიუწვდომელია"}<small>100 მანქანა გვერდზე</small></span><div><button className="secondary" disabled={locked||page===0} onClick={()=>{setSelected([]);setPage(p=>p-1);}}>← წინა</button><span>{page+1}{data?" / "+Math.max(1,Math.ceil(data.total/PAGE_SIZE)):""}</span><button className="secondary" disabled={locked||!data||(page+1)*PAGE_SIZE>=data.total} onClick={()=>{setSelected([]);setPage(p=>p+1);}}>შემდეგი →</button></div></div>;}
  return <section className="source-inventory">
    <div className="heading"><div><h1>წყაროს მარაგი</h1></div><button className="secondary" onClick={()=>{setDetailItem(null);setSelected([]);setReload(v=>v+1);}} disabled={locked}>განახლება ↻</button></div>
    {error&&<div className="notice error" role="alert">{error}</div>}{notice&&<div className="notice success" role="status">{notice}</div>}<BulkReport result={report} labels={reportLabels}/>
    {detailItem?<section className="source-section">
      <div className="heading"><div><h2>{detailItem.title}</h2><p>Manheim · {detailItem.externalListingId}</p></div><button className="secondary" onClick={()=>setDetailItem(null)} disabled={busy!==null}>← მარაგში დაბრუნება</button></div>
      {detailItem.excluded&&<p className="notice">ეს მანქანა მარაგიდან ამოღებულია. ხელახლა წამოღება მას ავტომატურად არ დააბრუნებს.</p>}
      <div className="inventory-detail-photo"><VehiclePhoto key={detailItem.id} url={detailItem.imageUrl} title={detailItem.title} eager/></div>
      <dl className="source-facts">{[["მარკა",detailItem.make],["მოდელი",detailItem.model],["წელი",detailItem.year],["გარბენი, კმ",detailItem.mileageKm],["ფასი",detailItem.price&&detailItem.currency?detailItem.price+" "+detailItem.currency:null],["საწვავი",detailItem.fuelType],["ტრანსმისია",detailItem.transmission],["მდებარეობა",detailItem.location],["წყაროს ბოლო სტატუსი",stateLabel(detailItem.sourceState)],["ბოლო განახლება",dateLabel(detailItem.observedAt)]].map(([label,value])=><div key={String(label)}><dt>{label}</dt><dd>{value===null||value===""?"არ არის მითითებული":value}</dd></div>)}</dl>
      {explanation&&<section className="vehicle-automation-reason"><h3>ავტომატიზაცია</h3>{explanation.lastAction&&<p>ბოლო მოქმედება: {["SOURCE_PUBLISH","PUBLISH"].includes(explanation.lastAction)?"გამოქვეყნდა":explanation.lastAction==="HIDE"?"მოიხსნა საიტიდან":explanation.lastAction==="DELETE"?"წაიშალა":explanation.lastAction==="SOURCE_EXCLUDE"?"გამოირიცხა":explanation.lastAction==="RESTORE"?"აღდგა მონახაზად":"აღდგა მარაგში"} · {explanation.lastRule??"ხელით"}</p>}{explanation.manuallyExcluded&&<p>ხელით გამორიცხულია — ავტომატურად არ გამოქვეყნდება.</p>}{explanation.hiddenOrDeleted&&<p>ავტომატურად არ აღდგება.</p>}{explanation.matchingRules.length?<ul>{explanation.matchingRules.map(r=><li key={r.id}>{r.name} · {r.action==="PUBLISH"?"გამოქვეყნება":r.action==="HIDE"?"მოხსნა":r.action==="EXCLUDE"?"გამონაკლისი":"დასამტკიცებელი"}</li>)}</ul>:<p>არცერთი ჩართული წესი არ მოიცავს.</p>}</section>}{detailItem.description&&<p className="source-description">{detailItem.description}</p>}<div className="source-actions">{actions(detailItem)}</div>
    </section>:<>
      <form className="inventory-grouped-filters" onSubmit={event=>{event.preventDefault();const problem=groupError(filters.groups);if(problem){setError(problem);return;}const next={...filters,q:filters.q.trim()};setFilters(next);setPage(0);setSelected([]);setReport(null);setError("");setApplied(next);}}>
        <div className="inventory-search-row"><label>მარაგის ძიება<input value={filters.q} maxLength={120} placeholder="სათაური, მარკა ან მოდელი" onChange={e=>change("q",e.target.value)} disabled={busy!==null}/></label>
        <label>მარაგის მდგომარეობა<select value={filters.excluded} onChange={e=>change("excluded",e.target.value)} disabled={busy!==null}><option value="false">მარაგში მყოფი</option><option value="true">მარაგიდან ამოღებული</option><option value="all">ყველა</option></select></label></div>
        <VehicleFilterEditor groups={filters.groups} onChange={changeGroups} options={choices.options} state={choices.state} disabled={busy!==null}/>
        <div className="filter-submit-row">{canAutomate&&<button type="button" className="secondary" disabled={locked||dirty||Boolean(applied.q)||!filterGroups(applied.groups).length} title="წესისთვის გამოიყენეთ მარკის, მოდელისა და წლის ფილტრები; ტექსტური ძიება გაასუფთავეთ." onClick={()=>onAutomate({filterGroups:filterGroups(applied.groups),action:"PUBLISH"})}>ფილტრით წესის შექმნა</button>}<button className="primary" disabled={locked}>მანქანების ნახვა</button><button type="button" className="secondary" disabled={locked} onClick={()=>{const next=blankFilters();setFilters(next);setApplied(next);setPage(0);setSelected([]);setReport(null);setError("");}}>გასუფთავება</button>{dirty&&<span role="status">ფილტრი შეცვლილია — შედეგებისთვის დააჭირეთ „მანქანების ნახვას“.</span>}</div>
      </form>
      {!dirty&&filterGroups(applied.groups).length>0&&<p className="filter-applied">ძიება: {applied.groups.map(groupSummary).join(" ან ")}</p>}
      {canWrite&&selected.length>0&&<div className="bulk-actions"><span>მონიშნულია: {selected.length} <small>მხოლოდ მიმდინარე გვერდზე</small></span><button className="primary" disabled={selectionLocked||!chosen.length||chosen.some(item=>item.excluded||item.sourceState!=="ACTIVE"||Boolean(item.publicListingId))} onClick={()=>bulk("PUBLISH",chosen)}>მონიშნულის გამოქვეყნება</button><button className="secondary" disabled={selectionLocked||!chosen.length||chosen.some(item=>item.excluded)} onClick={()=>bulk("EXCLUDE",chosen)}>მონიშნულის ამოღება</button>{canAutomate&&<button className="secondary" disabled={selectionLocked||!chosen.length} onClick={()=>onAutomate({sourceIds:chosen.map(i=>i.id),action:"EXCLUDE"})}>გამონაკლისის წესი</button>}{applied.excluded!=="false"&&<button className="secondary" disabled={selectionLocked||!chosen.length||chosen.some(item=>!item.excluded)} onClick={()=>bulk("RESTORE",chosen)}>მონიშნულის დაბრუნება</button>}</div>}
      {pagination()}
      {canWrite&&<label className="check-label inventory-select-all"><input type="checkbox" aria-label="ამ გვერდის ყველა მანქანის მონიშვნა" checked={Boolean(data?.items.length&&selected.length===data.items.length)} disabled={selectionLocked||!data?.items.length} onChange={e=>setSelected(e.target.checked?data!.items.map(item=>item.id):[])}/>ამ გვერდის ყველა მანქანის მონიშვნა</label>}
      <div className="inventory-grid" aria-label="მანქანები მარაგში" aria-busy={loading}>
        {data?.items.map((item,index)=><article className={"inventory-card"+(selected.includes(item.id)?" is-selected":"")} key={item.id}>
          <div className="inventory-card-media">
            <button className="inventory-photo-button" aria-label={"დეტალები: "+item.title+" · "+item.externalListingId} disabled={busy!==null} onClick={()=>detail(item)}><VehiclePhoto url={item.imageUrl} title={item.title} eager={index<8}/></button>
            {canWrite&&<label className="inventory-card-select"><input type="checkbox" aria-label={"მონიშვნა: "+item.externalListingId} checked={selected.includes(item.id)} disabled={selectionLocked} onChange={e=>setSelected(ids=>e.target.checked?[...ids,item.id]:ids.filter(id=>id!==item.id))}/></label>}
            {(item.excluded||item.sourceState!=="ACTIVE"||item.publicListingId)&&<span className={"badge inventory-card-status "+(item.excluded?"deleted":(item.publicationStatus??"").toLowerCase())}>{item.excluded?"ამოღებულია":item.publicationStatus?statuses[item.publicationStatus]:stateLabel(item.sourceState)}</span>}
          </div>
          <div className="inventory-card-body">
            <button className="inventory-card-title" title={item.title} disabled={busy!==null} onClick={()=>detail(item)}>{[item.year,item.make,item.model].filter(Boolean).join(" ")||item.title}</button>
            <div className="inventory-card-meta"><span>{item.mileageKm!==null?numberLabel(item.mileageKm)+" კმ":"გარბენი —"}</span><span title={item.location}>{item.location||"მდებარეობა —"}</span><span title={"ბოლოს შემოწმდა: "+dateLabel(item.observedAt)}>ბოლოს შემოწმდა: {dateLabel(item.observedAt)}</span></div>
            <div className="inventory-card-price">{item.price!==null&&item.currency?numberLabel(Number(item.price))+" "+item.currency:"ფასი არ არის"}</div>
            <div className="inventory-card-footer"><small title={"ლოტი: "+item.externalListingId}>{item.externalListingId}</small>{item.publicListingId?<button disabled={busy!==null} onClick={onListings}>საიტზე →</button>:canWrite&&!item.excluded?<button disabled={busy!==null||item.sourceState!=="ACTIVE"} onClick={()=>publish(item)}>გამოქვეყნება</button>:<button disabled={busy!==null} onClick={()=>detail(item)}>დეტალები</button>}</div>
          </div>
        </article>)}
      </div>
      {!data?.items.length&&<p className="empty-table" role="status">{loading?"მარაგი იტვირთება…":error?"მარაგის ჩატვირთვა ვერ მოხერხდა.":"ამ ფილტრებით მანქანები ვერ მოიძებნა."}</p>}
      {Boolean(data?.items.length)&&pagination()}
      <details className="automation-help"><summary>მარაგის მართვის შესახებ</summary><p className="source-explanation">გამოქვეყნებული მანქანების ფასი და სტატუსი ცალკე, „საიტის მანქანებში“ იმართება. მარაგიდან ამოღება უკვე გამოქვეყნებულ განცხადებას არ შლის.</p></details>
    </>}
  </section>;
}
