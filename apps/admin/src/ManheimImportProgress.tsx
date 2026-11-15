import { useEffect, useState } from "react";
import { ManheimRun, running, stateLabel } from "./manheim";
import { durationLabel, elapsedSeconds } from "./importProgress";

export function ManheimImportProgress({run,updatedAt,error,demo=false}:{run:ManheimRun;updatedAt:number|null;error:string;demo?:boolean}){
  const [now,setNow]=useState(Date.now),active=running(run);
  useEffect(()=>{setNow(Date.now());if(!active)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[run.id,active]);
  const stale=Boolean(error)||(active&&updatedAt!==null&&now-updatedAt>10000);
  const count=(value:number)=>new Intl.NumberFormat("en-US").format(value);
  return <section className={"import-progress"+(active?" is-running":"")} aria-label="Manheim-ის წამოღების პროგრესი">
    <div className="import-progress-title"><strong>{demo?"Manheim · სატესტო წამოღება":"Manheim · მანქანების წამოღება"}</strong><span className="badge" role="status">{stateLabel(run.state)}</span></div>
    <dl><div><dt>გადამოწმებული ჩანაწერები</dt><dd data-testid="import-seen">{count(run.seen)}</dd></div><div><dt>დამატებული / განახლებული</dt><dd data-testid="import-stored">{count(run.stored)}</dd></div><div><dt>{active?"გასული დრო":"ხანგრძლივობა"}</dt><dd data-testid="import-elapsed">{durationLabel(elapsedSeconds(run,now))}</dd></div></dl>
    <p className={stale?"import-progress-stale":""} role={stale?"status":undefined}>{stale?"მონაცემების განახლება შეფერხდა — კავშირს ხელახლა ვამოწმებთ. ნაჩვენებია ბოლო მიღებული რაოდენობა.":active?"რაოდენობა ავტომატურად ახლდება. სხვა განყოფილებაში გადასვლისასაც გამოჩნდება.":"ბოლო წამოღების შედეგი"}{updatedAt&&<span> · შემოწმდა {new Intl.DateTimeFormat("ka-GE",{hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZone:"Asia/Tbilisi"}).format(updatedAt)}</span>}</p>
  </section>;
}
