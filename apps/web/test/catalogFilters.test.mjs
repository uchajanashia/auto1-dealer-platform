import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/catalogFilters.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseFilters,filterError,catalogHref,catalogApiQuery,pageNumbers,safeCatalogReturn}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
test('URL filters roundtrip, pagination retains selections and API uses zero-based pages',()=>{
  const parsed=parseFilters({make:' Toyota ',model:'Camry',yearMin:'2021',priceMin:'0',currency:'USD',page:'3',sort:'priceAsc'});assert.equal(parsed.error,null);
  const next=catalogHref(parsed.filters,4);const params=Object.fromEntries(new URL(next,'http://fixture').searchParams);assert.deepEqual(parseFilters(params).filters,{...parsed.filters,page:'4'});
  const api=new URLSearchParams(catalogApiQuery(parsed.filters));assert.equal(api.get('page'),'2');assert.equal(api.get('size'),'24');assert.equal(api.get('priceMin'),'0');
  assert(!catalogHref(parseFilters({}).filters).includes('?'));
});
test('malformed and ambiguous URLs do not silently become unfiltered searches',()=>{
  for(const input of [{page:'0'},{page:'1.5'},{page:'100002'},{make:['Toyota','BMW']},{yearMin:'2024',yearMax:'2020'},{priceMin:'10',priceMax:'2',currency:'USD'},{priceMin:'-1',currency:'USD'},{priceMin:'1e2',currency:'USD'},{mileageMax:'-1'},{mileageMax:'1.5'},{sort:'__proto__'},{q:'x'.repeat(121)}])assert(parseFilters(input).error,JSON.stringify(input));
});
test('price bounds require currency while zero and unknown remain distinct',()=>{
  for(const input of [{priceMin:'0'},{priceMax:'0'}])assert(parseFilters(input).error);
  assert.equal(parseFilters({priceMin:'0',priceMax:'0',currency:'USD',mileageMax:'0'}).error,null);
  assert.equal(parseFilters({}).filters.priceMin,'');assert.equal(parseFilters({page:'100001'}).error,null);
  assert.equal(filterError({...parseFilters({priceMin:'10',currency:'USD',page:'2'}).filters,page:'1'}),null);
});
test('VIN queries survive electric and regular detail return links',()=>{
  for(const path of ['/electric','/search']){
    const q='jthaa1d2x-m51 09396';
    const {filters,error}=parseFilters({q},path);
    assert.equal(error,null);
    assert.equal(new URLSearchParams(catalogApiQuery(filters,path==='/electric')).get('q'),q);
    assert.equal(safeCatalogReturn(catalogHref(filters,1,path)),path+'?q=jthaa1d2x-m51+09396');
  }
});
test('all sort directions roundtrip and only price sorting adds a temporary USD default',()=>{
  for(const path of ['/search','/electric'])for(const sort of ['yearDesc','yearAsc','newest','oldest','priceAsc','priceDesc','mileageAsc','mileageDesc']){
    const {filters,error}=parseFilters({make:'Toyota',sort},path);
    assert.equal(error,null);
    const href=catalogHref(filters,2,path);
    assert.equal(safeCatalogReturn(href),href);
    assert.equal(parseFilters(Object.fromEntries(new URL(href,'http://fixture').searchParams),path).filters.sort,sort);
    const api=new URLSearchParams(catalogApiQuery(filters,path==='/electric'));
    assert.equal(api.get('sort'),sort);
    assert.equal(api.get('currency'),sort.startsWith('price')?'USD':null);
    assert.equal(new URLSearchParams(catalogApiQuery({...filters,currency:'EUR'})).get('currency'),'EUR');
  }
});
test('pagination stays compact for large result sets',()=>{
  assert.deepEqual(pageNumbers(1,1),[1]);assert.deepEqual(pageNumbers(1,6),[1,2,3,'gap',6]);
  assert.deepEqual(pageNumbers(50000,100000),[1,'gap',49998,49999,50000,50001,50002,'gap',100000]);
});
test('video and drivetrain filters roundtrip and detail returns stay on the search route',()=>{
  const parsed=parseFilters({driveType:'AWD',hasVideo:'true',make:'BMW',page:'3'});assert.equal(parsed.error,null);
  assert.equal(new URLSearchParams(catalogApiQuery(parsed.filters)).get('driveType'),'AWD');assert.equal(safeCatalogReturn(catalogHref(parsed.filters)),catalogHref(parsed.filters));
  for(const value of ['https://evil.invalid/search','//evil.invalid/search','javascript:alert(1)','/contact','/search?page=0',null,['/search']])assert.equal(safeCatalogReturn(value),'/search');
  assert.equal(safeCatalogReturn('/search?make=BMW&secret=do-not-retain'),'/search?make=BMW');
  assert(parseFilters({hasVideo:'yes'}).error);
});

test('year order is sent to Core by default and explicit recent order survives navigation',()=>{
  for(const path of ['/search','/electric']){
    const {filters}=parseFilters({},path);
    assert.equal(filters.sort,'yearDesc');
    assert.equal(new URLSearchParams(catalogApiQuery(filters,path==='/electric')).get('sort'),'yearDesc');
    assert.equal(catalogHref(filters,1,path),path);
    const recent=catalogHref({...filters,sort:'newest'},2,path);
    assert.equal(recent,path+'?sort=newest&page=2');
    assert.equal(safeCatalogReturn(recent),recent);
  }
});
