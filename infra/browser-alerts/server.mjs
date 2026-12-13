import {existsSync,readFileSync,unlinkSync} from "node:fs";
import {createServer} from "node:http";
import {setTimeout as wait} from "node:timers/promises";
import webpush from "web-push";
import {openQueue} from "./queue.mjs";
process.umask(0o077);
const {AUTO1_ALERTS_KEY:key,AUTO1_ALERTS_SOCKET:socket,VAPID_SUBJECT:subject}=process.env;
const {publicKey,privateKey}=process.env.VAPID_KEY_FILE?JSON.parse(readFileSync(process.env.VAPID_KEY_FILE,"utf8")):{publicKey:process.env.VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY};
if(!socket&&(!key||key.length<32))throw Error("Missing local relay configuration");
const enabled=process.env.AUTO1_PUSH_DELIVERY==="enabled";
if(enabled)webpush.setVapidDetails(subject,publicKey,privateKey);
const queue=openQueue(enabled?"alerts.sqlite":"preview.sqlite");
const origin=new URL(process.env.CORE_API_URL??"http://127.0.0.1:8080");
const server=createServer(async(req,res)=>{
 res.setHeader("Cache-Control","no-store");
 if(req.url!=="/subscriptions"||(!socket&&req.headers.authorization!=="Bearer "+key))return res.writeHead(403).end();
 if(req.method==="GET")return res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({enabled,publicKey:enabled?publicKey:null}));
 if(req.method!=="POST"||!enabled)return res.writeHead(503).end();
 try{
  let s="";
  for await(const chunk of req){s+=chunk;if(s.length>20000)throw Error();}
  queue.replace(JSON.parse(s));res.writeHead(204).end();
 }catch{res.writeHead(400).end();}
});
if(socket){
 if(existsSync(socket))unlinkSync(socket);
 server.listen(socket);
}else server.listen(39481,"127.0.0.1");
async function latest(q){
 const url=new URL("/api/v1/catalog",origin);url.search=q;
 const result=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!result.ok)throw Error();
 const {items}=await result.json();
 if(!Array.isArray(items)||items.some(item=>item?.status!=="published"))throw Error("Invalid catalog");
 return items.map(x=>x.id);
}
async function deliver(sub,payload){
 if(!enabled)throw Error("Disabled");
 await webpush.sendNotification(sub,JSON.stringify(payload),{TTL:21600,timeout:8000,urgency:"normal",topic:"auto1-matches"});
}
async function run(){
 let nextScan=0,nextPrune=0;
 for(;;){
  try{
   if(Date.now()>=nextPrune){queue.prune();nextPrune=Date.now()+86400000;}
   if(Date.now()>=nextScan){
    nextScan=Date.now()+2000;
    if(!await queue.scan(latest))nextScan=Date.now()+15000;
   }
   const sent=await queue.sendOne(deliver);
   await wait(sent?500:2000);
  }catch{console.warn("Alert worker deferred this cycle");await wait(10000);}
 }
}
if(enabled)run();
