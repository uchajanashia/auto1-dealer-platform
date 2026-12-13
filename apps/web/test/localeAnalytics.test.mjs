import test from 'node:test';
import assert from 'node:assert/strict';
import {moduleUrl} from './loadTypescript.mjs';
const {localizedHref,localeRoute,languageAlternates}=await import(moduleUrl(new URL('../src/lib/locale.ts',import.meta.url)));
const {translate,appliedFilterText}=await import(moduleUrl(new URL('../src/lib/translations.ts',import.meta.url)));
test('filter labels and their accessible names follow the selected language',()=>{
 assert.deepEqual(appliedFilterText('მარკა','BMW','en'),{text:'Make: BMW',removeLabel:'Make: BMW — Remove filter'});
 assert.equal(appliedFilterText('ბიუჯეტი','25000-მდე USD','ru').text,'Бюджет: до 25000 USD');
 assert.equal(appliedFilterText('ბიუჯეტი','5000-დან GEL','en').text,'Budget: from 5000 GEL');
 assert.equal(appliedFilterText('სვლის მარაგი','300 კმ+','en').text,'Driving range: 300 km+');
 assert.equal(appliedFilterText('მარკა','BMW','ka').text,'მარკა: BMW');
});
const {classifyAttribution,identifier,analyticsPath,validAttribution,analyticsContext,setAnalyticsConsent,searchFilterNames,resultCountAttribute}=await import(moduleUrl(new URL('../src/lib/browserAnalytics.ts',import.meta.url)));
test('locale navigation preserves filters and never changes APIs, media or outside origins',()=>{
 assert.equal(localizedHref('/search?make=BMW&page=2','en'),'/en/search?make=BMW&page=2');
 assert.equal(localizedHref('/ru/details/id?returnTo=%2Fsearch','ka'),'/details/id?returnTo=%2Fsearch');
 for(const url of ['/api/v1/enquiries','/assets/logo.png','https://other.test/search','//other.test/search','tel:+995500110111','#main'])assert.equal(localizedHref(url,'ru'),url);
 assert.deepEqual(localeRoute('/english'),{locale:'ka',path:'/english'});
 assert.equal(languageAlternates('/details/abc','ru').languages.en,'/en/details/abc');
});
test('tampered browser attribution resets safely and consent revocation removes both visitor identifiers',()=>{
 const keys=['window','localStorage','navigator','location','document','innerWidth'],original=Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 try{
  for(const [key,value] of Object.entries({window:{dispatchEvent(){}},localStorage:storage,navigator:{webdriver:false,doNotTrack:'0'},location:new URL('https://auto1.test/search'),document:{referrer:''},innerWidth:390}))Object.defineProperty(globalThis,key,{value,configurable:true});
  assert.equal(validAttribution({channel:'paid',source:'google',medium:'cpc',email:'private@example.com'}),false);
  values.set('auto1-analytics-consent-v2','granted');values.set('auto1-interest-v2',JSON.stringify({visitor:crypto.randomUUID(),first:{channel:'direct',source:'direct',medium:'none'},session:{id:crypto.randomUUID(),at:Date.now(),landingPath:'/search?email=private@example.com',attribution:{channel:'paid',source:'private@example.com',medium:'cpc'}}}));
  const context=analyticsContext();assert(context);assert.equal(context.attributes.source,'direct');assert.equal(context.attributes.landingPath,'/search');assert(!JSON.stringify(context).includes('@'));
  values.set('auto1-daily-visitor','legacy-identifier');setAnalyticsConsent('denied');assert.equal(values.has('auto1-interest-v2'),false);assert.equal(values.has('auto1-daily-visitor'),false);assert.equal(analyticsContext(),undefined);
 }finally{for(const key of keys){if(original[key])Object.defineProperty(globalThis,key,original[key]);else delete globalThis[key];}}
});
test('translations preserve arbitrary owner content and critical price semantics',()=>{
 assert.equal(translate('იპოვე შენი ავტომობილი','en'),'Find your car');
 assert.equal(translate('მიმდინარე ფსონი — არა საბოლოო ფასი','en'),'Current bid — not the final price');
 assert.equal(translate('ავტომობილის ღირებულება','ru'),'Стоимость автомобиля');
 assert.equal(translate('მფლობელის უნიკალური ტექსტი','en'),'მფლობელის უნიკალური ტექსტი');
 assert.equal(translate('ავტომობილები','ka'),'ავტომობილები');
});
test('analytics strips private URLs and rejects identifiers containing PII or markup',()=>{
 for(const value of ['person@example.com','hello world','<script>','x'.repeat(81),'https://example.com'])assert.equal(identifier(value),undefined);
 for(const path of ['/search?q=person@example.com','/admin','/en/crm','/api/v1/auth/csrf','/preview/token'])assert.equal(analyticsPath(path),'/');
 assert.equal(analyticsPath('/ru/details/123-abc'),'/ru/details/123-abc');
 const value=classifyAttribution(new URL('https://auto1.test/search?utm_source=google&utm_medium=cpc&utm_campaign=winter&email=private@example.com'),'https://private.example/account?secret=example');
 assert.deepEqual(value,{channel:'paid',source:'google',medium:'cpc',campaign:'winter'});
 assert.deepEqual(classifyAttribution(new URL('https://auto1.test/search'),'https://www.google.com/search?q=private'),{channel:'organic',source:'google',medium:'organic'});
 assert.deepEqual(classifyAttribution(new URL('https://auto1.test/search'),'https://auto1.test/'),{channel:'direct',source:'direct',medium:'none'});
});
test('search usage reports deduplicated categories without queries, values, VINs or ignored legacy filters',()=>{
 const query=new URLSearchParams({make:'Toyota',model:'Camry',yearMin:'2020',yearMax:'2024',priceMin:'0',priceMax:'20000',currency:'USD',mileageMax:'100000',driveType:'AWD',fuelType:'Petrol',hasVideo:'true',q:'private@example.com VIN-123',source:'legacy',page:'2',sort:'priceAsc'});
 assert.deepEqual(searchFilterNames(query),['make','model','year','price','currency','mileage','fuel','drivetrain','video']);
 assert.equal(JSON.stringify(searchFilterNames(query)).includes('Toyota'),false);assert.deepEqual(searchFilterNames(new URLSearchParams()),[]);
});


test('successful result totals include zero while failure and malformed totals remain unknown',()=>{
 assert.deepEqual(resultCountAttribute(0),{resultCount:0});assert.deepEqual(resultCountAttribute(132),{resultCount:132});
 for(const value of [undefined,null,-1,1.5,'132',Infinity,10_000_001])assert.deepEqual(resultCountAttribute(value),{});
});

test('first known attribution survives later campaigns and remains separate from the current session',()=>{
 const keys=['window','localStorage','navigator','location','document','innerWidth'],original=Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const setLocation=value=>Object.defineProperty(globalThis,'location',{value:new URL(value),configurable:true});
 try{
  for(const [key,value] of Object.entries({window:{dispatchEvent(){}},localStorage:storage,navigator:{webdriver:false,doNotTrack:'0'},document:{referrer:''},innerWidth:390}))Object.defineProperty(globalThis,key,{value,configurable:true});
  values.set('auto1-analytics-consent-v2','granted');setLocation('https://auto1.test/en/search?utm_source=google&utm_medium=cpc&utm_campaign=first');
  const first=analyticsContext();assert.equal(first.attributes.firstSource,'google');assert.equal(first.attributes.firstCampaign,'first');assert.equal(first.attributes.firstLandingPath,'/en/search');
  let state=JSON.parse(values.get('auto1-interest-v2'));state.session.at-=31*60*1000;values.set('auto1-interest-v2',JSON.stringify(state));setLocation('https://auto1.test/ru/contact?utm_source=newsletter&utm_medium=email&utm_campaign=second');
  const second=analyticsContext();assert.equal(second.attributes.source,'newsletter');assert.equal(second.attributes.campaign,'second');assert.equal(second.attributes.landingPath,'/ru/contact');assert.equal(second.attributes.firstSource,'google');assert.equal(second.attributes.firstCampaign,'first');assert.equal(second.attributes.firstLandingPath,'/en/search');
  state=JSON.parse(values.get('auto1-interest-v2'));delete state.firstLandingPath;values.set('auto1-interest-v2',JSON.stringify(state));assert.equal(analyticsContext().attributes.firstLandingPath,undefined);
  state.firstLandingPath='/contact?email=private@example.com';values.set('auto1-interest-v2',JSON.stringify(state));const reset=analyticsContext();assert.equal(reset.attributes.firstSource,'newsletter');assert(!JSON.stringify(reset).includes('@'));
  setAnalyticsConsent('denied');assert.equal(analyticsContext(),undefined);
 }finally{for(const key of keys){if(original[key])Object.defineProperty(globalThis,key,original[key]);else delete globalThis[key];}}
});

test('interest details retain structured price ranges without arbitrary text',async()=>{
 const {searchDetail}=await import(moduleUrl(new URL('../src/lib/browserAnalytics.ts',import.meta.url)));
 assert.deepEqual(searchDetail({make:'Land Rover',model:'Evoque',priceMax:'15000.50',currency:'USD',q:'private@example.com',page:'3',phone:'555111222',location:'a@b.com'}),
 {make:'Land Rover',model:'Evoque',priceMax:'15000.50',currency:'USD',keyword:'used'});
});
