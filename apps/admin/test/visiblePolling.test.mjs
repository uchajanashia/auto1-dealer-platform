import test from 'node:test';
import assert from 'node:assert/strict';
import {startVisiblePolling,statusPollDelay} from '../src/visiblePolling.ts';

class Visibility extends EventTarget{
  hidden=false;
  show(value){this.hidden=!value;this.dispatchEvent(new Event('visibilitychange'));}
}
const flush=async()=>{await Promise.resolve();await Promise.resolve();};
test('hidden tabs cancel work, returning refreshes once, stop removes listeners',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const visibility=new Visibility();let calls=0;const signals=[];
  const stop=startVisiblePolling(async signal=>{calls++;signals.push(signal);return 15000;},visibility);
  await flush();assert.equal(calls,1);
  visibility.show(false);t.mock.timers.tick(60000);await flush();assert.equal(calls,1);
  visibility.show(true);await flush();assert.equal(calls,2);
  t.mock.timers.tick(15000);await flush();assert.equal(calls,3);
  stop();visibility.show(false);visibility.show(true);t.mock.timers.tick(60000);await flush();assert.equal(calls,3);
});
test('in-flight responses cannot schedule a duplicate poll after hiding',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const visibility=new Visibility(),pending=[];let calls=0;
  const stop=startVisiblePolling(signal=>{calls++;return new Promise(resolve=>pending.push({signal,resolve}));},visibility);
  t.mock.timers.tick(60000);assert.equal(calls,1);
  visibility.show(false);assert(pending[0].signal.aborted);
  visibility.show(true);assert.equal(calls,2);
  pending[0].resolve(1500);await flush();t.mock.timers.tick(30000);assert.equal(calls,2);
  pending[1].resolve(15000);await flush();t.mock.timers.tick(15000);assert.equal(calls,3);
  stop();assert(pending[2].signal.aborted);pending[2].resolve(1500);await flush();
});
test('a hidden initial tab waits; terminal auth outcome does not retry',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const visibility=new Visibility();visibility.hidden=true;let calls=0;
  const stop=startVisiblePolling(async()=>{calls++;return null;},visibility);
  assert.equal(calls,0);visibility.show(true);await flush();assert.equal(calls,1);
  t.mock.timers.tick(60000);assert.equal(calls,1);stop();
});
test('running jobs stay responsive, idle requests drop, repeated failures back off',()=>{
  assert.equal(statusPollDelay(true,0),1500);assert.equal(statusPollDelay(false,0),15000);
  assert.deepEqual([1,2,3,4,5,100].map(n=>statusPollDelay(false,n)),[3000,6000,12000,24000,30000,30000]);
});
