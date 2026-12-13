"use client";
import {LocalizedContent} from "./LocalizedContent";
import {useId,useLayoutEffect,useRef,useState,type CSSProperties} from "react";
import {createPortal} from "react-dom";
import {BrandLogo} from "./BrandLogo";
type Option={value:string;label:string;disabled?:boolean};

function catalogPopupPosition(trigger: HTMLElement, boundary: HTMLElement, yearGrid: boolean): CSSProperties {
 const button = trigger.getBoundingClientRect();
 const sort = boundary.classList.contains("catalog-sort");
 const panel = sort ? button : boundary.getBoundingClientRect();
 const anchor = (yearGrid ? trigger.closest("fieldset") : null)?.getBoundingClientRect() ?? button;
 const edge = 12;
 const leftEdge = Math.max(edge, panel.left);
 const rightEdge = Math.min(window.innerWidth - edge, panel.right);
 const width = Math.min(Math.max(220, anchor.width), Math.max(0, rightEdge - leftEdge));
 const left = Math.max(leftEdge, Math.min(anchor.left, rightEdge - width));

 const bottomEdge = window.innerHeight - edge;
 const below = Math.max(edge, Math.min(button.bottom + 6, bottomEdge));
 const above = Math.max(edge, Math.min(button.top - 6, bottomEdge));
 const spaceBelow = bottomEdge - below;
 const spaceAbove = above - edge;
 const desktop = window.matchMedia("(min-width: 1021px)").matches;
 const heightLimit = sort ? 440 : desktop ? 560 : 360;
 // When neither side fits the eight choices, use the viewport without narrowing the menu.
 if(sort && Math.max(spaceAbove,spaceBelow)<heightLimit){
  const maxHeight=Math.min(heightLimit,window.innerHeight-2*edge);
  return {left,width,maxHeight,top:(window.innerHeight-maxHeight)/2};
 }
 const openAbove = spaceBelow < (sort || desktop ? heightLimit : 280) && spaceAbove > spaceBelow;
 const maxHeight = Math.min(heightLimit, openAbove ? spaceAbove : spaceBelow);
 return {left, width, maxHeight, ...(openAbove ? {bottom: window.innerHeight - above} : {top: below})};
}

export function SelectPicker({name,label,value,defaultValue="",options,placeholder="ყველა",disabled=false,onChange,logos=false,allowClear=true,yearGrid=false}:{name:string;label:string;value?:string;defaultValue?:string;options:Option[];placeholder?:string;disabled?:boolean;onChange?:(value:string)=>void;logos?:boolean;allowClear?:boolean;yearGrid?:boolean}){
 const [internal,setInternal]=useState(defaultValue),[open,setOpen]=useState(false),[query,setQuery]=useState("");
 const current=value??internal;const id=useId();const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 const [layout,setLayout]=useState<{catalog:boolean;electric?:boolean;sheet?:boolean;position:CSSProperties}>({catalog:false,position:{}});
 useLayoutEffect(()=>{
  const button=trigger.current;
  if(!open||!button)return;
  const boundary=button.closest<HTMLElement>("[data-catalog-picker-boundary]");
  const viewport=window.visualViewport;
  const mobile=window.matchMedia("(max-width: 1020px)");
  const isSheet=()=>Boolean(boundary&&!boundary.classList.contains("catalog-sort")&&mobile.matches);
  function measure(event?:Event){
   if(!button)return;
   if(isSheet()){
    // The keyboard can shrink or pan the visual viewport without resizing the document.
    if(event?.type==="scroll"&&event.target!==viewport)return;
    const height=viewport?.height??window.innerHeight;
    const top=viewport?.offsetTop??0;
    const sheetHeight=Math.min(820,height-(height<500?8:Math.round(height*.1)));
    setLayout({catalog:true,electric:boundary?.hasAttribute("data-electric"),sheet:true,
     position:{top:top+height-sheetHeight,height:sheetHeight}});
    return;
   }
   const rect=button.getBoundingClientRect();
   const position=boundary?catalogPopupPosition(button,boundary,yearGrid):{
    top:Math.max(12,Math.min(rect.bottom+8,window.innerHeight-340)),
    left:Math.max(12,Math.min(rect.left,window.innerWidth-372)),
    width:Math.min(360,window.innerWidth-24),
   };
   setLayout({catalog:Boolean(boundary),electric:boundary?.hasAttribute("data-electric"),position});
  }
  measure();
  window.addEventListener("resize",measure);
  window.addEventListener("scroll",measure,true);
  viewport?.addEventListener("resize",measure);
  viewport?.addEventListener("scroll",measure);
  const frame=requestAnimationFrame(()=>{
   const popup=menu.current;
   if(isSheet()){
    // Keep the keyboard closed until the visitor explicitly taps search.
    popup?.querySelector<HTMLElement>(".picker-heading button")?.focus({preventScroll:true});
    popup?.querySelector(".picker-options button[aria-pressed=true]:not(:first-child)")?.scrollIntoView({block:"nearest"});
    return;
   }
   (popup?.querySelector<HTMLElement>(".sort-picker-layer [aria-pressed=true]")??popup?.querySelector<HTMLElement>(".picker-search")??popup?.querySelector<HTMLElement>("button"))?.focus({preventScroll:true});
   if(popup?.closest(".sort-picker-layer"))popup.querySelector("[aria-pressed=true]")?.scrollIntoView({block:"nearest"});
  });
  return()=>{cancelAnimationFrame(frame);window.removeEventListener("resize",measure);window.removeEventListener("scroll",measure,true);viewport?.removeEventListener("resize",measure);viewport?.removeEventListener("scroll",measure);};
 },[open,yearGrid]);
 function close(){setOpen(false);setQuery("");trigger.current?.focus({preventScroll:layout.sheet});}
 function choose(next:string){setInternal(next);onChange?.(next);close();}
 const shown=options.filter(o=>o.label.toLowerCase().includes(query.toLowerCase()));
 const favorites=["Toyota","Mercedes-Benz","BMW","Hyundai","Honda","Tesla","Jeep","Kia","Nissan","Ford"].map(v=>options.find(o=>o.value.toLowerCase()===v.toLowerCase())).filter((o):o is Option=>Boolean(o));
 const heading=layout.sheet&&yearGrid?(name==="yearMin"?"საწყისი წელი":"ბოლო წელი"):label;
 const shortcuts=logos&&favorites.length>0&&<div className="make-picker-favorites">{favorites.map(o=><button type="button" key={o.value} aria-label={o.label} title={o.label} aria-pressed={current===o.value} onClick={()=>choose(o.value)}><BrandLogo make={o.value}/><span>{o.label}</span></button>)}</div>;
 const optionList=open?<div className={"picker-options"+(yearGrid?" year-options":"")}>{allowClear&&<button type="button" aria-pressed={!current} onClick={()=>choose("")}><span>{placeholder}</span><span aria-hidden="true">{!current?"✓":""}</span></button>}{shown.map(o=><button key={o.value} type="button" disabled={o.disabled} aria-pressed={current===o.value} onClick={()=>choose(o.value)}>{logos&&<BrandLogo make={o.value}/>}<span>{o.label}</span><span aria-hidden="true">{current===o.value?"✓":""}</span></button>)}{!shown.length&&<p>ვერ მოიძებნა</p>}</div>:null;
 return <LocalizedContent><div className="select-picker"><span className="make-picker-label" id={id+"-label"}>{label}</span><input name={name} type="hidden" value={current} disabled={disabled}/><button ref={trigger} type="button" className="make-picker-trigger" disabled={disabled} aria-labelledby={id+"-label "+id+"-value"} aria-expanded={open} aria-controls={open?id:undefined} aria-haspopup="dialog" onClick={()=>setOpen(true)}>{logos&&current&&<BrandLogo make={current}/>}<span id={id+"-value"}>{options.find(o=>o.value===current)?.label||current||placeholder}</span><span aria-hidden="true"><svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span></button>
 {open&&createPortal(<LocalizedContent><div className={"picker-layer"+(name==="sort"?" sort-picker-layer":"")+(layout.catalog?" catalog-picker-layer":"")+(layout.electric?" electric-picker-layer":"")+(layout.sheet?" catalog-picker-sheet":"")} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();close();}if(e.key==="Tab"){const nodes=Array.from(menu.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input')??[]);const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();const nodes=Array.from(menu.current?.querySelectorAll<HTMLElement>('.picker-options button:not(:disabled)')??[]);const at=nodes.indexOf(document.activeElement as HTMLElement);nodes[(at+(e.key==="ArrowDown"?1:-1)+nodes.length)%nodes.length]?.focus();}}}>
 <div className="picker-backdrop" onClick={close}/><div ref={menu} className={"picker-popup"+(yearGrid?" year-popup":"")} id={id} role="dialog" aria-modal="true" aria-label={heading} style={layout.position}>
 <div className="picker-heading"><strong>{heading}</strong><button type="button" aria-label="დახურვა" onClick={close}>×</button></div>
 {!layout.sheet&&shortcuts}
 {!yearGrid&&(options.length>8||(layout.sheet&&logos&&options.length>0))&&<input className="picker-search" aria-label={label+" — ძიება"} placeholder="ძიება…" value={query} onChange={e=>{setQuery(e.target.value);menu.current?.querySelector(".picker-sheet-scroll")?.scrollTo(0,0);}}/>}
 {layout.sheet?<div className="picker-sheet-scroll">{!query&&shortcuts}{optionList}</div>:optionList}</div></div></LocalizedContent>,document.body)}</div></LocalizedContent>;
}
