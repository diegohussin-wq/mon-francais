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

test('D1 delta: 1105 events, bounded pages, acknowledgments, invalid historical rows, legacy compatibility',async()=>{
 const token='test-only-not-a-real-key-1234567',DB=dbAdapter(),env={DB,SYNC_TOKEN:token};
 const req=(method='GET',cursor=0,events=[],auth=true,mode='delta')=>worker.fetch(new Request('https://example.test/api/sync'+(mode==='delta'?'?mode=delta&cursor='+cursor:''),{method,headers:auth?{Authorization:'Bearer '+token,'Content-Type':'application/json'}:{},body:method==='POST'?JSON.stringify({events,cursor}):undefined}),env);
 const make=i=>({id:'historical-event-'+i,type:'review',key:'card:test',at:i,value:i%6});
 const events=Array.from({length:1105},(_,i)=>make(i));
 try{
  assert.equal((await req('GET',0,[],false)).status,401);
  assert.equal((await req('GET',-1)).status,400);
  assert.equal((await req('POST',-1,[make(1400)])).status,400);
  for(let i=0;i<events.length;i+=250){
   const batch=events.slice(i,i+250),r=await req('POST',0,batch);
   assert.equal(r.status,200);
   const x=await r.json();
   assert.deepEqual(x.ack,batch.map(e=>e.id));
   assert.ok(x.events.length<=300);
  }
  // Old versions could write corrupt payloads; don't lose or repair valid rows.
  await DB.prepare('INSERT INTO events(id,payload) VALUES(?,?)').bind('historical-invalid','{broken').run();
  const invalid={id:'historical-null-attempt',type:'attempt',at:2,key:'question',value:null};
  await DB.prepare('INSERT INTO events(id,payload) VALUES(?,?)').bind(invalid.id,JSON.stringify(invalid)).run();
  const duplicate=await(await req('POST',0,[events[0],events[0]])).json();
  assert.deepEqual(duplicate.ack,[events[0].id]);
  let cursor=0,seen=[];
  for(let i=0;i<10;i++){
   const page=await(await req('GET',cursor)).json();
   assert.ok(page.events.length<=300);
   assert.ok(page.cursor>=cursor);
   assert.deepEqual(page.ack,[]);
   seen.push(...page.events);cursor=page.cursor;
   if(!page.hasMore)break;
  }
  assert.deepEqual(seen,events);
  assert.equal(cursor,1107);
  assert.deepEqual(await(await req('GET',cursor)).json(),{events:[],cursor,hasMore:false,ack:[]});
  const appended=make(2000);
  const legacy=await req('POST',0,[appended],true,'legacy');
  const legacyData=await legacy.json();
  assert.equal(legacy.status,200);
  assert.equal(legacyData.events.length,1106);
  const next=await(await req('GET',cursor)).json();
  assert.deepEqual(next.events,[appended]);
  assert.equal(next.cursor,1108);
  assert.equal((await req('POST',cursor,[invalid])).status,400);
  // Quarantined records remain in the database.
  assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM events').all()).results[0].n,1108);
 }finally{DB.close()}
});
