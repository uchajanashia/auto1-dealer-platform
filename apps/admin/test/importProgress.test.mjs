import test from 'node:test';
import assert from 'node:assert/strict';
import {elapsedSeconds,durationLabel} from '../src/importProgress.ts';
const startedAt='2026-11-06T16:44:22.105Z';
test('active elapsed time advances independently of received counters',()=>{
  const run={state:'RUNNING',startedAt,completedAt:null};
  assert.equal(elapsedSeconds(run,Date.parse(startedAt)+7000),7);
  assert.equal(elapsedSeconds(run,Date.parse(startedAt)+8000),8);
});
test('terminal states freeze at the recorded end, including failed partial imports',()=>{
  for(const state of ['COMPLETED','FAILED','PARTIAL','INTERRUPTED']){
    assert.equal(elapsedSeconds({state,startedAt,completedAt:'2026-11-06T16:54:09.145Z'},Date.parse(startedAt)+9999999),587);
  }
  assert.equal(durationLabel(587),'9 წთ 47 წმ');
  assert.equal(durationLabel(3723),'1 სთ 2 წთ 3 წმ');
});
test('missing dates do not invent a duration; clock skew never displays negative time',()=>{
  assert.equal(elapsedSeconds({state:'FAILED',startedAt,completedAt:null},Date.now()),null);
  assert.equal(elapsedSeconds({state:'RUNNING',startedAt:'bad',completedAt:null},Date.now()),null);
  assert.equal(elapsedSeconds({state:'RUNNING',startedAt,completedAt:null},Date.parse(startedAt)-5000),0);
  assert.equal(durationLabel(null),'—');
});
