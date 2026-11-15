"use client";
import { useRef, useState } from "react";
import { VehicleMedia } from "./VehicleMedia";
import { VehiclePhoto } from "./VehiclePhoto";
import "./gallery.css";

export function VehicleGallery({images,title,videoUrl}:{images:string[];title:string;videoUrl?:string|null}){
  const [selected,setSelected]=useState(0),[expanded,setExpanded]=useState(false),dialog=useRef<HTMLDialogElement>(null);
  const touchStart=useRef<{pointerId:number;x:number;y:number}|null>(null);
  const index=Math.min(selected,Math.max(0,images.length-1)),url=images[index]??null;
  const move=(delta:number)=>setSelected(value=>(value+delta+images.length)%images.length);
  function keys(event:React.KeyboardEvent){if(images.length<2)return;if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();move(event.key==="ArrowLeft"?-1:1);}}
  function pointerDown(event:React.PointerEvent<HTMLElement>){
    touchStart.current=null;
    if(event.pointerType!=="touch"||images.length<2)return;
    const target=event.target;
    if(target instanceof Element&&target.closest("button,a,video,input,textarea,select"))return;
    touchStart.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY};
  }
  function pointerUp(event:React.PointerEvent<HTMLElement>){
    const start=touchStart.current;touchStart.current=null;
    if(!start||start.pointerId!==event.pointerId)return;
    const dx=event.clientX-start.x,dy=event.clientY-start.y;
    if(Math.abs(dx)>=52&&Math.abs(dy)<=Math.max(72,Math.abs(dx)*0.65))move(dx<0?1:-1);
  }
  return <div className="vehicle-gallery" role="region" aria-label="ავტომობილის ფოტოგალერეა" onKeyDown={keys}>
    <div className="gallery-swipe-area" onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={()=>{touchStart.current=null;}}>
      <VehicleMedia key={url} imageUrl={url} videoUrl={videoUrl} title={title} detail/>
    </div>
    {images.length>0&&<div className="gallery-toolbar"><span aria-live="polite">ფოტო {index+1} / {images.length}</span><div><button type="button" aria-label="წინა ფოტო" disabled={images.length<2} onClick={()=>move(-1)}>←</button><button type="button" aria-label="შემდეგი ფოტო" disabled={images.length<2} onClick={()=>move(1)}>→</button><button type="button" onClick={()=>{setExpanded(true);dialog.current?.showModal();}}>გადიდება ↗</button></div></div>}
    {images.length>1&&<div className="gallery-thumbnails">{images.map((image,i)=><button key={image} type="button" aria-label={`ფოტო ${i+1}`} aria-pressed={i===index} onClick={()=>setSelected(i)}><VehiclePhoto url={image.startsWith("/api/v1/media/")?image+"?size=thumb":image} title={`${title} — ფოტო ${i+1}`} sizes="100px"/></button>)}</div>}
    <dialog ref={dialog} onClose={()=>setExpanded(false)} className="gallery-dialog" aria-label={title+" — გადიდებული ფოტო"} onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={()=>{touchStart.current=null;}}><div className="gallery-dialog-heading"><span>{index+1} / {images.length}</span><button type="button" onClick={()=>dialog.current?.close()} autoFocus>დახურვა ✕</button></div>
      {expanded&&<VehiclePhoto url={url} title={`${title} — ფოტო ${index+1}`} priority sizes="(max-width: 1124px) 100vw, 1100px" quality={75}/>}
      {images.length>1&&<div className="gallery-dialog-navigation"><button type="button" onClick={()=>move(-1)} aria-label="წინა გადიდებული ფოტო">← წინა</button><button type="button" onClick={()=>move(1)} aria-label="შემდეგი გადიდებული ფოტო">შემდეგი →</button></div>}
    </dialog>
  </div>;
}
