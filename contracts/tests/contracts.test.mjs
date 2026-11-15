import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const ajv = new Ajv({ allErrors: true, strictRequired: false });
addFormats(ajv);
const catalog = ajv.compile(json('../catalog.schema.json'));
const options = ajv.compile(json('../catalog-options.schema.json'));
const event = ajv.compile(json('../source-event.schema.json'));
const upsert = json('../fixtures/source-upsert.json');

test('public catalog accepts empty inventory', () => assert.equal(catalog({items: [], total: 0}), true));
test('catalog supports bounded page metadata and keeps filter options public-only',()=>{
  assert.equal(catalog({items:[],total:130,page:5,size:24}),true);
  assert.equal(catalog({items:[],total:130,page:-1,size:101}),false);
  const value={makes:[{name:'Toyota',models:['Camry']}],currencies:['USD'],fuelTypes:['Hybrid'],transmissions:['Automatic'],locations:['Tbilisi'],sources:['manual'],truncated:false};
  assert.equal(options(value),true,JSON.stringify(options.errors));
  assert.equal(options({...value,accountScope:'private'}),false);
  assert.equal(options({...value,makes:[{name:'Toyota',models:['Camry'],revision:1}]}),false);
  assert.equal(options({...value,locations:Array.from({length:2216},(_,i)=>'Location '+i)}),true);
  assert.equal(options({...value,locations:Array.from({length:5001},(_,i)=>'Location '+i)}),false);
});
test('public catalog refuses unpublished records and source credentials', () => {
  const item = {id:'1',title:'Test',price:null,currency:null,imageUrl:null,status:'draft'};
  assert.equal(catalog({items:[item],total:1}), false);
  item.status = 'published';
  assert.equal(catalog({items:[item],total:1}), true);
  item.token = 'not-a-real-token';
  assert.equal(catalog({items:[item],total:1}), false);
});
test('decimal prices are strings, not floating point numbers', () => {
  const item = {id:'1',title:'Test',price:12000.5,currency:'USD',imageUrl:null,status:'published'};
  assert.equal(catalog({items:[item],total:1}), false);
  item.price = '12000.50';
  assert.equal(catalog({items:[item],total:1}), true);
});
test('source fixture conforms; unsupported versions and secrets fail', () => {
  assert.equal(event(upsert), true, JSON.stringify(event.errors));
  assert.equal(event({...upsert,schemaVersion:2}), false);
  assert.equal(event({...upsert,token:'not-a-real-token'}), false);
});
test('absence removal requires complete unchanged scope with repeated evidence', () => {
  const removed = structuredClone(upsert);
  removed.eventType = 'source.listing.removed';
  removed.aggregateVersion = 2;
  removed.payload.reason = 'verified_absence';
  removed.payload.evidence = {runId:'run-3',kind:'reconciled_absence',complete:true,
    consecutiveCompleteMisses:2,gracePeriodElapsed:true,scopeUnchanged:true,detailRechecked:true};
  assert.equal(event(removed), true, JSON.stringify(event.errors));
  for (const key of ['complete','scopeUnchanged','detailRechecked','gracePeriodElapsed']) {
    const invalid = structuredClone(removed);
    invalid.payload.evidence[key] = false;
    assert.equal(event(invalid), false, key);
  }
  removed.payload.evidence.consecutiveCompleteMisses = 1;
  assert.equal(event(removed), false);
});
