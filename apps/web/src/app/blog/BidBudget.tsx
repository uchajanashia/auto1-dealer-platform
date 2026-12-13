"use client";
import {useState} from "react";
import {bidLimit} from "../../lib/journal/budget";

export function BidBudget({english}:{english:boolean}) {
  const labels=english?["Total budget","All fees, delivery and clearance","Reserve for first service"]:
    ["მთლიანი ბიუჯეტი","ყველა საკომისიო, გადაზიდვა და გაფორმება","პირველი სერვისის რეზერვი"];
  const [values,setValues]=useState(["12000","2700","500"]);
  const result=bidLimit(values);
  return <section className="bid-budget">
    <h2>{english?"Calculate your bid limit":"გამოთვალე მაქსიმალური ფსონი"}</h2>
    <p>{english?"Replace the example with your own figures in USD. Recheck fees at your bid limit.":"შეცვალე მაგალითის თანხები შენი მონაცემებით დოლარში. მიღებულ ზღვარზე საკომისიო ხელახლა გადაამოწმე."}</p>
    {labels.map((label,i)=><label key={label}>{label}
      <input type="text" inputMode="decimal" maxLength={12} value={values[i]} onChange={e=>setValues(values.map((v,j)=>j===i?e.target.value:v))}/>
    </label>)}
    <output aria-live="polite">{result===null?(english?"Enter all amounts in USD.":"შეავსე ყველა თანხა დოლარში."):
      result<=0?(english?"No budget left for a bid.":"ფსონისთვის თანხა აღარ რჩება."):
      (english?"Bid limit":"ფსონის ზღვარი")+" · $"+result.toFixed(2)}</output>
  </section>;
}
