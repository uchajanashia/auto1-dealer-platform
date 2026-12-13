// Offline test of the actual queue. No network or notification provider calls.
import {openQueue} from "./queue.mjs";
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
const q=openQueue();
const stamp=performance.now();
const makeRule=n=>"make=Example&model=M"+n+"&sort=newest&page=0&size=24";
for(let i=0;i<10000;i++){
 const subscription={endpoint:"https://fcm.googleapis.com/fcm/send/fixture-"+i,keys:{p256dh:"x".repeat(87),auth:"y".repeat(22)}};
 q.replace({subscription,locale:"ka",rules:[makeRule(i%200)]},0);
}
const loaded=performance.now();
let queries=0;
while(await q.scan(()=>{queries++;return ["before"];},0)){}
assert.equal(queries,200);assert.equal(q.counts()[3],0);
const start=performance.now();
while(await q.scan(()=>["after","before"],3600000)){}
const done=performance.now();
assert.deepEqual(q.counts(),[10000,200,10000,10000]);
let delivered=0;
while(await q.sendOne(()=>{delivered++},3600000)){}
assert.equal(delivered,10000);assert.equal(q.counts()[3],0);
console.log({devices:10000,queriesPerCycle:queries,queued:delivered,setupMs:Math.round(loaded-stamp),matchMs:Math.round(done-start),mockDrainMs:Math.round(performance.now()-done)});
q.close();
