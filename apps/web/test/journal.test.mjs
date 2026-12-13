import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {moduleUrl} from "./loadTypescript.mjs";
import sharp from "sharp";

const get=name=>import(moduleUrl(new URL("../src/lib/"+name+".ts",import.meta.url)));
const {journalStories,summary,relatedStories}=await get("journal/stories");
const {sitemapEntries}=await get("seo");
const {languageAlternates,pageLocales}=await get("locale");
const {parseBulletin}=await get("journal/updates");
const {bidLimit}=await get("journal/budget");
const ka=journalStories("ka",{}),en=journalStories("en",{}),ru=journalStories("ru",{});

test("32 bilingual stories and three original guides have one URL per available edition",()=>{
  assert.equal(ka.length,35);
  assert.equal(ru.length,3);
  assert.deepEqual(ka.map(a=>a.slug),en.map(a=>a.slug));
  assert.equal(new Set(ka.map(a=>a.slug)).size,35);
  for(const story of ka) {
    const path="/blog/"+story.slug;
    assert.match(story.slug,/^[a-z0-9-]+$/);
    const alt=languageAlternates(path,"en");
    assert.equal(alt.canonical,"/en"+path);
    assert.equal(alt.languages["x-default"],path);
    assert.equal(Boolean(alt.languages.ru),ru.some(r=>r.slug===story.slug));
    assert.equal(sitemapEntries(path).match(/<loc>/g).length,pageLocales(path).length);
    assert.ok(relatedStories(story,ka).every(a=>a.slug!==story.slug));
    if(!story.modified)continue;
    assert.match(summary(story,"ka").dateLabel,/[ა-ჰ]/);
    const other=en.find(a=>a.slug===story.slug);
    assert.doesNotMatch(JSON.stringify(other),/[ა-ჰ]/);
    for(const article of [story,other]){
      assert.ok(article.category && article.alt && article.description.length>=80);
      assert.ok(article.sections.length>=2 && article.sections.every(s=>s.title&&s.paragraphs[0]));
      if(article.topic==="news")assert.match(article.source[1],/^https:\/\/(pressroom\.toyota\.com|newsroom\.porsche\.com)\//);
    }
  }
});
test("every cover has an attribution and the advertised dimensions",async()=>{
  const hashes=new Set();
  for(const story of ka){
    assert.match(story.photoUrl,/^https:\/\/unsplash\.com\/photos\//);
    assert.ok(story.credit);
    const data=readFileSync(new URL("../public"+story.image,import.meta.url));
    hashes.add(data.toString("base64",0,80));
    const {width,height,format}=await sharp(data).metadata();
    assert.deepEqual([width,height,format],[1600,900,"webp"]);
  }
  assert.equal(hashes.size,30); // Five comparisons reuse credited illustrations.
  assert.equal(ka.filter(a=>a.topic==="comparison").length,5);
});
test("disabled CMS guides stay hidden and custom titles survive",()=>{
  const [a,b]=ru;
  const all=journalStories("ka",{["blog."+a.slug+".enabled"]:"false",["blog."+b.slug+".title"]:"Custom"});
  assert.ok(!all.some(x=>x.slug===a.slug));
  assert.equal(all.find(x=>x.slug===b.slug).title,"Custom");
});
test("bid calculator handles decimal commas, over-budget scenarios and missing values",()=>{
  assert.equal(bidLimit(["12000","2700","500"]),8800);
  assert.equal(bidLimit(["12,10","0.20","1.90"]),10);
  assert.equal(bidLimit(["1","2","3"]),-4);
  for(const s of ["","1e6","-1","1.001","1/2"])assert.equal(bidLimit([s,"0","0"]),null);
});
test("automatic news requires trusted source, dates, two editions and a known photo",()=>{
  const lang=a=>({title:a.title,intro:a.intro,sections:a.sections.map(s=>({title:s.title,paragraphs:[s.paragraphs.join(" ")]}))});
  const fromGuide=langSet=>lang(langSet.find(a=>a.slug==="clean-title"));
  const doc={slug:"news-toyota-example",url:"https://pressroom.toyota.com/example/",verified:true,photo:"us-car-import-cost",published:"2026-12-14",released:"2026-12-13",ka:fromGuide(ka),en:fromGuide(en)};
  const parse=d=>parseBulletin(d,Date.parse("2026-12-15"));
  const article=parse(doc);
  assert.equal(article.slug,doc.slug);
  assert.equal(journalStories("en",{},[article])[0].title,doc.en.title);
  const external={...doc,slug:"news-truecar-used-hybrid-vehicle-buying-guide-dd2a8e2ba7f1",url:"https://www.truecar.com/blog/used-hybrid-vehicle-buying-guide/",checked:doc.released,topic:"choice",photo:"ev-charging-georgia"};
  assert.equal(parse(external).source[0],"TrueCar");
  for(const change of [{checked:null},{slug:external.slug+"0"},{url:external.url+"?ref=fake"},{topic:"fake"},{en:{...external.en,title:"A new car for USD 123"}}]){
    assert.equal(parse({...external,...change}),null);
  }
  for(const bad of [{url:"https://pressroom.toyota.com.invalid/example/"},{url:"https://pressroom.toyota.com/example/?a=x"},{url:"https://pressroom.toyota.com/../example/"},{verified:false},{ka:null},{en:doc.ka},{slug:"../other"},{published:"2027-01-01"},{released:"2026-12-01"},{photo:"../../"},{ka:{...doc.ka,intro:"<img>"+doc.ka.intro}}]){
    assert.equal(parse({...doc,...bad}),null);
  }
});
test("read-only journal accepts verified disk records and ignores partial, misnamed and duplicate files",async t=>{
  const {mkdtemp,writeFile,rm}=await import("node:fs/promises");
  const {join}=await import("node:path");
  const {tmpdir}=await import("node:os");
  const {readBulletins}=await get("journal/updates");
  const original=process.env.AUTO1_JOURNAL_DIR;
  const dir=await mkdtemp(join(tmpdir(),"auto1-journal-test-"));
  t.after(async()=>{
    if(original===undefined)delete process.env.AUTO1_JOURNAL_DIR;
    else process.env.AUTO1_JOURNAL_DIR=original;
    await rm(dir,{recursive:true,force:true});
  });
  const lang=a=>({title:a.title,intro:a.intro,sections:a.sections.map(s=>({title:s.title,paragraphs:[s.paragraphs.join(" ")]}))});
  const data={slug:"news-porsche-sample",url:"https://newsroom.porsche.com/en/2026/products/sample.html",verified:true,photo:"electric-porsche-718",published:new Date().toISOString(),released:new Date(Date.now()-86400000).toISOString(),ka:lang(ka[5]),en:lang(en[5])};
  await Promise.all([writeFile(join(dir,data.slug+".json"),JSON.stringify(data)),
    writeFile(join(dir,"news-toyota-duplicate.json"),JSON.stringify(data)),
    writeFile(join(dir,"news-porsche-other.json"),"{")]);
  process.env.AUTO1_JOURNAL_DIR=dir;
  const result=await readBulletins();
  assert.deepEqual(result.map(a=>a.slug),[data.slug]);
  assert.equal(journalStories("ka",{},result)[0].title,data.ka.title);
  assert.equal(journalStories("ru",{},result).length,3);
});
