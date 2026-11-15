import test from 'node:test';
import assert from 'node:assert/strict';
import {blankConditions,conditionError,conditionSummary} from '../src/automation.ts';
test('blank and exception-only conditions cannot activate a blanket rule',()=>{
 assert.notEqual(conditionError(blankConditions(),false),'');
 assert.notEqual(conditionError({...blankConditions(),excludedVins:['1HGCM82633A000001']},false),'');
 assert.equal(conditionError({...blankConditions(),sourceIds:['selected-vehicle']},false),'');
 assert.equal(conditionError(blankConditions(),true),'');
});
test('price bounds require currency while zero is a real bound',()=>{
 const c={...blankConditions(),priceMin:0,priceMax:0};
 assert.notEqual(conditionError(c,false),'');
 assert.equal(conditionError({...c,currency:'USD'},false),'');
 assert.match(conditionSummary({...c,currency:'USD'}),/0–0 USD/);
 assert.notEqual(conditionError({...c,currency:'USD',priceMin:1},false),'');
});
test('invalid mileage and oversized VIN lists are blocked before preview',()=>{
 assert.notEqual(conditionError({...blankConditions(),mileageMin:30,mileageMax:20},true),'');
 assert.notEqual(conditionError({...blankConditions(),mileageMax:1.5},true),'');
 assert.notEqual(conditionError({...blankConditions(),vins:Array(101).fill('1HGCM82633A000001')},false),'');
 assert.notEqual(conditionError({...blankConditions(),priceMin:NaN,currency:'USD'},true),'');
});
