import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
test("worker shows a localised alert and opens the selected saved search only on this origin",async()=>{
 const handlers={},shown=[],opened=[];
 const self={location:{origin:"https://auto1.invalid"},addEventListener:(k,fn)=>handlers[k]=fn,
  registration:{showNotification:(title,options)=>shown.push({title,options})},clients:{openWindow:url=>opened.push(url)}};
 vm.runInNewContext(readFileSync(new URL("../../apps/web/public/auto1-alerts.js",import.meta.url),"utf8"),{self,URL});
 handlers.push({data:{json:()=>({index:2,locale:"en"})},waitUntil:()=>{}});
 assert.equal(shown.length,1);assert.match(shown[0].options.body,/New cars/);
 handlers.notificationclick({notification:{data:shown[0].options.data,close(){}},waitUntil:()=>{}});
 handlers.notificationclick({notification:{data:{url:"https://example.org/"},close(){}},waitUntil:()=>{}});
 assert.deepEqual(opened,["https://auto1.invalid/en/saved?match=2","https://auto1.invalid/saved"]);
});
