import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
const json = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const ajv = new Ajv({allErrors:true});
addFormats(ajv);
const listing = ajv.compile(json('../admin-listing.schema.json'));
const user = ajv.compile(json('../auth-user.schema.json'));
const vehicle = {id:'synthetic-id',title:'Synthetic vehicle',make:'Toyota',model:'Camry',
  year:2020,price:'15000.00',currency:'USD',mileageKm:20000,fuelType:'Petrol',
  transmission:'Automatic',location:'Tbilisi',description:'Synthetic fixture',
  imageUrl:null,status:'DRAFT',revision:1};

test('draft and deleted listings are valid admin responses',()=>{
  assert.equal(listing(vehicle),true,JSON.stringify(listing.errors));
  assert.equal(listing({...vehicle,status:'DELETED',revision:2}),true);
});
test('listing rejects credential leakage, bad revision, unsafe image scheme and negative mileage',()=>{
  for (const patch of [{passwordHash:'secret'},{revision:0},{imageUrl:'javascript:alert(1)'},{mileageKm:-1}]) {
    assert.equal(listing({...vehicle,...patch}),false);
  }
});
test('unknown price is distinct from zero and priced vehicles require currency',()=>{
  assert.equal(listing({...vehicle,price:null,currency:null}),true);
  assert.equal(listing({...vehicle,price:'0',currency:'USD'}),true);
  assert.equal(listing({...vehicle,currency:null}),false);
});
test('session identity exposes only username and recognized role',()=>{
  assert.equal(user({username:'test-owner',role:'OWNER'}),true);
  assert.equal(user({username:'test-owner',role:'OWNER',password:'secret'}),false);
  assert.equal(user({username:'test-owner',role:'SUPERUSER'}),false);
});
