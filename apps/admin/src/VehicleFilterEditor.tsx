import { useEffect, useId, useRef, useState } from "react";
import { ApiError, get } from "./api";
import { blankGroup, cleanValues, FilterGroupDraft, VehicleFilterOptions } from "./vehicleFilters";

export function useVehicleFilterOptions(onExpired:()=>void,endpoint="/api/v1/admin/source-listings/filter-options",enabled=true,refreshKey=0){
  const [options,setOptions]=useState<VehicleFilterOptions>({makes:[],truncated:false});
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const expire=useRef(onExpired);expire.current=onExpired;
  useEffect(()=>{
    if(!enabled)return;
    setState("loading");
    const controller=new AbortController();
    get<VehicleFilterOptions>(endpoint,controller.signal).then(value=>{if(!controller.signal.aborted){setOptions(value);setState("ready");}}).catch(error=>{if(!controller.signal.aborted){setState("error");if(error instanceof ApiError&&error.status===401)expire.current();}});
    return()=>controller.abort();
  },[endpoint,enabled,refreshKey]);
  return {options,state};
}

function MultiChoice({label,placeholder,options,selected,onChange,disabled,state,truncated}:{label:string;placeholder:string;options:string[];selected:string[];onChange:(value:string[])=>void;disabled:boolean;state:"loading"|"ready"|"error";truncated:boolean}){
  const [query,setQuery]=useState(""),[open,setOpen]=useState(false);
  const wrapper=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),search=useRef<HTMLInputElement>(null);
  const popupId=useId();
  const lower=(value:string)=>value.toLocaleLowerCase();
  const values=cleanValues([...selected,...options]);
  const searched=values.filter(value=>lower(value).includes(lower(query.trim())));
  const displayed=searched.slice(0,60);
  const custom=query.trim();
  const canAdd=Boolean(custom&&!values.some(value=>lower(value)===lower(custom)));
  useEffect(()=>{
    if(!open)return;
    search.current?.focus();
    const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!wrapper.current?.contains(event.target))setOpen(false);};
    document.addEventListener("pointerdown",outside);
    return()=>document.removeEventListener("pointerdown",outside);
  },[open]);
  useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
  function toggle(value:string){onChange(selected.some(item=>lower(item)===lower(value))?selected.filter(item=>lower(item)!==lower(value)):[...selected,value]);}
  function add(){if(canAdd&&selected.length<50){onChange([...selected,custom]);setQuery("");search.current?.focus();}}
  const caption=selected.length?selected[0]+(selected.length>1?` +${selected.length-1}`:""):placeholder;
  return <div className="compact-filter-choice" ref={wrapper} onBlur={event=>{if(event.relatedTarget instanceof Node&&!event.currentTarget.contains(event.relatedTarget))setOpen(false);}} onKeyDown={event=>{if(event.key==="Escape"&&open){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus();}}}>
    <button type="button" className="compact-filter-trigger" ref={trigger} disabled={disabled} aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?popupId:undefined} title={selected.join(", ")||placeholder} onClick={()=>setOpen(value=>!value)} onKeyDown={event=>{if(event.key==="ArrowDown"){event.preventDefault();setOpen(true);}}}><span>{caption}</span><span className="compact-filter-chevron" aria-hidden="true">▾</span></button>
    {open&&<div className="compact-filter-popup" id={popupId} role="dialog" aria-label={label}>
      <input ref={search} type="search" value={query} maxLength={80} disabled={disabled} aria-label={label+" — ძიება"} placeholder="მოძებნე ან ჩაწერე ახალი" onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();add();}}}/>
      {selected.length>0&&<div className="filter-chips" aria-label={label+" — მონიშნული"}>{selected.map(value=><button key={lower(value)} type="button" disabled={disabled} aria-label={`${value} — მონიშვნის მოხსნა`} onClick={()=>toggle(value)}>{value}<span aria-hidden="true">×</span></button>)}</div>}
      <div className="filter-choice-options" role="group" aria-label={label}>
        {displayed.map(value=>{const checked=selected.some(item=>lower(item)===lower(value));return <label className="filter-option" key={lower(value)}><input type="checkbox" checked={checked} disabled={disabled||(!checked&&selected.length>=50)} onChange={()=>toggle(value)}/><span>{value}</span></label>;})}
        {!displayed.length&&!custom&&<span className="filter-choice-empty">არჩევანი ჯერ არ არის — შეგიძლიათ სახელი ჩაწეროთ.</span>}
      </div>
      {canAdd&&<button type="button" className="filter-add-value" disabled={disabled||selected.length>=50} onClick={add}>+ „{custom}“ დამატება</button>}
      {searched.length>60&&<small className="muted">სხვა არჩევანისთვის გამოიყენეთ ძიება.</small>}
      {selected.length>=50&&<small className="muted">მონიშნულია მაქსიმალური 50 არჩევანი.</small>}
      {state==="loading"&&<small className="muted" role="status">არჩევანი იტვირთება…</small>}
      {state==="error"&&<small className="muted" role="status">სია ვერ ჩაიტვირთა. შეგიძლიათ სახელი ჩაწეროთ.</small>}
      {truncated&&<small className="muted">სია ნაწილობრივია. გამოტოვებული სახელი შეგიძლიათ ჩაწეროთ.</small>}
    </div>}
  </div>;
}

function YearChoice({value,onChange,label,disabled}:{value:string;onChange:(value:string)=>void;label:string;disabled:boolean}){
  const upper=Math.max(new Date().getFullYear()+1,Number(value)||0);
  const years=Array.from({length:Math.min(2100,upper)-1900+1},(_,index)=>Math.min(2100,upper)-index);
  return <select className="compact-filter-year" value={value} disabled={disabled} aria-label={label} onChange={event=>onChange(event.target.value)}><option value="">{label.includes("დან")?"დან":"მდე"}</option>{years.map(year=><option key={year} value={year}>{year}</option>)}</select>;
}

export function VehicleFilterEditor({groups,onChange,options,state,disabled=false}:{groups:FilterGroupDraft[];onChange:(groups:FilterGroupDraft[])=>void;options:VehicleFilterOptions;state:"loading"|"ready"|"error";disabled?:boolean}){
  function update(index:number,patch:Partial<FilterGroupDraft>){onChange(groups.map((group,i)=>i===index?{...group,...patch}:group));}
  function changeMakes(index:number,makes:string[]){
    const selected=new Set(makes.map(value=>value.toLocaleLowerCase()));
    const knownModels=new Set(options.makes.flatMap(make=>make.models).map(value=>value.toLocaleLowerCase()));
    const availableModels=new Set(options.makes.filter(make=>!selected.size||selected.has(make.name.toLocaleLowerCase())).flatMap(make=>make.models).map(value=>value.toLocaleLowerCase()));
    const models=groups[index].models.filter(model=>!knownModels.has(model.toLocaleLowerCase())||availableModels.has(model.toLocaleLowerCase()));
    update(index,{makes,models});
  }
  return <div className="vehicle-filter-editor compact-filter-editor">
    {groups.map((group,index)=>{
      const makes=new Set(group.makes.map(value=>value.toLocaleLowerCase()));
      const models=cleanValues(options.makes.filter(make=>!makes.size||makes.has(make.name.toLocaleLowerCase())).flatMap(make=>make.models));
      return <div key={index} className="compact-filter-row" role="group" aria-label={`ფილტრების ჯგუფი ${index+1}`}>
        {index>0&&<span className="compact-filter-or">ან</span>}
        <MultiChoice label={`მარკები — ჯგუფი ${index+1}`} placeholder="მარკა (ყველა)" options={options.makes.map(make=>make.name)} selected={group.makes} onChange={values=>changeMakes(index,values)} disabled={disabled} state={state} truncated={options.truncated}/>
        <MultiChoice key={[...makes].sort().join("\u0000")} label={`მოდელები — ჯგუფი ${index+1}`} placeholder="მოდელი (ყველა)" options={models} selected={group.models} onChange={values=>update(index,{models:values})} disabled={disabled} state={state} truncated={options.truncated}/>
        <div className="compact-filter-years"><YearChoice value={group.yearMin} label={`წელი დან — ჯგუფი ${index+1}`} onChange={value=>update(index,{yearMin:value})} disabled={disabled}/><span aria-hidden="true">–</span><YearChoice value={group.yearMax} label={`წელი ჩათვლით — ჯგუფი ${index+1}`} onChange={value=>update(index,{yearMax:value})} disabled={disabled}/></div>
        <div className="compact-filter-tools">{groups.length>1&&<button type="button" className="compact-filter-remove" disabled={disabled} onClick={()=>onChange(groups.filter((_,i)=>i!==index))} aria-label={`ჯგუფი ${index+1} — წაშლა`} title="ჯგუფის წაშლა">×</button>}{index===groups.length-1&&<button type="button" className="compact-filter-add" disabled={disabled||groups.length>=10} onClick={()=>onChange([...groups,blankGroup()])} title="სხვა მარკის, მოდელის ან წლების დამატება" aria-label="ჯგუფის დამატება">+ ჯგუფი</button>}</div>
      </div>;
    })}
  </div>;
}
