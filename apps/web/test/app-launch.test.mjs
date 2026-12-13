import assert from "node:assert/strict";
import test from "node:test";
import {moduleUrl} from "./loadTypescript.mjs";
import {readFileSync} from "node:fs";
const s=await import(moduleUrl(new URL("../src/lib/saved.ts",import.meta.url)));
test("icon opens the chosen local search, in its language, until it is removed",()=>{
 const memory=new Map();
 globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 globalThis.window=new EventTarget();
 const a={href:"/search?make=Toyota&model=RAV4",label:"RAV4",at:1};
 const b={href:"/electric?make=Tesla",label:"Tesla",at:2};
 try{
  assert.equal(s.appStart(),"/search");
  assert.equal(s.chooseAppFilter(a.href,"ka"),false);
  s.writeSaved(s.savedKey,[a,b]);
  assert.ok(s.chooseAppFilter(a.href,"en"));
  s.writeSaved(s.savedKey,[b,a]);
  assert.equal(s.appStart(),"/en"+a.href);
  assert.ok(s.chooseAppFilter(b.href,"ka"));
  assert.equal(s.appStart(),b.href);
  s.writeSaved(s.savedKey,[a]);
  s.writeSaved(s.savedKey,[a,b]);
  assert.equal(s.appStart(),"/search");
  localStorage.setItem("auto1-app-filter-v1",JSON.stringify({href:"https://example.org",locale:"ka"}));
  assert.equal(s.appStart(),"/search");
  assert.ok(s.chooseAppFilter(a.href,"ru"));
  assert.ok(s.chooseAppFilter("","ru"));
  assert.equal(s.appStart(),"/search");
  assert.equal(JSON.parse(readFileSync(new URL("../public/site.webmanifest",import.meta.url))).start_url,"/saved?launch=1");
 }finally{delete globalThis.localStorage;delete globalThis.window;}
});
