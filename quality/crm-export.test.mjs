import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareCrmExport,normalizeCrmPhone,protectSpreadsheetCell} from '../apps/admin/src/crmExport.ts';
const fixture=(overrides={})=>({id:'00000000-0000-4000-8000-000000000001',name:'სახელი, "გვარი"',phone:'+995 555 000 111',subject:'ტესტი',message:'პირველი ხაზი\nმეორე ხაზი',listingTitle:'Toyota fixture',...overrides});
test('CRM export is BOM UTF8 CSV with only accepted columns and correct escaped content',()=>{
 const result=prepareCrmExport([fixture()]);assert(result.csv.startsWith('\uFEFFname,phone,source,interest\r\n'));assert(result.csv.includes('"სახელი, ""გვარი"""'));assert(result.csv.includes('"995555000111"'));assert.equal(result.rows[0].source,'auto1.ge');assert.equal(result.issues.length,0);assert(result.rows[0].interest.includes(fixture().id));assert(result.rows[0].interest.includes('მეორე ხაზი'));
});
test('formulas are neutralized while valid CRM phone digits are retained',()=>{
 for(const name of ['=1+1','+SUM(1,1)','-1+1','@SUM(1,1)','  =HYPERLINK("x")','\tformula']){const result=prepareCrmExport([fixture({name})]);assert(result.rows[0].name.startsWith("'"));}
 assert.equal(protectSpreadsheetCell('normal name'),'normal name');assert.equal(normalizeCrmPhone('555000111'),'995555000111');assert.equal(normalizeCrmPhone('00995555000111'),'995555000111');assert.equal(normalizeCrmPhone('+995555000111'),'995555000111');assert.equal(normalizeCrmPhone('=HYPERLINK(x)'),null);
});
test('oversized interests are marked explicitly and private email/internal notes are not exported',()=>{
 const result=prepareCrmExport([fixture({message:'ხ'.repeat(2000),email:'private@example.test',note:'PRIVATE_INTERNAL_NOTE'})]);assert.equal(result.shortened,1);assert.equal(result.rows[0].interest.length,500);assert(result.rows[0].interest.endsWith('…'));assert(!result.csv.includes('private@example.test'));assert(!result.csv.includes('PRIVATE_INTERNAL_NOTE'));
});
test('current-page limit, invalid numbers and duplicate normalized phone are reviewable issues',()=>{
 assert.equal(prepareCrmExport([fixture({name:'='+'x'.repeat(119)})]).issues.length,1);
 assert.throws(()=>prepareCrmExport(Array.from({length:21},()=>fixture())));const result=prepareCrmExport([fixture(),fixture({id:'two',phone:'555000111'}),fixture({id:'three',phone:'0000000'})]);assert.equal(result.rows.length,1);assert.equal(result.issues.length,2);assert.equal(prepareCrmExport([]).rows.length,0);
});
