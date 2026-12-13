import test from "node:test";
import assert from "node:assert/strict";
import {moduleUrl} from "./loadTypescript.mjs";
const load=n=>import(moduleUrl(new URL("../src/lib/"+n+".ts",import.meta.url)));
const state=await load("saved");
const analytics=await load("browserAnalytics");
test("recent filters expire after 30 days, revoking analytics leaves manually saved entries intact",()=>{
 const memory=new Map();
 globalThis.localStorage={setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k),getItem:k=>memory.get(k)??null};
 globalThis.window=new EventTarget();
 try{
  const entry={href:"/search?make=Toyota&model=RAV4",label:"Toyota RAV4",at:Date.now()};
  const stale={...entry,at:Date.now()-31*86400000};
  state.writeSaved(state.savedKey,[stale]);
  state.writeSaved(state.recentKey,[entry,stale]);
  assert.deepEqual(state.readSaved(state.recentKey),[entry]);
  analytics.setAnalyticsConsent("denied");
  assert.deepEqual(state.readSaved(state.recentKey),[]);
  assert.deepEqual(state.readSaved(state.savedKey),[stale]);
 }finally{delete globalThis.localStorage;delete globalThis.window;}
});
