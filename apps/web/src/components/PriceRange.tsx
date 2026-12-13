"use client";
import {LocalizedContent} from "./LocalizedContent";
import type {CSSProperties} from "react";

export function PriceRange({min,max,onChange}:{min:string;max:string;onChange:(min:string,max:string)=>void}){
 const ceiling=Math.max(100000,Number(min)||0,Number(max)||0);
 const low=Math.min(ceiling,Math.max(0,Number(min)||0));
 const high=Math.max(low,Math.min(ceiling,max===""?ceiling:Number(max)||0));
 return <LocalizedContent><div className="price-range-control">
  <div className="price-range-values">
   <label>დან<input aria-label="ფასი — დან" name="priceMin" type="number" inputMode="decimal" min="0" max="999999999999.99" step="0.01" placeholder="0" value={min} onChange={e=>onChange(e.target.value,max)}/></label>
   <label>მდე<input aria-label="ფასი — მდე" name="priceMax" type="number" inputMode="decimal" min="0" max="999999999999.99" step="0.01" placeholder="—" value={max} onChange={e=>onChange(min,e.target.value)}/></label>
  </div>
  <div className="price-slider" style={{"--range-start":`${low/ceiling*100}%`,"--range-end":`${high/ceiling*100}%`} as CSSProperties}>
   <div className="price-slider-track"/>
   <input className="price-slider-min" aria-label="მინიმალური ფასი" type="range" min="0" max={ceiling} step="100" value={low} onChange={e=>onChange(String(Math.min(Number(e.target.value),high)),max)}/>
   <input className="price-slider-max" aria-label="მაქსიმალური ფასი" type="range" min="0" max={ceiling} step="100" value={high} onChange={e=>onChange(min,String(Math.max(Number(e.target.value),low)))}/>
  </div>
  <div className="price-range-limits"><span>0</span><span>{ceiling.toLocaleString("en-US")}+</span></div>
 </div></LocalizedContent>;
}
