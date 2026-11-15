import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/vehicleLabels.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {safeVideo,priceLabel,mileageLabel,vehicleLabel}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
test('only direct credential-free HTTP video media is playable',()=>{
  for(const value of ['https://cdn.example/car.mp4','http://127.0.0.1:8088/test.WEBM?v=1'])assert.equal(safeVideo(value),value);
  for(const value of ['javascript:alert(1)','https://user:secret@example/car.mp4','https://example/watch','https://example/car.jpg','file:///car.mp4',null])assert.equal(safeVideo(value),null);
});
test('known vehicle terms are translated and unknown facts never become zero',()=>{
  assert.equal(vehicleLabel('AWD'),'ოთხივე (AWD)');assert.equal(vehicleLabel('Hybrid'),'ჰიბრიდი');assert.equal(vehicleLabel('Unmapped fuel'),'Unmapped fuel');
  assert.equal(priceLabel('0.00','USD'),'0 USD');assert.equal(priceLabel(null,null),'ფასი დაზუსტდება');assert.equal(priceLabel('15000.50','USD'),'15,000.50 USD');
  assert.equal(mileageLabel(0),'0 კმ');assert.equal(mileageLabel(null),'გარბენი უცნობია');
});
