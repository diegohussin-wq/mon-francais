import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker.mjs';
function dbAdapter(){
 const sqlite=new DatabaseSync(':memory:');
 return {prepare(sql){let stmt=sqlite.prepare(sql),args=[];return {bind(...p){args=p;return this},async run(){return stmt.run(...args)},async all(){return {results:stmt.all(...args)}}}},close(){sqlite.close()}};
}
test('D1 worker: protected endpoint, durable merge, duplicate IDs, invalid input',async()=>{
 const token='test-only-not-a-real-key-1234567',DB=dbAdapter(),env={DB,SYNC_TOKEN:token,ASSETS:{fetch:()=>new Response('assets')}};
 const request=(method='GET',body,auth=true,path='/api/sync')=>worker.fetch(new Request('https://mon-francais.example'+path,{method,headers:auth?{Authorization:'Bearer '+token,'Content-Type':'application/json'}:{},body:body===undefined?undefined:JSON.stringify(body)}),env);
 try{
  assert.equal((await request('GET',undefined,false)).status,401);
  assert.equal((await request('GET',undefined,false,'/api/health')).status,200);
  assert.equal((await request('GET',undefined,false,'/')).status,200);
  let a={id:'device-a-event',type:'chapter',key:'a1-unit-1',at:1,value:{score:.8,passed:true}},b={id:'device-b-event',type:'review',key:'card-2',at:2,value:5};
  const p=async events=>{let res=await request('POST',{events});assert.equal(res.status,200);return(await res.json()).events};
  assert.deepEqual(await p([a]),[a]);
  assert.deepEqual((await p([a,b])).sort((a,b)=>a.at-b.at),[a,b]);
  assert.equal((await (await request()).json()).events.length,2);
  assert.equal((await request('POST',{events:[{id:'bad'}]})).status,400);
  assert.equal((await request('PUT')).status,405);
  assert.equal((await request('GET',undefined,true,'/api/other')).status,404);
 }finally{DB.close()}
});
