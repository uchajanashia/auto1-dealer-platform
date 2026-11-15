import React, { lazy, memo, Suspense, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ApiError, BulkResult, get, Listing, ListingPage, message, mutate, statuses, User } from "./api";
import { useManheimStatus } from "./useManheimStatus";
import { ManheimImportProgress } from "./ManheimImportProgress";
import { BulkReport } from "./BulkReport";
import { useVehicleFilterOptions, VehicleFilterEditor } from "./VehicleFilterEditor";
import { blankGroup, FilterGroupDraft, filterGroups, groupError, groupSummary } from "./vehicleFilters";
import "./styles.css";
import "./dealer-workspace.css";
import { VehiclePhoto } from "./VehiclePhoto";
import type { RuleSeed } from "./automation";

const SiteContentEditor=lazy(()=>import("./SiteContentEditor").then(module=>({default:module.SiteContentEditor})));
const PricingPolicy=lazy(()=>import("./PricingPolicy").then(module=>({default:module.PricingPolicy})));
const TransportTariffs=lazy(()=>import("./TransportTariffs").then(module=>({default:module.TransportTariffs})));
const Enquiries=lazy(()=>import("./Enquiries").then(module=>({default:module.Enquiries})));
const Subscriptions=lazy(()=>import("./Subscriptions").then(module=>({default:module.Subscriptions})));
const ListingForm=lazy(()=>import("./ListingForm").then(module=>({default:module.ListingForm})));
const MediaLibrary=lazy(()=>import("./MediaLibrary").then(module=>({default:module.MediaLibrary})));
const ManheimSources=lazy(()=>import("./ManheimSources").then(module=>({default:module.ManheimSources})));
const SourceInventory=memo(lazy(()=>import("./SourceInventory").then(module=>({default:module.SourceInventory}))));
const ImportRules=memo(lazy(()=>import("./ImportRules").then(module=>({default:module.ImportRules}))));
const Overview=lazy(()=>import("./Overview").then(module=>({default:module.Overview})));

declare const __AUTO1_PUBLIC_SITE_URL__:string;

function Login({onLogin, initialMessage}: {onLogin:(user:User)=>void;initialMessage:string}) {
  const [error,setError] = useState(initialMessage), [busy,setBusy] = useState(false);
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form=event.currentTarget; const data=new FormData(form);
    setBusy(true); setError("");
    try {
      const user=await mutate<User>("/api/v1/auth/login","POST",new URLSearchParams({username:String(data.get("username")),password:String(data.get("password"))}));
      onLogin(user);
    } catch(err) {setError(err instanceof ApiError && err.status===401 ? "მომხმარებლის სახელი ან პაროლი არასწორია." : message(err));}
    finally {const password=form.elements.namedItem("password"); if(password instanceof HTMLInputElement) password.value="";setBusy(false);}
  }
  return <main className="login-page"><div className="login-box"><a href="/" className="brand"><img src="/assets/logo_AUTO1.png" width="1632" height="616" alt="AUTO1"/></a><h1>მართვის პანელი</h1><p>შედით თქვენი სამუშაო ანგარიშით.</p>
    {error && <div className="notice error" role="alert">{error}</div>}
    <form onSubmit={submit}><label>მომხმარებლის სახელი<input name="username" autoComplete="username" required autoFocus maxLength={100} disabled={busy} /></label>
      <label>პაროლი<input name="password" type="password" autoComplete="current-password" required maxLength={200} disabled={busy} /></label>
      <button className="primary" disabled={busy}>{busy ? "მიმდინარეობს შესვლა…" : "შესვლა"}</button></form>
  </div></main>;
}
function App() {
  const [user,setUser]=useState<User|null>(null),[checking,setChecking]=useState(true),[authMessage,setAuthMessage]=useState("");
  const [section,setSection]=useState("overview"),[page,setPage]=useState(0),[query,setQuery]=useState(""),[search,setSearch]=useState(""),[status,setStatus]=useState(""),[appliedStatus,setAppliedStatus]=useState("");
  const [data,setData]=useState<ListingPage|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[revision,setRevision]=useState(0);
  const [editor,setEditor]=useState<Listing|null|undefined>(undefined),[busyId,setBusyId]=useState<string|null>(null),[logoutBusy,setLogoutBusy]=useState(false);
  const [selected,setSelected]=useState<string[]>([]),[bulkReport,setBulkReport]=useState<BulkResult|null>(null),[bulkLabels,setBulkLabels]=useState<Record<string,string>>({});
  const [ruleSeed,setRuleSeed]=useState<RuleSeed|undefined>(),[ruleDirty,setRuleDirty]=useState(false),[siteDirty,setSiteDirty]=useState(false);
  const [filters,setFilters]=useState<FilterGroupDraft[]>(()=>[blankGroup()]),[appliedFilters,setAppliedFilters]=useState(filters);
  const filtersDirty=search!==query||status!==appliedStatus||JSON.stringify(filters)!==JSON.stringify(appliedFilters);
  const selectionLocked=loading||busyId!==null||filtersDirty;
  const canWrite=Boolean(user && ["OWNER","ADMIN","MANAGER"].includes(user.role));
  const expire=useCallback(()=>{setUser(null);setData(null);setEditor(undefined);setAuthMessage("სესია დასრულდა. ხელახლა შედით.");},[]);
  const published=useCallback(()=>setRevision(v=>v+1),[]);
  const showListings=useCallback(()=>{setSection("listings");setRevision(v=>v+1);},[]);
  const manheim=useManheimStatus(Boolean(user),expire);
  const choices=useVehicleFilterOptions(expire,"/api/v1/admin/listings/filter-options",Boolean(user&&section==="listings"&&editor===undefined),revision);
  useEffect(()=>{const controller=new AbortController(); get<User>("/api/v1/auth/me",controller.signal).then(setUser).catch(err=>{if(!(err instanceof ApiError && err.status===401) && !controller.signal.aborted)setAuthMessage(message(err));}).finally(()=>{if(!controller.signal.aborted)setChecking(false);});return()=>controller.abort();},[]);
  useEffect(()=>{
    if(!user || section!=="listings" || editor!==undefined)return;
    const controller=new AbortController();setLoading(true);setError("");setData(null);setSelected([]);
    mutate<ListingPage>("/api/v1/admin/listings/search","POST",{page,size:20,q:query,status:appliedStatus,filterGroups:filterGroups(appliedFilters)},15000,controller.signal).then(result=>{
      if(!controller.signal.aborted){if(result.items.length===0 && page>0){setPage(page-1);}else setData(result);}
    }).catch(err=>{if(controller.signal.aborted)return;if(err instanceof ApiError && err.status===401)expire();else setError(message(err));})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[user,section,page,query,appliedStatus,revision,editor,appliedFilters]);
  async function logout(){
    if((editor!==undefined||ruleDirty||siteDirty)&&!window.confirm("გამოხვიდეთ? შეუნახავი ცვლილებები დაიკარგება."))return;
    setLogoutBusy(true);
    try{await mutate<void>("/api/v1/auth/logout","POST");setUser(null);setData(null);setEditor(undefined);setAuthMessage("");setRuleSeed(undefined);setRuleDirty(false);}
    catch(err){if(err instanceof ApiError && err.status===401)expire();else setError(message(err));}
    finally{setLogoutBusy(false);}
  }
  async function action(listing:Listing,action:string){
    const labels:Record<string,string>={publish:"გამოქვეყნდეს საიტზე",hide:"დაიმალოს საიტიდან",delete:"წაიშალოს აქტიური მართვიდან (აღდგენა შესაძლებელი იქნება)",restore:"აღდგეს მონახაზად"};
    if(!window.confirm("„"+listing.title+"“ — "+labels[action]+"?"))return;
    setBusyId(listing.id);setError("");setNotice("");setBulkReport(null);
    try{await mutate<Listing>("/api/v1/admin/listings/"+encodeURIComponent(listing.id)+"/"+action,"POST",{revision:listing.revision});setNotice("ცვლილება შენახულია.");setRevision(r=>r+1);}
    catch(err){if(err instanceof ApiError && err.status===401)expire();else{setError(message(err));if(err instanceof ApiError && err.status===409)setRevision(r=>r+1);}}
    finally{setBusyId(null);}
  }
  async function bulk(action:"HIDE"|"DELETE"){
    const items=data?.items.filter(item=>selected.includes(item.id))??[];if(!items.length)return;
    if(!window.confirm(action==="HIDE"?`დაიმალოს საიტიდან ${items.length} მონიშნული მანქანა?`:`წაიშალოს ${items.length} მონიშნული განცხადება? აღდგენა შესაძლებელი იქნება; იმპორტი მათ თვითონ არ აღადგენს.`))return;
    setBusyId("bulk");setError("");setNotice("");setBulkReport(null);setBulkLabels(Object.fromEntries(items.map(item=>[item.id,item.title])));
    try{const result=await mutate<BulkResult>("/api/v1/admin/listings/bulk","POST",{action,items:items.map(({id,revision})=>({id,revision}))});setBulkReport(result);setSelected([]);setRevision(v=>v+1);}
    catch(err){if(err instanceof ApiError&&err.status===401)expire();else setError(message(err));}
    finally{setBusyId(null);}
  }
  function changeFilters(groups:FilterGroupDraft[]){setFilters(groups);setSelected([]);setBulkReport(null);setError("");}
  if(checking)return <main className="login-page"><p role="status">მოწმდება სესია…</p></main>;
  if(!user)return <Login initialMessage={authMessage} onLogin={value=>{setUser(value);setAuthMessage("");setSection("overview");setError("");}}/>;
  const sections=[{id:"overview",label:"მთავარი",items:[["overview","მიმოხილვა"]]},
    {id:"vehicles",label:"მანქანები",items:[["listings","საიტზე"],["inventory","მარაგი"]]},
    {id:"automation",label:"ავტომატიზაცია",items:[["rules","წესები"]]},
    ...(canWrite?[{id:"requests",label:"მოთხოვნები",items:[["enquiries","კლიენტები"],["subscriptions","გამოწერები"]]},
    {id:"site",label:"საიტი",items:[["content","გვერდების მართვა"],["media","ფოტოების საცავი"]]}]:[]),
    {id:"settings",label:"პარამეტრები",items:[["sources","წყაროები"],...(user.role==="OWNER"?[["pricing","ფასნამატი"]]:[]),...(["OWNER","ADMIN"].includes(user.role)?[["tariffs","ტრანსპორტირება"]]:[])]}];
  const activeGroup=sections.find(group=>group.items.some(([id])=>id===section))??sections[0];
  function navigate(id:string){if(id===section)return;if((editor!==undefined||ruleDirty||siteDirty)&&!window.confirm("გამოხვიდეთ? შეუნახავი ცვლილებები დაიკარგება."))return;setSection(id);setEditor(undefined);setRuleDirty(false);setSiteDirty(false);setRuleSeed(undefined);setSelected([]);setBulkReport(null);setError("");setNotice("");}
  function automate(seed:RuleSeed){setRuleSeed(seed);setSection("rules");}
  const chosen=data?.items.filter(item=>selected.includes(item.id))??[];
  return <div className="shell"><aside><a href="/" className="brand"><img src="/assets/logo_AUTO1.png" width="1632" height="616" alt="AUTO1"/><small>მართვის სივრცე</small></a>
    <nav aria-label="მართვის განყოფილებები" className="primary-navigation">{sections.map(group=><button key={group.id} className={activeGroup.id===group.id?"active":""} aria-current={activeGroup.id===group.id?"page":undefined} disabled={busyId!==null} onClick={()=>navigate(group.items[0][0])}>{group.label}</button>)}</nav>
    <details className="workspace-shortcuts"><summary>სხვა ხელსაწყოები ↗</summary><nav aria-label="AUTO1 სამუშაო სივრცე" className="workspace-links"><a href="https://auto1.187.127.89.94.sslip.io/crm" target="_blank" rel="noopener noreferrer">CRM ↗</a><a href="https://auto1.187.127.89.94.sslip.io/calculator" target="_blank" rel="noopener noreferrer">კალკულატორი ↗</a><a href="https://auto1.187.127.89.94.sslip.io/team" target="_blank" rel="noopener noreferrer">თანამშრომლები ↗</a></nav></details>
    <div className="sidebar-note">AUTO1<span>ავტომობილების მართვა</span></div></aside>
    <main><header className="topbar"><span>AUTO1 / {activeGroup.label}</span><div className="account"><span>{user.username}<small>{{OWNER:"მფლობელი",ADMIN:"ადმინისტრატორი",MANAGER:"მენეჯერი",ANALYST:"ანალიტიკოსი"}[user.role]}</small></span><button onClick={logout} disabled={logoutBusy}>{logoutBusy?"…":"გასვლა"}</button></div></header>
    <div className="workspace">{activeGroup.items.length>1&&<nav className="section-tabs" aria-label={activeGroup.label}>{activeGroup.items.map(([id,label])=><button key={id} className={section===id?"active":""} aria-current={section===id?"page":undefined} disabled={busyId!==null} onClick={()=>navigate(id)}>{label}</button>)}</nav>}<Suspense fallback={<p role="status">განყოფილება იტვირთება…</p>}>
      {section!=="sources"&&manheim.showOutsideSources&&manheim.run&&<ManheimImportProgress run={manheim.run} updatedAt={manheim.updatedAt} error={manheim.error} demo={manheim.status?.demoMode}/>}
      {section==="overview" ? <Overview user={user} monitor={manheim} onExpired={expire}/> : section==="listings" && editor!==undefined ? <ListingForm listing={editor} onClose={()=>{if(window.confirm("დაბრუნდეთ სიაში? შეუნახავი ცვლილებები დაიკარგება."))setEditor(undefined);}} onSaved={()=>{setEditor(undefined);setNotice("ავტომობილი შენახულია.");setRevision(r=>r+1);}} onExpired={expire} canApplyPricingRule={user.role==="OWNER"} canManageTransportTariffs={["OWNER","ADMIN"].includes(user.role)}/>
      : section==="listings" ? <>
        <div className="heading"><div><h1>საიტის მანქანები</h1></div>{canWrite && <button className="primary" onClick={()=>{setEditor(null);setNotice("");}}>+ დამატება</button>}</div>
        {error && <div className="notice error" role="alert">{error}</div>}{notice && <div className="notice success" role="status">{notice}</div>}
        <BulkReport result={bulkReport} labels={bulkLabels}/>
        <form className="inventory-grouped-filters" onSubmit={event=>{event.preventDefault();const problem=groupError(filters);if(problem){setError(problem);return;}setSearch(search.trim());setQuery(search.trim());setAppliedStatus(status);setAppliedFilters(filters);setSelected([]);setBulkReport(null);setError("");setPage(0);}}>
          <div className="inventory-search-row"><label>ძიება<input value={search} disabled={busyId!==null} onChange={event=>{setSearch(event.target.value);setSelected([]);setBulkReport(null);}} placeholder="სათაური, მარკა ან მოდელი" maxLength={100}/></label>
          <label>სტატუსი<select aria-label="სტატუსი" value={status} disabled={busyId!==null} onChange={event=>{setStatus(event.target.value);setSelected([]);setBulkReport(null);}}><option value="">ყველა სტატუსი</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
          <VehicleFilterEditor groups={filters} onChange={changeFilters} options={choices.options} state={choices.state} disabled={busyId!==null}/>
          <div className="filter-submit-row">{["OWNER","ADMIN"].includes(user.role)&&<button type="button" className="secondary" disabled={selectionLocked||Boolean(query)||!filterGroups(appliedFilters).length} title="წესისთვის გამოიყენეთ მარკის, მოდელისა და წლის ფილტრები; ტექსტური ძიება გაასუფთავეთ." onClick={()=>automate({filterGroups:filterGroups(appliedFilters),action:"HIDE"})}>ფილტრით წესის შექმნა</button>}<button className="primary" disabled={loading||busyId!==null}>მანქანების ნახვა</button><button type="button" className="secondary" disabled={loading||busyId!==null} onClick={()=>{const next=[blankGroup()];setFilters(next);setAppliedFilters(next);setSearch("");setQuery("");setStatus("");setAppliedStatus("");setPage(0);setSelected([]);setBulkReport(null);setError("");}}>გასუფთავება</button><button type="button" className="secondary" onClick={()=>{setSelected([]);setRevision(r=>r+1);}} disabled={loading||busyId!==null}>განახლება ↻</button>{filtersDirty&&<span role="status">ფილტრი შეცვლილია — შედეგებისთვის დააჭირეთ „მანქანების ნახვას“.</span>}</div>
        </form>
        {!filtersDirty&&filterGroups(appliedFilters).length>0&&<p className="filter-applied">ძიება: {appliedFilters.map(groupSummary).join(" ან ")}</p>}
        {canWrite&&selected.length>0&&<div className="bulk-actions"><span>მონიშნულია: {selected.length}<small>მხოლოდ მიმდინარე გვერდზე</small></span><button className="secondary" disabled={selectionLocked||!chosen.length||chosen.some(item=>item.status!=="PUBLISHED")} onClick={()=>bulk("HIDE")}>მონიშნულის დამალვა</button><button className="secondary" disabled={selectionLocked||!chosen.length||chosen.some(item=>item.status==="DELETED")} onClick={()=>bulk("DELETE")}>მონიშნულის წაშლა</button></div>}
        <div className="table-wrap" aria-busy={loading}>
          <table><thead><tr>{canWrite&&<th className="selection-cell"><input type="checkbox" aria-label="ამ გვერდის ყველა განცხადების მონიშვნა" checked={Boolean(data?.items.length&&selected.length===data.items.length)} disabled={selectionLocked||!data?.items.length} onChange={e=>setSelected(e.target.checked?data!.items.map(item=>item.id):[])}/></th>}<th>ავტომობილი</th><th>ფასი</th><th>სტატუსი</th><th>მოქმედებები</th></tr></thead><tbody>
            {data?.items.map(listing=><tr key={listing.id}>{canWrite&&<td className="selection-cell"><input type="checkbox" aria-label={"მონიშვნა: "+listing.title} checked={selected.includes(listing.id)} disabled={selectionLocked} onChange={e=>setSelected(ids=>e.target.checked?[...ids,listing.id]:ids.filter(id=>id!==listing.id))}/></td>}<td><div className="listing-identity"><div className="listing-thumb"><VehiclePhoto url={listing.imageUrl} title={listing.title}/></div><div><strong>{listing.title}</strong><small>{[listing.make,listing.model,listing.year].filter(Boolean).join(" · ")}</small></div></div></td>
              <td className="nowrap">{listing.price && listing.currency ? listing.price+" "+listing.currency:"—"}</td><td><span className={"badge "+listing.status.toLowerCase()}>{statuses[listing.status]}</span></td>
              <td><div className="row-actions">{canWrite ? <>{listing.status!=="DELETED" && <button disabled={busyId!==null} onClick={()=>setEditor(listing)}>რედაქტირება</button>}
                <details className="row-overflow"><summary aria-label={listing.title+" — სხვა მოქმედებები"}>⋯</summary>{listing.status==="DRAFT" && <button disabled={busyId!==null} onClick={()=>action(listing,"publish")}>გამოქვეყნება</button>}
                {listing.status==="PUBLISHED" && <button disabled={busyId!==null} onClick={()=>action(listing,"hide")}>დამალვა</button>}
                {["DELETED","HIDDEN"].includes(listing.status) && <button disabled={busyId!==null} onClick={()=>action(listing,"restore")}>აღდგენა</button>}
                {listing.status!=="DELETED" && <button className="danger-text" disabled={busyId!==null} onClick={()=>action(listing,"delete")}>წაშლა</button>}</details></>:<span className="muted">მხოლოდ ნახვა</span>}</div></td></tr>)}
            {!data?.items.length && <tr><td colSpan={canWrite?5:4} className="empty-table">{loading?"იტვირთება…":error?"მონაცემების ჩატვირთვა ვერ მოხერხდა.":"ავტომობილები ვერ მოიძებნა."}</td></tr>}
          </tbody></table>
        </div>
        <div className="pagination"><span aria-live="polite">{loading?"იტვირთება…":(data?.total ?? 0)+" ავტომობილი"}</span><div><button className="secondary" disabled={loading||busyId!==null||page===0} onClick={()=>{setSelected([]);setPage(p=>p-1);}}>← წინა</button><span>{page+1}</span><button className="secondary" disabled={loading||busyId!==null||!data||(page+1)*20>=data.total} onClick={()=>{setSelected([]);setPage(p=>p+1);}}>შემდეგი →</button></div></div>
      </> : section==="sources" ? <ManheimSources user={user} onExpired={expire} onInventory={()=>setSection("inventory")} monitor={manheim}/>
        : section==="enquiries" ? <Enquiries onExpired={expire}/>
        : section==="subscriptions" ? <Subscriptions onExpired={expire}/>
        : section==="content" ? <SiteContentEditor publicSiteUrl={__AUTO1_PUBLIC_SITE_URL__||undefined} onDirtyChange={setSiteDirty} onExpired={expire} canPublish={["OWNER","ADMIN"].includes(user.role)}/>
        : section==="media"&&canWrite ? <MediaLibrary onExpired={expire}/>
        : section==="pricing"&&user.role==="OWNER" ? <PricingPolicy onExpired={expire}/>
        : section==="tariffs"&&["OWNER","ADMIN"].includes(user.role) ? <TransportTariffs onExpired={expire}/>
        : section==="rules" ? <ImportRules user={user} onExpired={expire} seed={ruleSeed} onDirtyChange={setRuleDirty}/>
        : <SourceInventory user={user} onExpired={expire} onPublished={published} onListings={showListings} onAutomate={automate}/>}
    </Suspense></div></main></div>;
}
createRoot(document.getElementById("root")!).render(<React.StrictMode><App/></React.StrictMode>);
