type TimedRun={state:string;startedAt:string|null;completedAt:string|null};
export function elapsedSeconds(run:TimedRun,now:number):number|null{
  const start=run.startedAt?Date.parse(run.startedAt):NaN;
  const active=run.state==="RUNNING"||run.state==="QUEUED";
  const end=active?now:run.completedAt?Date.parse(run.completedAt):NaN;
  return Number.isFinite(start)&&Number.isFinite(end)?Math.max(0,Math.floor((end-start)/1000)):null;
}
export function durationLabel(seconds:number|null):string{
  if(seconds===null)return "—";
  const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;
  return hours?`${hours} სთ ${minutes} წთ ${rest} წმ`:`${minutes} წთ ${rest} წმ`;
}
