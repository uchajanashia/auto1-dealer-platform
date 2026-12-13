import test from "node:test";
import assert from "node:assert/strict";
import {moduleUrl} from "./loadTypescript.mjs";
const load=n=>import(moduleUrl(new URL("../src/lib/"+n+".ts",import.meta.url)));
const {directory,activeModels,exactModel,modelFilters}=await load("modelDirectory");
const {localizedHref}=await load("locale");
const {parseFilters}=await load("catalogFilters");
const {savedSearch,decodeSearch,labelOf}=await load("saved");
const {journalStories}=await load("journal/stories");
const {lane,editorialOrder}=await load("journal/editorial");
test("only 50 stable model routes, localised, available, filter-specific paths stay out",()=>{
 assert.equal(directory.length,50);assert.equal(new Set(directory.map(m=>m.path)).size,50);
 const [rav]=activeModels({makes:[{name:"Toyota",models:["RAV4","unknown"]}]});
 assert.equal(rav.path,"/models/toyota/rav4");
 assert.equal(localizedHref(rav.path,"en"),"/en/models/toyota/rav4");
 assert.equal(localizedHref("/popular","ru"),"/ru/popular");
 assert.equal(exactModel(modelFilters(rav),null).path,rav.path);
 for(const extra of [{yearMin:"2020"},{q:"test"},{page:"2"},{sort:"newest"},{model:["RAV4","Camry"]}]){
  const {filters,error}=parseFilters({make:"Toyota",model:"RAV4",...extra});
  assert.equal(exactModel(filters,error),undefined);
 }
});
test("normalised search keeps filters and omits keyword/VIN and pagination",()=>{
 const f={...modelFilters(directory[0]),page:"4",yearMin:"2019",mileageMax:"30000",sort:"oldest"};
 const v=savedSearch(f,"/search");
 assert.equal(v.href,"/search?make=Toyota&model=RAV4&yearMin=2019&mileageMax=30000");
 assert.equal(labelOf(decodeSearch(v.href)),"Toyota RAV4 · 2019–… · ≤ 30000 km");
 assert.equal(savedSearch({...f,q:"text"},"/search"),null);
 for(const input of ["/search?q=test","https://example.org","/search?model=12345678901234567","/search?make=Toyota&make=Kia","/search?make=x%40mail.com","/search?yearMin=bad","/details/1","/search?make=Toyota#x"])assert.equal(decodeSearch(input),null);
});
test("first 20 editorial slots are 30/25/20/15/10, all posts retained",()=>{
 for(const lang of ["ka","en"]){
  const all=journalStories(lang,{}),sorted=editorialOrder(all);
  assert.deepEqual(sorted.slice(0,20).reduce((a,x)=>{a[lane(x)]=(a[lane(x)]||0)+1;return a;},{}),{buy:6,compare:5,ev:4,cost:3,news:2});
  assert.equal(new Set(sorted.map(x=>x.slug)).size,all.length);
 }
});
