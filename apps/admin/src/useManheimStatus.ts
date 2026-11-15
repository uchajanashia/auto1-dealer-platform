import { useEffect, useRef, useState } from "react";
import { ApiError, get } from "./api";
import { ManheimRun, ManheimStatus, running, sourceError } from "./manheim";
import { startVisiblePolling, statusPollDelay } from "./visiblePolling";

// One poller shared by all admin sections; mutations abort older reads before refreshing.
export function useManheimStatus(enabled:boolean,onExpired:()=>void){
  const [status,setStatus]=useState<ManheimStatus|null>(null),[loading,setLoading]=useState(true);
  const [error,setError]=useState(""),[updatedAt,setUpdatedAt]=useState<number|null>(null),[revision,setRevision]=useState(0);
  const [observedRun,setObservedRun]=useState<string|null>(null);
  const expire=useRef(onExpired);expire.current=onExpired;
  const current=useRef(status);current.current=status;
  const generation=useRef(0);
  function remember(value:ManheimStatus){
    const previous=current.current;
    if(value.lastRun&&(running(value.lastRun)||(previous&&previous.lastRun?.id!==value.lastRun.id)))setObservedRun(value.lastRun.id);
    setStatus(value);current.current=value;setUpdatedAt(Date.now());setError("");
  }
  function refresh(){generation.current++;setRevision(value=>value+1);}
  function accept(value:ManheimStatus){remember(value);refresh();}
  function acceptRun(run:ManheimRun){if(current.current)remember({...current.current,lastRun:run});refresh();}
  useEffect(()=>{
    if(!enabled){setStatus(null);current.current=null;setUpdatedAt(null);setObservedRun(null);setError("");setLoading(false);return;}
    let failures=0;
    const version=generation.current;setLoading(true);
    return startVisiblePolling(async signal=>{
      let expired=false;
      try{
        const value=await get<ManheimStatus>("/api/v1/admin/sources/manheim",signal);
        if(!signal.aborted&&version===generation.current){remember(value);failures=0;}
      }catch(problem){
        if(!signal.aborted&&version===generation.current){
          if(problem instanceof ApiError&&problem.status===401){expired=true;expire.current();}
          else{failures++;setError(sourceError(problem));}
        }
      }finally{
        if(!signal.aborted&&version===generation.current&&!expired)setLoading(false);
      }
      return expired||version!==generation.current?null:statusPollDelay(running(current.current?.lastRun??null),failures);
    });
  },[enabled,revision]);
  return {status,run:status?.lastRun??null,loading,error,updatedAt,refresh,accept,acceptRun,
    showOutsideSources:Boolean(status?.lastRun&&(running(status.lastRun)||status.lastRun.id===observedRun))};
}
export type ManheimMonitor=ReturnType<typeof useManheimStatus>;
