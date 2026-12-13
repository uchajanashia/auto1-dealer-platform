"use client";
import {localizedHref} from "../lib/locale";
import {LocalizedContent,useLocale} from "./LocalizedContent";
import { PriceRange } from "./PriceRange";
import { MakePicker } from "./MakePicker";
import {SelectPicker} from "./SelectPicker";
import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CatalogOptions } from "../lib/catalog";
import { CatalogFilters as Filters, type CatalogPath, catalogHref, defaultFilters, filterError } from "../lib/catalogFilters";
import { vehicleLabel } from "../lib/vehicleLabels";

function FilterIcon(){
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.2"/><circle cx="15" cy="17" r="2.2"/>
  </svg>;
}

function SearchIcon(){
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
    <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>
  </svg>;
}

export function CatalogFilters({initial,options,initialError,path="/search"}:{initial:Filters;options:CatalogOptions|null;initialError:string|null;path?:CatalogPath}){
  const electric=path==="/electric";
  const [values,setValues]=useState({...initial}),[error,setError]=useState(initialError),[open,setOpen]=useState(Boolean(initialError));
  const errorNode=useRef<HTMLParagraphElement|null>(null);
  const router=useRouter();const locale=useLocale();
  const newestYear=new Date().getUTCFullYear()+1;
  const pending=useRef(new Set<string>());
  const firstSync=useRef(true);
  const delay=useRef(350);
  const autoSearch=useRef<number|undefined>(undefined);
  useEffect(()=>{
    if(firstSync.current){firstSync.current=false;return;}
    if(pending.current.delete(catalogHref(initial,Number(initial.page),path)))return;
    setValues(initial);setError(initialError);
  },[initial,initialError,path]);
  useEffect(()=>{if(error){errorNode.current?.focus();errorNode.current?.scrollIntoView({block:"nearest"});}},[error]);
  const dirty=JSON.stringify({...values,page:"1"})!==JSON.stringify({...initial,page:"1"});
  useEffect(()=>{
    if(!dirty)return;
    autoSearch.current=window.setTimeout(()=>{
      const next={...values,page:"1"};
      const problem=filterError(next);
      if(problem){setError(problem);return;}
      const href=catalogHref(next,1,path);
      pending.current.add(href);
      router.replace(localizedHref(href,locale),{scroll:false});
    },delay.current);
    return ()=>window.clearTimeout(autoSearch.current);
  },[values,dirty,router,locale,path]);
  function change(key:keyof Filters,value:string,immediate=false){delay.current=immediate?0:350;setError(null);setValues(old=>({...old,[key]:value,...(key==="make"?{model:""}:{})}));}
  function select(key:keyof Filters,label:string,choices:string[],display=(value:string)=>value){
    const items=[...new Set([...choices,...(values[key]?[values[key]]:[])])];
    return <LocalizedContent><SelectPicker name={key} label={label} value={values[key]} options={items.map(value=>({value,label:display(value)}))} onChange={value=>change(key,value,true)}/></LocalizedContent>;
  }
  function number(key:keyof Filters,label:string,min:number,max:number,placeholder:string,step="1"){
    return <LocalizedContent><input aria-label={label} name={key} type="number" min={min} max={max} step={step} inputMode={step==="1"?"numeric":"decimal"} value={values[key]} onChange={event=>change(key,event.target.value)} placeholder={placeholder}/></LocalizedContent>;
  }
  const models=options?.makes.find(make=>make.name.toLowerCase()===values.make.toLowerCase())?.models??(values.make?[]:[...new Set(options?.makes.flatMap(make=>make.models)??[])]);
  const toggle=(id:string, label:string, hint:string)=>(
    <button className="mobile-filter-toggle" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
      <FilterIcon/>
      {label}<span>{open?"დახურვა":hint}</span>
    </button>
  );
  const standardFields=<>
    {options?<MakePicker value={values.make} choices={options.makes.map(make=>make.name)} onChange={value=>change("make",value,true)}/>:<label>მარკა<input name="make" maxLength={80} value={values.make} onChange={event=>change("make",event.target.value)}/></label>}
    {options?select("model","მოდელი",models):<label>მოდელი<input name="model" maxLength={80} value={values.model} onChange={event=>change("model",event.target.value)}/></label>}
    <fieldset className="filter-range year-filter"><legend>გამოშვების წელი</legend><div>{(["yearMin","yearMax"] as const).map(key=><SelectPicker key={key} name={key} label={key==="yearMin"?"დან":"მდე"} value={values[key]} yearGrid options={Array.from({length:newestYear-1900+1},(_,i)=>({value:String(newestYear-i),label:String(newestYear-i)}))} onChange={value=>change(key,value,true)}/>)}</div></fieldset>
    <fieldset className="filter-range budget-filter">
      <legend className="sr-only">ბიუჯეტი</legend>
      <div className="budget-filter-heading">
        <span aria-hidden="true">ბიუჯეტი</span>
        <select name="currency" aria-label="ბიუჯეტის ვალუტა" value={values.currency||"USD"} onChange={event=>change("currency",event.target.value,true)}>
          {[...new Set(["USD","GEL","EUR",...(options?.currencies??[])])].map(currency=><option key={currency}>{currency}</option>)}
        </select>
      </div>
      <PriceRange min={values.priceMin} max={values.priceMax} onChange={(priceMin,priceMax)=>{
        delay.current=350;
        setError(null);
        setValues(old=>({...old,priceMin,priceMax,currency:old.currency||"USD"}));
      }}/>
    </fieldset>
    {electric?select("driveType","წამყვანი თვლები",options?.driveTypes??[],vehicleLabel):select("fuelType","საწვავის ტიპი",options?.fuelTypes??[],vehicleLabel)}
    <label>გარბენი მაქს., კმ{number("mileageMax","გარბენი მაქს., კმ",0,2147483647,"მაგ. 100000")}</label>
  </>;
  return <LocalizedContent><aside className={"filter-panel"+(open?" is-open":"")} aria-label="ძიების ფილტრები">
    <noscript><style>{".filter-panel-body,.electric-extra-filters{display:block!important}.mobile-filter-toggle{display:none!important}"}</style></noscript>
    {!electric&&toggle("catalog-filter-body","ფილტრები","მარკა, ფასი, საწვავი…")}
    <div className="filter-panel-body" id="catalog-filter-body">
      <div className="filter-panel-heading">
        <h2><FilterIcon/>{electric?"ელექტროს ფილტრები":"ფილტრები"}</h2>
        <Link href={path} prefetch={false} onClick={()=>{setValues(defaultFilters());setError(null);}}>გასუფთავება</Link>
      </div>
      <Form id="catalog-search-form" action={path} className="catalog-filters" data-catalog-picker-boundary data-electric={electric||undefined} onSubmit={event=>{
        const next={...values,page:"1"};
        const problem=filterError(next);
        if(problem){event.preventDefault();setError(problem);return;}
        event.preventDefault();
        window.clearTimeout(autoSearch.current);
        setOpen(false);
        router.push(localizedHref(catalogHref(next,1,path),locale),{scroll:false});
        requestAnimationFrame(()=>{
          const heading=document.getElementById("catalog-heading");
          heading?.focus({preventScroll:true});
          heading?.scrollIntoView({block:"start"});
        });
      }} aria-label="ავტომობილების ძიება">
        {error&&<p ref={errorNode} tabIndex={-1} className="catalog-validation" role="alert">{error}</p>}
        <input type="hidden" name="sort" value={values.sort}/>
        <div className="filter-fields">
          <label className="filter-query"><span className="sr-only">ძებნა</span><SearchIcon/><input name="q" value={values.q} maxLength={120} spellCheck={false} onChange={event=>change("q",event.target.value)} placeholder="VIN, მარკა, მოდელი ან წელი"/></label>
          {electric?<><div className="electric-filter-priority">
              {select("rangeMin","სვლის მარაგი",["200","300","400","500","600"],value=>`${value} კმ+`)}
              {select("batteryMin","ბატარეის ტევადობა",["40","50","60","70","80","100"],value=>`${value} kWh+`)}
            </div>
            {toggle("electric-extra-filters","სხვა ფილტრები","მარკა, წელი, ფასი…")}
            <div className="electric-extra-filters" id="electric-extra-filters">{standardFields}</div>
          </>:standardFields}
          {!electric&&<label className="video-only"><input type="checkbox" name="hasVideo" value="true" checked={values.hasVideo==="true"} onChange={event=>change("hasVideo",event.target.checked?"true":"",true)}/><span>მხოლოდ ვიდეოთი</span><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="m10 9 5 3-5 3Z" fill="currentColor" strokeLinejoin="round"/></svg></label>}
        </div>
        {!electric&&<details className="extra-filters" open={Boolean(values.location||values.driveType||values.transmission)||undefined}><summary>დამატებითი მახასიათებლები</summary><div className="filter-fields">
          {select("transmission","გადაცემათა კოლოფი",options?.transmissions??[],vehicleLabel)}
          {select("driveType","წამყვანი თვლები",options?.driveTypes??[],vehicleLabel)}
          {select("location","მდებარეობა",options?.locations??[])}
        </div></details>}
        {dirty&&!error&&<p className="filter-draft" role="status">შედეგები ახლდება…</p>}
        {!options&&<p className="filter-hint">ვარიანტები ვერ ჩაიტვირთა. მარკა და მოდელი ხელით შეიყვანეთ.</p>}
        {options?.truncated&&<p className="filter-hint">ნაჩვენებია ვარიანტების ნაწილი.</p>}
      </Form>
      <div className="catalog-filter-actions"><button className="button" type="submit" form="catalog-search-form"><SearchIcon/>ძებნა</button></div>
    </div>
  </aside></LocalizedContent>;
}
