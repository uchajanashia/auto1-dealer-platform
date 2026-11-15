'use client';
import {useEffect} from 'react';
/** Preview remains readable and scrollable; links and business forms cannot submit. */
export function SitePreviewGuard({active}:{active:boolean}){
 useEffect(()=>{
  if(!active)return;
  const protect=()=>{document.querySelectorAll('a').forEach(a=>{a.setAttribute('aria-disabled','true');a.setAttribute('tabindex','-1');});document.querySelectorAll('form input,form select,form textarea,form button').forEach(el=>{(el as HTMLInputElement).disabled=true;});};
  const block=(event:Event)=>{if(event.type==='submit'||event.target instanceof Element&&event.target.closest('a,form')){event.preventDefault();event.stopImmediatePropagation();}};
  protect();const observer=new MutationObserver(protect);observer.observe(document.body,{childList:true,subtree:true});document.addEventListener('click',block,true);document.addEventListener('submit',block,true);
  return()=>{observer.disconnect();document.removeEventListener('click',block,true);document.removeEventListener('submit',block,true);};
 },[active]);return null;
}
