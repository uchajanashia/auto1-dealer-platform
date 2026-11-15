import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
const ajv=new Ajv({allErrors:true});addFormats(ajv);
const schema=path=>ajv.compile(JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8')));
const receipt=schema('../enquiry-receipt.schema.json'),enquiry=schema('../admin-enquiry.schema.json');
const id='00000000-0000-4000-8000-000000000001';
test('public receipt cannot expose customer contact or internal notes',()=>{
  assert(receipt({id,state:'RECEIVED'}));for(const extra of [{phone:'+995555000000'},{note:'Internal'},{request_fingerprint:'private'},{name:'Customer'}])assert.equal(receipt({id,state:'RECEIVED',...extra}),false);
});
test('staff enquiry has bounded fields, known status and no internal request key',()=>{
  const value={id,name:'Fixture',phone:'+995555000000',message:'',email:'fixture@example.com',subject:'Contact',listingId:null,listingTitle:null,status:'NEW',note:'',revision:1,createdAt:'2026-11-08T10:00:00Z',updatedAt:'2026-11-08T10:00:00Z'};
  assert(enquiry(value));for(const extra of [{request_key:id},{revision:0},{status:'UNKNOWN'},{note:'x'.repeat(4001)}])assert.equal(enquiry({...value,...extra}),false);
});
