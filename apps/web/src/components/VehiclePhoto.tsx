"use client";
import { useState } from "react";
import Image from "next/image";
function canOptimize(url:string){
  try{const parsed=new URL(url);return parsed.protocol==="https:"&&parsed.hostname==="images.cdn.manheim.com"&&!parsed.username&&!parsed.password;}catch{return false;}
}
export function VehiclePhoto({url,title,priority=false,sizes="(max-width: 560px) 100vw, (max-width: 900px) 50vw, 33vw",quality=65}:{url:string|null;title:string;priority?:boolean;sizes?:string;quality?:65|75}){
  const [failed,setFailed]=useState<string|null>(null);
  const [bypassOptimizer,setBypassOptimizer]=useState<string|null>(null);
  if(!url||failed===url)return <div className="image-placeholder" role="img" aria-label={title+" — ფოტო არ არის ხელმისაწვდომი"}>AUTO1</div>;
  const optimized=canOptimize(url)&&bypassOptimizer!==url;
  const onError=()=>optimized?setBypassOptimizer(url):setFailed(url);
  return optimized
    ? <Image className="listing-image" src={url} alt={title} width={1600} height={1000} sizes={sizes} quality={quality} preload={priority} loading={priority?undefined:"lazy"} fetchPriority={priority?undefined:"auto"} decoding="async" referrerPolicy="no-referrer" onError={onError}/>
    : <img className="listing-image" src={url} alt={title} loading={priority?"eager":"lazy"} fetchPriority={priority?"high":"auto"} decoding="async" referrerPolicy="no-referrer" onError={onError}/>;
}
