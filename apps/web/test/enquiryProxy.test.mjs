import test from 'node:test';
import assert from 'node:assert/strict';
import {moduleUrl} from './loadTypescript.mjs';
const {enquiryProxy}=await import(moduleUrl(new URL('../src/lib/enquiryProxy.ts',import.meta.url)));
test('same-origin form proxy preserves DNT and bot classification without trusting forwarded identity',async()=>{
 const original=globalThis.fetch;let options;
 try{
  globalThis.fetch=async(_url,input)=>{options=input;return new Response(null,{status:202});};
  const response=await enquiryProxy(new Request('http://localhost/api/v1/enquiries',{method:'POST',headers:{DNT:'1','User-Agent':'QA bot','X-Forwarded-For':'untrusted','X-CSRF-TOKEN':'test-token'}}),'/api/v1/enquiries','{}');
  assert.equal(response.status,202);assert.equal(options.headers.DNT,'1');assert.equal(options.headers['User-Agent'],'QA bot');assert.equal(options.headers['X-Forwarded-For'],undefined);assert.equal(response.headers.get('Cache-Control'),'no-store');
 }finally{globalThis.fetch=original;}
});
test('trusted proxy chain preserves distinct validated client IPs and drops malformed addresses',async()=>{
 const original=globalThis.fetch,forwarded=[];
 try{
  globalThis.fetch=async(_url,input)=>{forwarded.push(input.headers['X-Forwarded-For']);return new Response(null,{status:204});};
  for(const value of ['203.0.113.25, 172.18.0.3','2001:db8::25, 172.18.0.3','not-an-ip, 172.18.0.3','203.0.113.25, invalid','203.0.113.25:1234'])await enquiryProxy(new Request('http://localhost/api/v1/enquiries',{headers:{'X-Forwarded-For':value}}),'/api/v1/enquiries','{}');
  assert.deepEqual(forwarded,['203.0.113.25','2001:db8::25',undefined,undefined,undefined]);
 }finally{globalThis.fetch=original;}
});
