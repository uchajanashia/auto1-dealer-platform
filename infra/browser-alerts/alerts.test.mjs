import test from "node:test";
import assert from "node:assert/strict";
import {openQueue} from "./queue.mjs";
const query="make=Toyota&model=RAV4&sort=newest&page=0&size=24";
const rule=(n,rules=[query])=>({rules,locale:"ka",subscription:{endpoint:"https://fcm.googleapis.com/fcm/send/test"+n,keys:{p256dh:"a".repeat(87),auth:"b".repeat(22)}}});
const hour=3600000;
test("200 subscribers share one query and each get one combined notification per 24h",async t=>{
 const q=openQueue();t.after(q.close);
 for(let i=0;i<200;i++)q.replace(rule(i),0);
 assert.deepEqual(q.counts(),[200,1,200,0]);
 await q.scan(()=>["first"],0);
 assert.equal(await q.scan(()=>[],0),false);
 assert.equal(await q.sendOne(()=>{},0),false);
 await q.scan(()=>["second","first"],hour);
 await q.scan(()=>["third","second","first"],2*hour);
 assert.deepEqual(q.counts(),[200,1,200,200]);
 const sent=new Set();
 while(await q.sendOne(s=>sent.add(s.endpoint),2*hour)){}
 assert.equal(sent.size,200);
 await q.scan(()=>["third","first","old"],3*hour);
 assert.equal(q.counts()[3],0);
 await q.scan(()=>["fourth","third"],4*hour);
 assert.equal(await q.sendOne(()=>{},4*hour),false);
 assert.equal(await q.sendOne(()=>{},26*hour),true);
});
test("new devices cannot receive a result from a check already in progress",async t=>{
 const q=openQueue();t.after(q.close);
 q.replace(rule(1),0);
 await q.scan(()=>["first"],0);
 await q.scan(()=>{q.replace(rule(2),hour+1);return ["new","first"];},hour);
 assert.deepEqual(q.counts(),[2,1,2,1]);
 await q.sendOne(s=>assert.equal(s.endpoint,rule(1).subscription.endpoint),hour+2);
 assert.equal(await q.sendOne(()=>{},hour+3),false);
});
test("EV and ordinary searches are combined and the matching index is sent",async t=>{
 const q=openQueue();t.after(q.close);
 const ev="make=Tesla&sort=newest&electric=true&page=0&size=24";
 q.replace(rule(2,[query,ev]),0);
 for(const now of [0,hour])while(await q.scan(s=>s===ev&&now?["tesla"]:[],now)){}
 let payload;await q.sendOne((_,p)=>payload=p,hour);
 assert.deepEqual(payload,{locale:"ka",index:1});
});
test("failed reads never notify, throttling backs off, expired subscriptions are deleted",async t=>{
 const q=openQueue();t.after(q.close);q.replace(rule(1),0);
 await assert.rejects(q.scan(()=>Promise.reject(Error("offline")),0));
 await q.scan(()=>[],hour);await q.scan(()=>["new"],2*hour);
 assert.equal(q.counts()[3],1);
 await q.sendOne(()=>{throw {statusCode:429}},2*hour);
 assert.equal(await q.sendOne(()=>{},2*hour+1000),false);
 await q.sendOne(()=>{throw {statusCode:410}},3*hour);
 assert.deepEqual(q.counts(),[0,0,0,0]);
});
test("opt-out cancels queued alerts and unsupported destinations fail closed",async t=>{
 const q=openQueue();t.after(q.close);
 const bad=rule(9);bad.subscription.endpoint="https://example.com/invalid";assert.throws(()=>q.replace(bad,0));
 q.replace(rule(1),0);await q.scan(()=>[],0);await q.scan(()=>["car"],hour);
 q.replace(rule(1,[]),hour);assert.equal(await q.sendOne(()=>{},hour),false);
 q.replace(rule(2),0);q.prune(91*24*hour);assert.deepEqual(q.counts(),[0,0,0,0]);
});
