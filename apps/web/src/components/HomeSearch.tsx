"use client";
import {LocalizedContent} from "./LocalizedContent";
import { MakePicker } from "./MakePicker";
import { SelectPicker } from "./SelectPicker";
import Form from "next/form";
import { useState } from "react";
import type { CatalogOptions } from "../lib/catalog";
import "./home-search.css";

export function HomeSearch({options}:{options:CatalogOptions|null}){
  const [make,setMake]=useState(""),[model,setModel]=useState("");
  const [price,setPrice]=useState({min:"",max:""});
  const models=options?.makes.find(item=>item.name===make)?.models??[];
  const thisYear=new Date().getUTCFullYear();
  const years=Array.from({length:thisYear+1-1980+1},(_,index)=>String(thisYear+1-index));
  const choices=(values:string[]|undefined)=>(values??[]).map(value=>({value,label:value}));
  return <LocalizedContent><section className="quick-search compact-home-search container" aria-label="ავტომობილის ძიება"><Form action="/search">
    <div className="quick-search-title"><h2>როგორ ავტომობილს ეძებ?</h2></div>
    <input type="hidden" name="currency" value={price.min||price.max?"USD":""}/>
    <div className="quick-search-grid">
      <MakePicker value={make} choices={options?.makes.map(item=>item.name)??[]} onChange={value=>{setMake(value);setModel("");}}/>
      <SelectPicker name="model" label="მოდელი" value={model} onChange={setModel} disabled={!make} options={choices(models)} placeholder={make?"ყველა მოდელი":"ჯერ აირჩიე მარკა"}/>
      <fieldset className="compact-search-range"><legend>გამოშვების წელი</legend><div className="compact-search-pair">
        <SelectPicker yearGrid name="yearMin" label="წლიდან" options={choices(years)} placeholder="დან"/>
        <SelectPicker yearGrid defaultValue={String(thisYear)} name="yearMax" label="წლამდე" options={choices(years)} placeholder="მდე"/>
      </div></fieldset>
      <fieldset className="compact-search-range"><legend>ბიუჯეტი <span>(USD)</span></legend><div className="compact-search-pair">
        <input aria-label="ბიუჯეტი — მინიმუმი, USD" name="priceMin" type="number" inputMode="decimal" min="0" max="999999999999.99" step="0.01" placeholder="დან" value={price.min} onChange={e=>setPrice({...price,min:e.target.value})}/>
        <input aria-label="ბიუჯეტი — მაქსიმუმი, USD" name="priceMax" type="number" inputMode="decimal" min={price.min||"0"} max="999999999999.99" step="0.01" placeholder="მდე" value={price.max} onChange={e=>setPrice({...price,max:e.target.value})}/>
      </div></fieldset>
    </div>
    <details className="home-search-extras"><summary>დამატებითი მახასიათებლები <span aria-hidden="true">+</span></summary><div className="home-search-extra-grid">
      <SelectPicker name="fuelType" label="საწვავი" options={choices(options?.fuelTypes)} placeholder="ნებისმიერი"/>
      <SelectPicker name="transmission" label="გადაცემათა კოლოფი" options={choices(options?.transmissions)} placeholder="ნებისმიერი"/>
      <SelectPicker name="driveType" label="წამყვანი თვლები" options={choices(options?.driveTypes)} placeholder="ნებისმიერი"/>
      <label>გარბენი — მაქს. კმ<input name="mileageMax" type="number" inputMode="numeric" min="0" max="2147483647" step="1" placeholder="ნებისმიერი"/></label>
    </div></details>
    <div className="home-search-actions"><button className="button" type="submit">მოძებნე ავტომობილი <span aria-hidden="true">→</span></button></div>
  </Form></section></LocalizedContent>;
}
