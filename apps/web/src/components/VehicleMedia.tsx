"use client";
import {LocalizedContent} from "./LocalizedContent";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { VehiclePhoto } from "./VehiclePhoto";
import { safeVideo } from "../lib/vehicleLabels";

export function VehicleMedia({imageUrl,videoUrl,title,href,detail=false,priority=false,sizes,overlay,countdown,onPhotoClick}:{imageUrl:string|null;videoUrl?:string|null;title:string;href?:string;detail?:boolean;priority?:boolean;sizes?:string;overlay?:ReactNode;countdown?:ReactNode;onPhotoClick?:()=>void}){
  const [playing,setPlaying]=useState(false),[failed,setFailed]=useState(false),id=useId(),player=useRef<HTMLVideoElement|null>(null);
  const video=safeVideo(videoUrl);
  useEffect(()=>{
    const stopOther=(event:Event)=>{if((event as CustomEvent<string>).detail!==id){player.current?.pause();setPlaying(false);}};
    const hidden=()=>{if(document.hidden){player.current?.pause();setPlaying(false);}};
    window.addEventListener("auto1-video-play",stopOther);document.addEventListener("visibilitychange",hidden);
    return()=>{window.removeEventListener("auto1-video-play",stopOther);document.removeEventListener("visibilitychange",hidden);};
  },[id]);
  useEffect(()=>{
    if(!playing)return;const current=player.current;
    return()=>{current?.pause();current?.removeAttribute("src");current?.load();};
  },[playing]);
  function start(){window.dispatchEvent(new CustomEvent("auto1-video-play",{detail:id}));setFailed(false);setPlaying(true);}
  const posterUrl=!detail&&imageUrl?.startsWith("/api/v1/media/")?imageUrl+"?size=thumb":imageUrl;
  const poster=<VehiclePhoto url={posterUrl} title={title} priority={detail||priority} sizes={detail?"(max-width: 760px) 100vw, 65vw":sizes??"(max-width: 560px) 100vw, (max-width: 900px) 50vw, 33vw"} quality={detail?75:65}/>;
  return <LocalizedContent><div className={"vehicle-media"+(detail?" is-detail":"")+(overlay?" is-card-media":"")+(playing?" is-playing":"")}>
    {playing&&video?<video ref={player} src={video} poster={imageUrl??undefined} controls playsInline autoPlay preload="none" aria-label={title+" — ვიდეო"} onPlay={()=>window.dispatchEvent(new CustomEvent("auto1-video-play",{detail:id}))} onError={()=>{setPlaying(false);setFailed(true);}}/>
      :<>{href?<Link className="vehicle-poster" href={href} prefetch={false} aria-label={"დეტალები: "+title}>{poster}</Link>:onPhotoClick?<button type="button" className="vehicle-poster gallery-open-photo" aria-label="ფოტოს გახსნა" onClick={onPhotoClick}>{poster}</button>:<div className="vehicle-poster">{poster}</div>}
        {overlay}
        {video&&<button type="button" className="video-play" aria-label={"ვიდეოს ნახვა: "+title} onClick={start}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z" fill="currentColor"/></svg>{failed?"ხელახლა ცდა":"ვიდეოს ნახვა"}</button>}</>}
    {countdown}
    {failed&&<span className="video-failed" role="status">ვიდეო დროებით მიუწვდომელია</span>}
    {playing&&(detail||overlay)&&<button className="media-close" type="button" aria-label="ფოტოზე დაბრუნება" title="ფოტოზე დაბრუნება" onClick={()=>{player.current?.pause();setPlaying(false);}}>ფოტოზე დაბრუნება</button>}
  </div></LocalizedContent>;
}
