import assert from 'node:assert/strict';
import test from 'node:test';
import {moduleUrl} from './loadTypescript.mjs';
const load=name=>import(moduleUrl(new URL('../src/lib/'+name+'.ts',import.meta.url)));
const {availableMakes,makeCopy,makePath,singleMake}=await load('catalogSeo');
const {parseFilters}=await load('catalogFilters');
const {pageMetadata}=await load('pageCopy');
const {organizationStructuredData,jsonLd,sitemapEntries}=await load('seo');

test('only a curated make without additional filters is eligible',()=>{
  const match=params=>{const {filters,error}=parseFilters(params);return singleMake(filters,error)};
  assert.equal(match({make:'Toyota',utm_source:'example'}),'Toyota');
  for(const extra of [{model:'RAV4'},{page:'2'},{q:'1234'},{sort:'priceAsc'},{make:['Toyota','Toyota']},{make:'unknown'},{yearMin:'bad'}]){
    assert.equal(match({make:'Toyota',...extra}),null);
  }
  assert.deepEqual(availableMakes(null),[]);
  assert.deepEqual(availableMakes({makes:[{name:'Toyota'},{name:'Other'}]}),['Toyota']);
});
test('make URLs agree with directory links and expose all language alternatives',()=>{
  const path=makePath('Land Rover');
  assert.equal(path,'/search?make=Land%20Rover');
  const xml=sitemapEntries(path);
  assert.equal((xml.match(/<loc>/g)||[]).length,3);
  assert.equal((xml.match(/hreflang=/g)||[]).length,12);
  assert.ok(xml.includes('/ru'+path));
});
test('localized page descriptions and make titles exist in each language',()=>{
  for(const locale of ['ka','en','ru']){
    const titles=new Set();
    for(const page of ['search','contact','blog','brands','services']){
      const {title,description}=pageMetadata(page,locale);
      assert.ok(description.length>75);
      assert.equal(/[ა-ჰ]/.test(description),locale==='ka');
      titles.add(title);
    }
    assert.equal(titles.size,5);
    assert.match(makeCopy('Toyota',locale).title,/Toyota/);
  }
});
test('dealer graph is safe for inline JSON and points to the shared business',()=>{
  const value=organizationStructuredData({name:'AUTO1',phone:'123',address:'Office',email:'a@example.org'},'</script>');
  assert.ok(!jsonLd(value).includes('<'));
  const [dealer,site]=JSON.parse(jsonLd(value))['@graph'];
  assert.equal(site.publisher['@id'],dealer['@id']);
  assert.deepEqual(site.inLanguage,['ka','en','ru']);
});
