import { useEffect, useRef, useState } from "react";
import { ApiError, get } from "./api";
import { dateLabel, ManheimRun, running, sourceError, stateLabel } from "./manheim";
import { durationLabel, elapsedSeconds } from "./importProgress";

type RunPage={items:ManheimRun[];nextCursor:string|null};
export function ManheimRunHistory({latest,onExpired}:{latest:ManheimRun|null;onExpired:()=>void}){
  const [cursors,setCursors]=useState<string[]>([""]),[refresh,setRefresh]=useState(0);
  const [data,setData]=useState<RunPage|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const expire=useRef(onExpired);expire.current=onExpired;
  const before=cursors[cursors.length-1],latestKey=(latest?.id??"")+":"+(latest?.state??"");
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setData(null);setError("");
    const query=new URLSearchParams({limit:"20"});if(before)query.set("before",before);
    get<RunPage>("/api/v1/admin/sources/manheim/runs?"+query,controller.signal).then(value=>{
      if(!controller.signal.aborted)setData(value);
    }).catch(err=>{
      if(!controller.signal.aborted){if(err instanceof ApiError&&err.status===401)expire.current();else setError("წამოღებების ისტორია ვერ ჩაიტვირთა. სცადეთ განახლება.");}
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[before,refresh,latestKey]);
  return <section className="source-section run-history" aria-labelledby="run-history-title">
    <div className="heading"><h2 id="run-history-title">წამოღებების ისტორია</h2><button className="secondary" disabled={loading} onClick={()=>{setCursors([""]);setRefresh(value=>value+1);}}>ისტორიის განახლება ↻</button></div>
    <p className="source-explanation">თითოეული გაშვების შედეგი ცალკე ინახება. გადამოწმებული რაოდენობა შეიძლება განმეორებით ჩანაწერებს შეიცავდეს; დამატებული / განახლებული ამ გაშვების ცვლილებებს ითვლის. ნაწილობრივი ან წარუმატებელი წამოღება არსებულ მარაგს არ შლის.</p>
    {error&&<p className="notice error" role="alert">{error}</p>}
    <div className="table-wrap" aria-busy={loading}><table aria-label="Manheim-ის წამოღებების ისტორია"><thead><tr><th>დაწყება</th><th>შედეგი</th><th>გადამოწმებული</th><th>დამატებული / განახლებული</th><th>ხანგრძლივობა</th></tr></thead><tbody>
      {data?.items.map(saved=>{
        // Use the shared status poll for this run; do not refetch the history on every counter change.
        const run=latest?.id===saved.id?latest:saved;
        return <tr key={run.id}><td className="nowrap">{dateLabel(run.startedAt)}</td><td><span className={"badge "+(run.state==="COMPLETED"?"published":running(run)?"":"hidden")}>{stateLabel(run.state)}</span>{run.errorCode&&<small className="run-history-reason">{sourceError(new ApiError(502,run.errorCode))}</small>}</td><td>{run.seen.toLocaleString("en-US")}</td><td>{run.stored.toLocaleString("en-US")}</td><td className="nowrap">{running(run)?"მიმდინარეობს…":durationLabel(elapsedSeconds(run,Date.now()))}</td></tr>;
      })}
      {!data?.items.length&&<tr><td colSpan={5} className="empty-table" role="status">{loading?"ისტორია იტვირთება…":error?"ისტორია მიუწვდომელია.":"წამოღებების ისტორია ჯერ ცარიელია."}</td></tr>}
    </tbody></table></div>
    <div className="pagination"><span>გვერდი {cursors.length}</span><div><button className="secondary" disabled={loading||cursors.length===1} onClick={()=>setCursors(values=>values.slice(0,-1))}>← უფრო ახალი</button><button className="secondary" disabled={loading||!data?.nextCursor} onClick={()=>{if(data?.nextCursor)setCursors(values=>[...values,data.nextCursor!]);}}>უფრო ძველი →</button></div></div>
  </section>;
}
