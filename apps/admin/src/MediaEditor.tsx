import { useEffect, useRef, useState } from "react";
import { ApiError, message, mutate } from "./api";
import { VehiclePhoto } from "./VehiclePhoto";
import "./media.css";

export const mediaThumbnail=(url:string)=>/^\/api\/v1\/media\/[a-f0-9-]{36}$/.test(url)?url+"?size=thumb":url;
export function MediaEditor({images,onChange,disabled,onBusy,onExpired}:{images:string[];onChange:(images:string[])=>void;disabled:boolean;onBusy:(busy:boolean)=>void;onExpired:()=>void}){
  const [link,setLink]=useState(""),[error,setError]=useState(""),[progress,setProgress]=useState(""),[announcement,setAnnouncement]=useState("");
  const [pending,setPending]=useState<{file:File;reason:string}[]>([]);
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  function addLink(){
    try{const url=new URL(link.trim());if(!["http:","https:"].includes(url.protocol)||url.username||url.password||!url.hostname||url.href.length>2048)throw new Error();
      if(images.includes(url.href))throw new Error();onChange([...images,url.href]);setLink("");setError("");setAnnouncement(`ფოტო დაემატა. გალერეაში ${images.length+1} / 20 ფოტოა; შესანახად დააჭირეთ „შენახვას“.`);
    }catch{setError("მიუთითეთ ახალი ფოტოს სწორი HTTP ან HTTPS ბმული.");}
  }
  async function upload(files:File[]){
    if(active.current||disabled||!files.length)return;if(files.length+images.length>20){setError("ერთ მანქანაზე მაქსიმუმ 20 ფოტო შეიძლება. გაათავისუფლეთ ადგილი ან შეამცირეთ მოლოდინში მყოფი სია.");return;}
    const controller=new AbortController();active.current=controller;
    onBusy(true);setError("");setPending([]);setAnnouncement("");const saved=[...images],remaining:{file:File;reason:string}[]=[];let uploaded=0;
    try{
      for(let i=0;i<files.length;i++){
        if(controller.signal.aborted)return;
        const file=files[i];let sending=false;setProgress(`მუშავდება ${i+1} / ${files.length}: ${file.name}`);
        try{
        if(!["image/jpeg","image/png"].includes(file.type)||file.size>10*1024*1024)throw new Error("აირჩიეთ JPEG ან PNG ფოტო, მაქსიმუმ 10 მბ.");
        // Browser decoding applies phone EXIF orientation before canvas strips metadata.
        const bitmap=await createImageBitmap(file,{imageOrientation:"from-image"});
        let photo:Blob;
        try{
          if(bitmap.width*bitmap.height>24_000_000)throw new Error("ფოტოს ზომა მაქსიმუმ 24 მეგაპიქსელი უნდა იყოს.");
          const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas");
          canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
          const context=canvas.getContext("2d");if(!context)throw new Error("ფოტოს მომზადება ვერ მოხერხდა.");
          context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
          photo=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("ფოტოს მომზადება ვერ მოხერხდა.")),"image/jpeg",0.9));
        }finally{bitmap.close();}
        if(controller.signal.aborted)return;
        const data=new FormData();data.set("file",photo,"vehicle.jpg");
        sending=true;
        const result=await mutate<{url:string}>("/api/v1/admin/media","POST",data,30000,controller.signal);
        if(controller.signal.aborted)return;
        saved.push(result.url);uploaded++;onChange([...saved]);
        }catch(err){
          if(controller.signal.aborted)return;
          if(err instanceof ApiError&&err.status===401){onExpired();return;}
          const reason=err instanceof ApiError?(err.code==="MEDIA_TOO_LARGE"?"ფოტო ზედმეტად დიდია.":err.code==="INVALID_MEDIA"?"ფოტო ვერ დამუშავდა. აირჩიეთ JPEG ან PNG.":message(err)):sending?message(err):err instanceof Error?err.message:"ფოტოს მომზადება ვერ მოხერხდა.";
          remaining.push({file,reason});
          // A bad image does not block other photos; a service failure pauses the queue.
          if(sending&&(!(err instanceof ApiError)||![400,413].includes(err.status))){
            remaining.push(...files.slice(i+1).map(file=>({file,reason:"ატვირთვა ჯერ არ დაწყებულა — სერვისთან კავშირის აღდგენის შემდეგ სცადეთ."})));break;
          }
        }
      }
      setPending(remaining);setAnnouncement(`დაემატა ${uploaded} ფოტო; მოლოდინშია ${remaining.length}. გალერეაში ${saved.length} / 20 ფოტოა. დამატებული ფოტოების შესანახად დააჭირეთ „შენახვას“.`);
    }finally{active.current=null;if(!controller.signal.aborted){onBusy(false);setProgress("");}}
  }
  function move(index:number,to:number){const next=[...images];const [image]=next.splice(index,1);next.splice(to,0,image);onChange(next);setAnnouncement(to===0?`ფოტო ${index+1} გახდა მთავარი ფოტო. შესანახად დააჭირეთ „შენახვას“.`:`ფოტო გადავიდა ${to+1}-ე ადგილზე. პირველი ფოტო მთავარ ფოტოდ გამოჩნდება. შესანახად დააჭირეთ „შენახვას“.`);}
  function remove(index:number){const next=images.filter((_,i)=>i!==index);onChange(next);setAnnouncement(next.length?`ფოტო ამოღებულია გალერეიდან. მთავარი ფოტო ${next[0]===images[0]?"უცვლელია":"ახლა გალერეის პირველი ფოტოა"}. შესანახად დააჭირეთ „შენახვას“.`:"გალერეა ცარიელია. შესანახად დააჭირეთ „შენახვას“.");}
  return <section className="media-editor full" aria-label="ფოტოების მართვა"><h2>ფოტოგალერეა <small>{images.length} / 20</small></h2>
    <p>პირველი ფოტო გამოჩნდება კატალოგში. გალერეის ცვლილებები ძალაში შევა მანქანის შენახვის შემდეგ.</p>
    {error&&<p role="alert" className="notice error">{error}</p>}{progress&&<p role="status">{progress}</p>}{announcement&&<p className="media-feedback" role="status" aria-live="polite">{announcement}</p>}
    {pending.length>0&&<div className="media-pending" aria-label="ატვირთვის მოლოდინში მყოფი ფოტოები"><h3>მოლოდინშია {pending.length} ფოტო</h3><p>უკვე დამატებული ფოტოები შენარჩუნებულია და ხელახლა არ აიტვირთება. მოლოდინში მყოფი ფაილები მხოლოდ ამ გახსნილ ფორმაში ინახება; ფორმიდან გასვლისას თავიდან არჩევა დაგჭირდებათ.</p><ul>{pending.map(({file,reason},index)=><li key={index}><div><strong>{file.name}</strong><span>{reason}</span></div><button type="button" className="secondary" disabled={disabled} onClick={()=>setPending(items=>items.filter((_,i)=>i!==index))} aria-label={file.name+" — მოლოდინის სიიდან ამოღება"}>ამოღება</button></li>)}</ul><div className="media-pending-actions"><button type="button" className="secondary" disabled={disabled||images.length+pending.length>20} onClick={()=>void upload(pending.map(item=>item.file))}>მოლოდინში მყოფი ფოტოების ხელახლა ცდა</button><button type="button" className="secondary" disabled={disabled} onClick={()=>setPending([])}>მოლოდინის სიის გასუფთავება</button></div>{images.length+pending.length>20&&<p>ხელახლა ცდისთვის გალერეაში ადგილი გაათავისუფლეთ ან მოლოდინის სია შეამცირეთ.</p>}</div>}
    <label className="media-upload">ფოტოების ატვირთვა<input type="file" accept="image/jpeg,image/png" multiple disabled={disabled||pending.length>0||images.length>=20} onChange={event=>{const files=Array.from(event.target.files??[]);event.target.value="";void upload(files);}}/><small>JPEG / PNG · თითოეული მაქსიმუმ 10 მბ და 24 MP{pending.length>0?" · ახალი ფაილების არჩევამდე დაასრულეთ ან გაასუფთავეთ მოლოდინის სია.":""}</small></label>
    <div className="media-link"><label>ან დაამატეთ ფოტოს ბმული<input type="url" value={link} maxLength={2048} disabled={disabled||images.length>=20} onChange={event=>setLink(event.target.value)} placeholder="https://..."/></label><button type="button" className="secondary" disabled={disabled||!link.trim()||images.length>=20} onClick={addLink}>დამატება</button></div>
    <ol className="media-grid">{images.map((url,index)=><li key={url}><div className="media-preview"><VehiclePhoto url={mediaThumbnail(url)} title={`ფოტო ${index+1}`} eager={index===0}/>{index===0&&<span className="badge published">მთავარი ფოტო</span>}</div><div className="media-actions">
      <button type="button" disabled={disabled||index===0} onClick={()=>move(index,0)} aria-label={`ფოტო ${index+1} გახდეს მთავარი`}>მთავარი</button>
      <button type="button" disabled={disabled||index===0} onClick={()=>move(index,index-1)} aria-label={`ფოტო ${index+1} წინ`}>←</button>
      <button type="button" disabled={disabled||index===images.length-1} onClick={()=>move(index,index+1)} aria-label={`ფოტო ${index+1} უკან`}>→</button>
      <button type="button" disabled={disabled} onClick={()=>remove(index)} aria-label={`ფოტო ${index+1} ამოიღეთ გალერეიდან`}>ამოღება</button>
    </div></li>)}</ol>{!images.length&&<p className="muted">ფოტოები ჯერ არ არის დამატებული.</p>}
  </section>;
}
