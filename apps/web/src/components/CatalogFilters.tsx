"use client";
import { PriceRange } from "./PriceRange";
import { MakePicker } from "./MakePicker";
import {SelectPicker} from "./SelectPicker";
import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CatalogOptions } from "../lib/catalog";
import { CatalogFilters as Filters, catalogHref, defaultFilters, filterError } from "../lib/catalogFilters";
import { vehicleLabel } from "../lib/vehicleLabels";

export function CatalogFilters({initial,options,initialError}:{initial:Filters;options:CatalogOptions|null;initialError:string|null}){
  const [values,setValues]=useState({...initial}),[error,setError]=useState(initialError),[open,setOpen]=useState(Boolean(initialError));
  const errorNode=useRef<HTMLParagraphElement|null>(null);
  const router=useRouter();
  const newestYear=new Date().getUTCFullYear()+1;
  const pending=useRef(new Set<string>());
  const firstSync=useRef(true);
  const delay=useRef(350);
  useEffect(()=>{
    if(firstSync.current){firstSync.current=false;return;}
    if(pending.current.delete(catalogHref(initial)))return;
    setValues(initial);setError(initialError);
  },[initial,initialError]);
  useEffect(()=>{if(error){errorNode.current?.focus();errorNode.current?.scrollIntoView({block:"nearest"});}},[error]);
  const dirty=JSON.stringify({...values,page:"1"})!==JSON.stringify({...initial,page:"1"});
  useEffect(()=>{
    if(!dirty)return;
    const timer=setTimeout(()=>{
      const next={...values,page:"1"};
      const problem=filterError(next);
      if(problem){setError(problem);return;}
      const href=catalogHref(next);
      pending.current.add(href);
      router.replace(href,{scroll:false});
    },delay.current);
    return ()=>clearTimeout(timer);
  },[values,dirty,router]);
  function change(key:keyof Filters,value:string,immediate=false){delay.current=immediate?0:350;setError(null);setValues(old=>({...old,[key]:value,...(key==="make"?{model:""}:{})}));}
  function select(key:keyof Filters,label:string,choices:string[],labels?:Record<string,string>,translate=false){
    const items=[...new Set([...choices,...(values[key]?[values[key]]:[])])];
    return <SelectPicker name={key} label={label} value={values[key]} options={items.map(value=>({value,label:labels?.[value]??(translate?vehicleLabel(value):value)}))} onChange={value=>change(key,value,true)}/>;
  }
  function number(key:keyof Filters,label:string,min:number,max:number,placeholder:string,step="1"){
    return <input aria-label={label} name={key} type="number" min={min} max={max} step={step} inputMode={step==="1"?"numeric":"decimal"} value={values[key]} onChange={event=>change(key,event.target.value)} placeholder={placeholder}/>;
  }
  const models=options?.makes.find(make=>make.name.toLowerCase()===values.make.toLowerCase())?.models??(values.make?[]:[...new Set(options?.makes.flatMap(make=>make.models)??[])]);
  return <aside className={"filter-panel"+(open?" is-open":"")} aria-label="ძიების ფილტრები">
    <noscript><style>{".filter-panel-body{display:block!important}.mobile-filter-toggle{display:none!important}"}</style></noscript>
    <button className="mobile-filter-toggle" type="button" aria-expanded={open} aria-controls="catalog-filter-body" onClick={()=>setOpen(value=>!value)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10m-7 5h4" fill="none" stroke="currentColor" strokeWidth="1.8"/></svg>ფილტრები<span>{open?"დახურვა":"მარკა, ფასი, საწვავი…"}</span></button>
    <div className="filter-panel-body" id="catalog-filter-body">
      <div className="filter-panel-heading"><h2>მოძებნე ავტომობილი</h2><Link href="/search" prefetch={false} onClick={()=>{setValues(defaultFilters());setError(null);}}>გასუფთავება</Link></div>
      <Form id="catalog-search-form" action="/search" className="catalog-filters" onSubmit={event=>{const problem=filterError({...values,page:"1"});if(problem){event.preventDefault();setError(problem);}}} aria-label="ავტომობილების ძიება">
        {error&&<p ref={errorNode} tabIndex={-1} className="catalog-validation" role="alert">{error}</p>}
        <input type="hidden" name="sort" value={values.sort}/>
        <div className="filter-fields">
          {options?<MakePicker value={values.make} choices={options.makes.map(make=>make.name)} onChange={value=>change("make",value,true)}/>:<label>მარკა<input name="make" maxLength={80} value={values.make} onChange={event=>change("make",event.target.value)}/></label>}
          {options?select("model","მოდელი",models):<label>მოდელი<input name="model" maxLength={80} value={values.model} onChange={event=>change("model",event.target.value)}/></label>}
          <fieldset className="filter-range"><legend>გამოშვების წელი</legend><div>{(["yearMin","yearMax"] as const).map(key=><SelectPicker key={key} name={key} label={key==="yearMin"?"დან":"მდე"} value={values[key]} yearGrid options={Array.from({length:newestYear-1900+1},(_,i)=>({value:String(newestYear-i),label:String(newestYear-i)}))} onChange={value=>change(key,value,true)}/>)}</div></fieldset>
          <fieldset className="filter-range"><legend>ბიუჯეტი</legend><PriceRange min={values.priceMin} max={values.priceMax} onChange={(priceMin,priceMax)=>{delay.current=350;setError(null);setValues(old=>({...old,priceMin,priceMax,currency:old.currency||"USD"}));}}/>{select("currency","ვალუტა",options?.currencies??["USD","GEL","EUR"])}</fieldset>
          {select("fuelType","საწვავის ტიპი",options?.fuelTypes??[],undefined,true)}
          {select("driveType","წამყვანი თვლები",options?.driveTypes??[],undefined,true)}
          <label>გარბენი მაქს., კმ{number("mileageMax","გარბენი მაქს., კმ",0,2147483647,"მაგ. 100000")}</label>
          {select("transmission","გადაცემათა კოლოფი",options?.transmissions??[],undefined,true)}
          <label className="video-only"><input type="checkbox" name="hasVideo" value="true" checked={values.hasVideo==="true"} onChange={event=>change("hasVideo",event.target.checked?"true":"",true)}/><span>მხოლოდ ვიდეოთი</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z" fill="currentColor"/></svg></label>
        </div>
        <details className="extra-filters" open={Boolean(values.q||values.location)||undefined}><summary>სხვა ფილტრები</summary><div className="filter-fields">
          <label>სიტყვით ძიება<input name="q" value={values.q} maxLength={120} onChange={event=>change("q",event.target.value)} placeholder="სათაური ან მოდელი"/></label>
          {select("location","მდებარეობა",options?.locations??[])}
        </div></details>
        {dirty&&!error&&<p className="filter-draft" role="status">შედეგები ახლდება…</p>}
        {!options&&<p className="filter-hint">ვარიანტები ვერ ჩაიტვირთა. მარკა და მოდელი ხელით შეიყვანეთ.</p>}
        {options?.truncated&&<p className="filter-hint">ნაჩვენებია ვარიანტების ნაწილი.</p>}
      </Form>
      <div className="catalog-filter-actions"><button className="button" type="submit" form="catalog-search-form">ძებნა<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="m16 16 5 5" stroke="currentColor" strokeWidth="1.8"/></svg></button></div>
    </div>
  </aside>;
}
