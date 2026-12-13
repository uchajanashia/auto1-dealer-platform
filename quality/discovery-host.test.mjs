// Simulate the public Host header against loopback only. Never resolves auto1.ge.
import test from "node:test";
import {spawn} from "node:child_process";
import {get} from "node:http";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
function page(path,host="auto1.ge"){
 return new Promise((ok,fail)=>{
  get({hostname:"127.0.0.1",port:3251,path,headers:{Host:host,"User-Agent":"Googlebot"}},r=>{
   let html="";r.setEncoding("utf8");r.on("data",data=>html+=data);
   r.on("end",()=>ok({code:r.statusCode,header:r.headers["x-robots-tag"],robots:html.match(/<meta name="robots" content="([^"]+)"/)?.[1],html}));
  }).on("error",fail);
 });
}
test("indexable model on public host only, extra filters remain excluded",async t=>{
 const child=spawn(process.execPath,["apps/web/.next/standalone/apps/web/server.js"],{windowsHide:true,stdio:"ignore",env:{...process.env,
  PORT:"3251",HOSTNAME:"127.0.0.1",AUTO1_INDEXABLE:"true",AUTO1_PUBLIC_SITE_URL:"https://auto1.ge",CORE_API_URL:"http://127.0.0.1:3248",AUTO1_ALERTS_KEY:""}});
 t.after(()=>child.kill());
 let ready=false;
 for(let i=0;i<35&&!ready;i++){await delay(150);if(child.exitCode!==null)throw Error("Cannot start isolated test");try{ready=(await page("/robots.txt")).code===200;}catch{}}
 assert.ok(ready);
 const route="/models/toyota/rav4";
 for(const path of [route,"/ru"+route,"/en"+route,"/search?make=Toyota&model=RAV4"]){
  const r=await page(path);assert.equal(r.code,200);assert.equal(r.header,undefined);
  assert.match(r.robots,/^index, follow$/);
  assert.ok(r.html.includes('rel="canonical" href="https://auto1.ge'+(path.startsWith("/search")?route:path)+'"'));
 }
 for(const path of ["/search?make=Toyota&model=RAV4&yearMin=2020","/search?make=Toyota&model=RAV4&page=2","/search?make=Toyota&model=NoSuchCar","/saved"]){
  assert.match((await page(path)).robots,/^noindex/);
 }
 assert.match((await page(route,"localhost")).header,/noindex/);
});
