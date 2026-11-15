import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
const ajv=new Ajv({allErrors:true});addFormats(ajv);
const valid=ajv.compile(JSON.parse(readFileSync(new URL('../manheim-run-history.schema.json',import.meta.url),'utf8')));
const run={id:'00000000-0000-4000-8000-000000000001',state:'PARTIAL',seen:251,stored:200,errorCode:'INCOMPLETE_RESPONSE',startedAt:'2026-11-06T12:00:00Z',completedAt:'2026-11-06T12:00:30Z'};
test('empty, active and partial import histories conform',()=>{
  for(const page of [{items:[],nextCursor:null},{items:[run],nextCursor:'cursor_123'},{items:[{...run,state:'RUNNING',errorCode:null,completedAt:null}],nextCursor:null}])assert.equal(valid(page),true,JSON.stringify(valid.errors));
});
test('history rejects secrets, arbitrary provider errors and unbounded pages',()=>{
  for(const patch of [{token:'secret'},{checkpoint:{}},{errorCode:'secret-provider-body'},{seen:-1},{id:'not-a-uuid'},{startedAt:'unknown'},{state:'UNKNOWN'}])assert.equal(valid({items:[{...run,...patch}],nextCursor:null}),false);
  assert.equal(valid({items:Array(101).fill(run),nextCursor:null}),false);
  assert.equal(valid({items:[run],nextCursor:'unsafe&limit=999'}),false);
  assert.equal(valid({items:[run],nextCursor:null,credential:'secret'}),false);
});
