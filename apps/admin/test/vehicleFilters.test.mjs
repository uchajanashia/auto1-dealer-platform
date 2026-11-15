import test from 'node:test';
import assert from 'node:assert/strict';
import {blankGroup,draftGroups,filterGroups,groupError,groupSummary} from '../src/vehicleFilters.ts';

test('legacy rule editing preserves its original make, model and inclusive year bounds',()=>{
  const groups=draftGroups({make:'Toyota',model:'Camry',yearMin:2021,yearMax:2024});
  assert.equal(groupError(groups,true),'');
  assert.deepEqual(filterGroups(groups),[{makes:['Toyota'],models:['Camry'],yearMin:2021,yearMax:2024}]);
});

test('grouped rule roundtrip keeps separate model and year combinations',()=>{
  const original=[{makes:['BMW'],models:['X5','X3'],yearMin:2020,yearMax:2023},{makes:['Mercedes-Benz'],models:['E-Class'],yearMin:2018,yearMax:2021}];
  const groups=draftGroups({make:'ignored legacy',filterGroups:original});
  assert.deepEqual(filterGroups(groups),original);
  groups[0].models.push('X1');
  assert.deepEqual(original[0].models,['X5','X3']);
  assert.equal(groupSummary(groups[1]),'Mercedes-Benz · E-Class · 2018–2021');
});

test('one blank inventory group means all vehicles, but rules and added blank groups are invalid',()=>{
  assert.equal(groupError([blankGroup()]),'');
  assert.deepEqual(filterGroups([blankGroup()]),[]);
  assert.notEqual(groupError([blankGroup()],true),'');
  assert.notEqual(groupError([{...blankGroup(),makes:['BMW']},blankGroup()]),'');
  assert.notEqual(groupError([],true),'');
});

test('rejects reversed, fractional, malformed and out-of-range years before search or preview',()=>{
  for(const [yearMin,yearMax] of [['2025','2020'],['2020.5',''],['1e3',''],['1899',''],['','2101']])
    assert.notEqual(groupError([{...blankGroup(),yearMin,yearMax}]),'');
  assert.equal(groupError([{...blankGroup(),yearMin:'2021',yearMax:'2021'}]),'');
});

test('selection and group limits are enforced and duplicate names are serialized once',()=>{
  assert.notEqual(groupError(Array.from({length:11},()=>({...blankGroup(),makes:['BMW']}))),'');
  assert.notEqual(groupError([{...blankGroup(),models:Array.from({length:51},(_,i)=>`Model ${i}`)}]),'');
  assert.notEqual(groupError([{...blankGroup(),makes:['x'.repeat(81)]}]),'');
  assert.deepEqual(filterGroups([{...blankGroup(),makes:[' BMW ','bmw'],models:['X5','X5']}]),[{makes:['bmw'],models:['X5'],yearMin:null,yearMax:null}]);
});
