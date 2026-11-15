type Visibility = Pick<Document,"hidden"|"addEventListener"|"removeEventListener">;

// Hidden tabs do no network work; returning refreshes immediately.
export function startVisiblePolling(poll:(signal:AbortSignal)=>Promise<number|null>,visibility:Visibility=document){
  let stopped=false,request:AbortController|null=null,timer:ReturnType<typeof setTimeout>|undefined;
  function cancel(){if(timer!==undefined)clearTimeout(timer);timer=undefined;request?.abort();request=null;}
  async function run(){
    if(stopped||visibility.hidden||request)return;
    const controller=new AbortController();request=controller;
    let delay:number|null=30000;
    try{delay=await poll(controller.signal);}catch{delay=30000;}
    finally{
      if(request===controller)request=null;
      if(!stopped&&!visibility.hidden&&!controller.signal.aborted&&delay!==null)timer=setTimeout(()=>void run(),delay);
    }
  }
  function changed(){cancel();if(!visibility.hidden)void run();}
  visibility.addEventListener("visibilitychange",changed);
  void run();
  return ()=>{stopped=true;cancel();visibility.removeEventListener("visibilitychange",changed);};
}
export const statusPollDelay=(active:boolean,failures:number)=>failures?Math.min(30000,3000*2**Math.min(failures-1,4)):active?1500:15000;
