import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureDatabase} from '../scripts/provision_d1.mjs';
test('D1 provisioning reuses the exact database and never deletes it',async()=>{
 const calls=[];const id=await ensureDatabase(async(method,path)=>{calls.push({method,path});return {result:[{name:'other',uuid:'other'},{name:'mon-francais-progress',uuid:'original'}]}},'mon-francais-progress');
 assert.equal(id,'original');assert.equal(calls.length,1);assert.equal(calls[0].method,'GET');
});
test('D1 provisioning creates only if missing',async()=>{
 const calls=[];const id=await ensureDatabase(async(method,path,body)=>{calls.push({method,path,body});return method==='GET'?{result:[]}:{result:{uuid:'new'}}},'mon-francais-progress');
 assert.equal(id,'new');assert.deepEqual(calls[1],{method:'POST',path:'/d1/database',body:{name:'mon-francais-progress'}});
});
