import { useEffect, useRef, useState } from "react";
import { ApiError, mutate, User } from "./api";
import { dateLabel, ManheimRun, ManheimStatus, running, sourceError, stateLabel } from "./manheim";
import { useManheimReconnect } from "./useManheimReconnect";
import { ManheimMonitor } from "./useManheimStatus";
import { ManheimImportProgress } from "./ManheimImportProgress";
import { ManheimRunHistory } from "./ManheimRunHistory";
import { OtherSources } from "./OtherSources";

const path="/api/v1/admin/sources/manheim";
export function ManheimSources({user,onExpired,onInventory,monitor}:{user:User;onExpired:()=>void;onInventory:()=>void;monitor:ManheimMonitor}){
  const {status,run,loading}=monitor;
  const [busy,setBusy]=useState("");
  const [error,setError]=useState(""),[notice,setNotice]=useState("");
  const [stoppingRun,setStoppingRun]=useState<string|null>(null);
  const [scheduleEnabled,setScheduleEnabled]=useState(false),[interval,setIntervalValue]=useState("15");
  const scheduleDirty=useRef(false),expire=useRef(onExpired);expire.current=onExpired;
  const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const owner=user.role==="OWNER",canSync=["OWNER","ADMIN"].includes(user.role);
  const active=running(run),unavailable=loading||busy!=="";
  const limited=Boolean(status?.connected&&status.state==="ERROR"&&run?.state==="LIMIT_REACHED");
  const connectionIssue=Boolean(status?.connected&&status.state==="ERROR"&&!limited);
  const canStart=Boolean(status?.connected&&status.endpointConfigured&&["READY","ERROR","RATE_LIMITED"].includes(status.state));
  function accept(value:ManheimStatus){
    monitor.accept(value);
    if(!scheduleDirty.current&&value.schedule){setScheduleEnabled(value.schedule.enabled);setIntervalValue(String(value.schedule.intervalMinutes));}
  }
  function failure(err:unknown){if(err instanceof ApiError&&err.status===401)expire.current();else setError(sourceError(err));}
  const reconnect=useManheimReconnect({enabled:Boolean(owner&&status&&!status.demoMode&&status.browserReconnectAvailable),status,
    onConnected:accept,onExpired:()=>expire.current(),onBusy:value=>setBusy(value?"browser":"")});
  useEffect(()=>{
    if(!scheduleDirty.current&&status?.schedule){setScheduleEnabled(status.schedule.enabled);setIntervalValue(String(status.schedule.intervalMinutes));}
  },[status]);
  async function connect(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();const form=event.currentTarget,data=new FormData(form);
    let password=String(data.get("password")??"");const username=String(data.get("username")??"").trim();
    const field=form.elements.namedItem("password");if(field instanceof HTMLInputElement)field.value="";
    setBusy("connect");setError("");setNotice("");
    try{const value=await mutate<ManheimStatus>(path+"/connect","POST",{username,password},45000);if(mounted.current){accept(value);setNotice("Manheim დაკავშირებულია. შეგიძლიათ დაიწყოთ მანქანების წამოღება.");}}
    catch(err){if(mounted.current)failure(err);}finally{password="";if(mounted.current)setBusy("");}
  }
  async function disconnect(){
    if(!window.confirm("გაითიშოს Manheim-თან კავშირი? ავტომატური წამოღება შეჩერდება. არსებული მანქანები დარჩება."))return;
    setBusy("disconnect");setError("");setNotice("");
    try{const value=await mutate<ManheimStatus>(path+"/disconnect","POST",{});if(mounted.current){scheduleDirty.current=false;accept(value);setNotice("კავშირი გათიშულია. არსებული მანქანები შენარჩუნებულია.");}}
    catch(err){if(mounted.current)failure(err);}finally{if(mounted.current)setBusy("");}
  }
  async function start(){
    setBusy("start");setError("");setNotice("");
    try{const value=await mutate<ManheimRun>(path+"/sync","POST");if(mounted.current)monitor.acceptRun(value);}
    catch(err){if(mounted.current)failure(err);}finally{if(mounted.current)setBusy("");}
  }
  async function recover(action:"stop"|"retry"){
    if(!run)return;
    const id=run.id;setBusy(action);setError("");setNotice("");
    try{
      const value=await mutate<ManheimRun>(path+"/runs/"+encodeURIComponent(id)+"/"+action,"POST");
      if(mounted.current){monitor.acceptRun(value);if(action==="stop")setStoppingRun(id);
        setNotice(action==="stop"?"გაჩერება მოთხოვნილია. მიმდინარე მოთხოვნის დასრულებას შეიძლება რამდენიმე წამი დასჭირდეს; შენახული მანქანები დარჩება.":"ახალი წამოღება დაიწყო. უკვე შენახული მანქანები შენარჩუნებულია.");}
    }catch(err){if(mounted.current)failure(err);}finally{if(mounted.current)setBusy("");}
  }
  async function schedule(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy("schedule");setError("");setNotice("");
    try{const value=await mutate<ManheimStatus>(path+"/schedule","PUT",{enabled:scheduleEnabled,intervalMinutes:Number(interval)});if(mounted.current){scheduleDirty.current=false;accept(value);setNotice(scheduleEnabled?"ავტომატური წამოღება ჩართულია.":"ავტომატური წამოღება გამორთულია.");}}
    catch(err){if(mounted.current)failure(err);}finally{if(mounted.current)setBusy("");}
  }
  return <section>
    <div className="heading"><div><h1>წყაროები</h1><p>დააკავშირეთ Manheim და მართეთ მანქანების წამოღება.</p></div><button className="secondary" onClick={monitor.refresh} disabled={unavailable}>განახლება ↻</button></div>
    <details className="automation-help"><summary>კავშირის შესაძლებლობები და შეზღუდვები</summary><div className="notice" role="note">მიმდინარე Manheim კავშირი OneSearch ვებ-ადაპტერს იყენებს და არ ადასტურებს ოფიციალურ Listings Search API უფლებას, account-wide სრულ დაფარვას ან საჯარო ჩვენების პირობებს. სრული scan მრავალ გვერდობრივ მოთხოვნას აგზავნის; ხშირი განრიგი არ ჩართოთ, სანამ Manheim-ის ოფიციალური წვდომა და გამოყენების პირობები არ დადასტურდება. <a href="https://developer.manheim.com/apis/marketplace/searches.html" target="_blank" rel="noopener noreferrer">API-ის მიმდინარე სტატუსი ↗</a></div></details>
    {run&&<ManheimImportProgress run={run} updatedAt={monitor.updatedAt} error={monitor.error} demo={status?.demoMode}/>}
    {monitor.error&&!run&&<div className="notice error" role="alert">{monitor.error}</div>}
    {status?.demoMode&&<div className="notice" role="note"><strong>სატესტო გარემო</strong><br/>მანქანები და ავტორიზაცია საცდელია. გამოიყენეთ მხოლოდ სატესტო ანგარიში; რეალური Manheim-ის პაროლი აქ არ შეიყვანოთ.</div>}
    {error&&<div className="notice error" role="alert">{error}</div>}{notice&&<div className="notice success" role="status">{notice}</div>}
    <section className="source-section" aria-labelledby="manheim-title">
      <div className="heading"><h2 id="manheim-title">Manheim</h2><span className={"badge "+(connectionIssue?"hidden":status?.connected?"published":"")}>{loading?"მოწმდება…":active?"მარაგის წამოღება მიმდინარეობს":limited?"დაკავშირებულია — მარაგი ნაწილობრივ წამოღებულია":connectionIssue?"კავშირი აქტიურია — წამოღება შეფერხდა":status?stateLabel(status.state):"მდგომარეობა ვერ ჩაიტვირთა"}</span></div>
      {status&&<dl className="source-facts"><div><dt>კავშირი</dt><dd>{status.connected?"დაკავშირებულია":"არ არის დაკავშირებული"}</dd></div><div><dt>ბოლო შემოწმება</dt><dd>{dateLabel(status.lastValidatedAt)}</dd></div></dl>}
      {status?.inventorySyncState==="ERROR"&&<p className="notice error" role="alert">მარაგის განახლება შეფერხებულია. არსებული მანქანები შენარჩუნებულია; დახმარებისთვის მიმართეთ ტექნიკურ ადმინისტრატორს.</p>}
      {owner&&status&&!status.demoMode&&<div className="connection-form">
        <h3>Manheim-თან კავშირის აღდგენა</h3>
        <p>დააჭირეთ ღილაკს და Manheim-ზე თქვენს Chrome-ში შედით. თუ საჭიროა, ჩართეთ VPN და SMS-ის კოდი შეიყვანეთ უშუალოდ Manheim-ის გვერდზე. დასრულების შემდეგ აქ დაბრუნდით — სერვისი კავშირს გადაამოწმებს.</p>
        {!status.browserReconnectAvailable?<p className="source-explanation">Chrome-ით დაკავშირება ჯერ არ არის ჩართული. ტექნიკურმა ადმინისტრატორმა უნდა გამართოს რეალურ Manheim-თან კავშირი.</p>
          :reconnect.helper==="CHECKING"?<p role="status">Chrome-ის დამაკავშირებელი მოწმდება…</p>
          :reconnect.helper==="MISSING"?<p className="source-explanation">Chrome-ის დამაკავშირებელი ვერ მოიძებნა. ტექნიკურმა ადმინისტრატორმა ერთხელ უნდა დააყენოს AUTO1 Manheim Connection ამ Chrome-ში. დაყენების შემდეგ განაახლეთ გვერდი.</p>:null}
        {reconnect.error&&<p className="notice error" role="alert">{reconnect.error}</p>}
        {reconnect.notice&&<p className="notice" role="status">{reconnect.notice}</p>}
        <button className="primary" onClick={()=>void reconnect.reconnect()} disabled={unavailable||active||!status.browserReconnectAvailable||reconnect.helper!=="READY"}>{reconnect.waiting?"მიმდინარეობს დაკავშირება…":"კავშირის აღდგენა"}</button>
      </div>}
      {owner&&status?.demoMode&&status.loginAvailable&&status.loginMode==="PASSWORD"&&<form className="connection-form" onSubmit={connect} autoComplete="off">
        <h3>{status.connected?"ანგარიშის ხელახლა დაკავშირება":"Manheim-ზე ავტორიზაცია"}</h3>
        <label>Manheim-ის მომხმარებელი<input name="username" required maxLength={254} autoComplete="off" disabled={unavailable||active}/></label>
        <label>Manheim-ის პაროლი<input name="password" type="password" required maxLength={1024} autoComplete="new-password" disabled={unavailable||active}/></label>
        <p>პაროლი გამოიყენება შესვლისთვის და არ ინახება. თუ ანგარიში დამატებით დადასტურებას მოითხოვს, დაგჭირდებათ ანგარიშისთვის მხარდაჭერილი კავშირის გამართვა.</p>
        <button className="primary" disabled={unavailable||active}>{busy==="connect"?"მიმდინარეობს დაკავშირება…":"Manheim-თან დაკავშირება"}</button>
      </form>}
      {!owner&&<p className="source-explanation">ანგარიშის დაკავშირება და გათიშვა მხოლოდ მესაკუთრეს შეუძლია.</p>}
      <div className="source-actions">{canSync&&<button className="primary" onClick={start} disabled={unavailable||active||!canStart}>{busy==="start"?"იწყება…":"მანქანების წამოღება"}</button>}
        {canSync&&active&&<button className="secondary" onClick={()=>void recover("stop")} disabled={unavailable||stoppingRun===run?.id}>{busy==="stop"||stoppingRun===run?.id?"ჩერდება…":"წამოღების გაჩერება"}</button>}
        {canSync&&run&&!active&&run.state!=="COMPLETED"&&<button className="secondary" onClick={()=>void recover("retry")} disabled={unavailable||!canStart}>{busy==="retry"?"იწყება…":"წამოღების ხელახლა ცდა"}</button>}
        <button className="secondary" onClick={onInventory}>წყაროს მარაგის ნახვა →</button>{owner&&status?.credentialConfigured&&<button className="secondary" onClick={disconnect} disabled={unavailable||active}>კავშირის გათიშვა</button>}</div>
      {active&&<p className="source-explanation">წამოღება მიმდინარეობს. შეგიძლიათ გააჩეროთ და მოგვიანებით ხელახლა სცადოთ — შენახული მანქანები დარჩება.</p>}
      {run&&!active&&run.state!=="COMPLETED"&&<p className="source-explanation">ხელახალი ცდა მარაგს თავიდან გადაამოწმებს, რადგან Manheim-ის სია მუდმივად იცვლება. წინა წამოღების ისტორია და შენახული მანქანები დარჩება.</p>}
    </section>
    {status?.schedule&&<section className="source-section"><h2>ავტომატური წამოღება</h2><p className="source-explanation">მითითებული პერიოდულობით Manheim-ის მარაგი განახლდება. საიტზე ავტომატურად გამოქვეყნება ცალკე, „ავტომატურ წესებში“ ირთვება.</p>
      {canSync?<form className="schedule-form" onSubmit={schedule}><label className="check-label"><input type="checkbox" checked={scheduleEnabled} disabled={unavailable} onChange={e=>{scheduleDirty.current=true;setScheduleEnabled(e.target.checked);}}/>ავტომატური წამოღება ჩართულია</label><label>განახლების ინტერვალი, წუთი<input type="number" min={5} max={1440} step={1} required value={interval} disabled={unavailable} onChange={e=>{scheduleDirty.current=true;setIntervalValue(e.target.value);}}/></label><button className="secondary" disabled={unavailable||(scheduleEnabled&&!status.connected)}>{busy==="schedule"?"ინახება…":"განრიგის შენახვა"}</button></form>:<p className="source-explanation">{status.schedule.enabled?`ჩართულია — ყოველ ${status.schedule.intervalMinutes} წუთში.`:"ავტომატური წამოღება გამორთულია."}</p>}
      <p className="source-explanation">შემდეგი წამოღება: {dateLabel(status.schedule.nextRunAt)}</p></section>}
    {run&&<section className="source-section" aria-live="polite"><div className="heading"><h2>წამოღების დეტალები</h2><span className="badge">{stateLabel(run.state)}</span></div><dl className="source-facts"><div><dt>დაწყება</dt><dd>{dateLabel(run.startedAt)}</dd></div><div><dt>დასრულება</dt><dd>{dateLabel(run.completedAt)}</dd></div></dl>{run.errorCode&&<p className="notice error">{sourceError(new ApiError(502,run.errorCode))}</p>}{active&&<p className="source-explanation">წამოღება გაგრძელდება, თუ სხვა განყოფილებაში გადახვალთ.</p>}</section>}
    <ManheimRunHistory latest={run} onExpired={onExpired}/>
    <OtherSources/>
  </section>;
}
