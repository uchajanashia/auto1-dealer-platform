"use client";
import {LocalizedContent} from "./LocalizedContent";
import {useState} from "react";
import {calculateCosts,costFields,CostValues,VehiclePricing,priceTypeLabel,supportsCostCurrency,costTotalLabel} from "../lib/vehiclePricing";
import "./vehicle-cost.css";
export function VehicleCostCalculator({price,currency,pricing,priceType}:{price:string|null;currency:string|null;pricing?:VehiclePricing|null;priceType?:string}){
  const initial=Object.fromEntries(costFields.map(([key])=>[key,key==='sourcePrice'?(pricing?.sourcePrice??price??''):(pricing?.[key]??'')])) as CostValues;
  const [values,setValues]=useState<CostValues>(initial),[changed,setChanged]=useState(false);
  const unit=pricing?.currency??currency;const result=calculateCosts(values);
  const money=(value:string|null)=>value===null?'—':`${value} ${unit??''}`;
  return <LocalizedContent><section className="vehicle-cost" aria-labelledby="vehicle-cost-heading"><div className="vehicle-cost-heading"><p className="eyebrow">AUTO1 · ხარჯების გამოთვლა</p><h2 id="vehicle-cost-heading">რამდენი დამიჯდება?</h2><p>შეავსე ცნობილი თანხები და ნახე ხარჯების ჯამი. ყველა თანხა ერთ ვალუტაშია; ცარიელი ველი ნიშნავს, რომ ხარჯი ჯერ დასაზუსტებელია.</p></div>
    {pricing?.route&&<p className="cost-route">მარშრუტი: {pricing.route}</p>}
    <p className="cost-price-type">{priceTypeLabel(priceType)}{priceType==='CURRENT_BID'&&' — აუქციონის საბოლოო შედეგი შეიძლება შეიცვალოს.'}</p>
    {!supportsCostCurrency(unit)?<p>გამოთვლა ხელმისაწვდომია USD, EUR და GEL ვალუტაში. ამ ავტომობილის ხარჯები AUTO1-ის გუნდთან დააზუსტე; კონვერტაცია ავტომატურად არ ხდება.</p>:<><div className="cost-inputs">{costFields.map(([key,label])=><label key={key}>{label}<span><input aria-label={label} inputMode="decimal" maxLength={15} value={values[key]} onChange={event=>{setValues({...values,[key]:event.target.value.trim()});setChanged(true);}} placeholder="დასაზუსტებელია"/><small>{key==='markupPercent'?'%':unit}</small></span></label>)}</div>
    <div className="cost-result" aria-live="polite">{result.error?<p role="alert">გამოიყენე დადებითი თანხა ან 0, მაქსიმუმ ორი ათწილადი. დანამატის პროცენტი უნდა იყოს 0–100.</p>:<><span>{costTotalLabel(priceType,result.total!==null,!!pricing?.confirmed&&!changed)}</span><strong>{money(result.total??result.subtotal)}</strong>{result.missing.length>0&&<p>სრული თანხისთვის დასაზუსტებელია: {result.missing.join(', ')}.</p>}<small>თანხა არ არის გადახდის მოთხოვნა. შეძენამდე გადაამოწმე ფასი და ტარიფები AUTO1-ის გუნდთან.</small></>}</div>
    <button type="button" className="text-link" onClick={()=>{setValues(initial);setChanged(false);}}>საწყის მონაცემებზე დაბრუნება ↺</button></>}
    {pricing?.notes&&<p className="cost-notes">{pricing.notes}</p>}
  </section></LocalizedContent>;
}
