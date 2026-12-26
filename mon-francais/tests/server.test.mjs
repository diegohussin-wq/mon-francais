import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('private sync merges and deduplicates across devices',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'mf-')),port=38471,token='test-only-not-a-real-key-1234567';
 const cp=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,SYNC_TOKEN:token},stdio:['ignore','pipe','pipe']});
 try{
  await new Promise((res,rej)=>{let t=setTimeout(()=>rej(Error('server startup timeout')),5000);cp.stdout.on('data',b=>{if(b.toString().includes('pronto')){clearTimeout(t);res()}});cp.once('exit',()=>{clearTimeout(t);rej(Error('server exited'))})});
  let endpoint='http://127.0.0.1:'+port+'/api/sync';assert.equal((await fetch(endpoint)).status,401);
  let post=async(events)=>{let r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({events})});assert.equal(r.status,200);return(await r.json()).events};
  let a={id:'device-a-event',type:'chapter',key:'a1-unit-1',at:1,value:{score:.8,passed:true}},b={id:'device-b-event',type:'chapter',key:'a2-unit-1',at:2,value:{score:1,passed:true}};
  assert.equal((await post([a])).length,1);assert.equal((await post([a,b])).length,2);assert.equal((await post([])).length,2);
  assert.equal((await fetch('http://127.0.0.1:'+port+'/catalog.json')).status,200);
 }finally{cp.kill();await new Promise(r=>cp.once('exit',r));await rm(dir,{recursive:true,force:true})}
});

test('local server delta and legacy results are compatible; writes remain idempotent',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'mf-delta-')),port=38472,token='test-only-not-a-real-key-1234567';
 const cp=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,SYNC_TOKEN:token},stdio:['ignore','pipe','pipe']});
 try{
  await new Promise((res,rej)=>{let t=setTimeout(()=>rej(Error('server startup timeout')),5000);cp.stdout.on('data',b=>{if(b.toString().includes('pronto')){clearTimeout(t);res()}});cp.once('exit',()=>{clearTimeout(t);rej(Error('server exited'))})});
  const url='http://127.0.0.1:'+port+'/api/sync',headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const events=Array.from({length:1001},(_,i)=>({id:'local-test-event-'+i,type:'review',key:'card:test',at:i,value:4}));
  const post=(batch,cursor=0)=>fetch(url+'?mode=delta',{method:'POST',headers,body:JSON.stringify({events:batch,cursor})});
  for(let i=0;i<events.length;i+=250){
   const batch=events.slice(i,i+250),r=await post(batch);
   assert.equal(r.status,200);
   assert.deepEqual((await r.json()).ack,batch.map(e=>e.id));
  }
  const retry=await post([events[0],events[0]]);
  assert.deepEqual((await retry.json()).ack,[events[0].id]);
  let cursor=0,seen=[];
  for(let i=0;i<10;i++){
   const r=await fetch(url+'?mode=delta&cursor='+cursor,{headers});assert.equal(r.status,200);
   const p=await r.json();assert.ok(p.events.length<=300);seen.push(...p.events);cursor=p.cursor;
   if(!p.hasMore)break;
  }
  assert.deepEqual(seen,events);
  assert.equal(cursor,1001);
  assert.deepEqual((await(await fetch(url,{headers})).json()).events,events);
  assert.equal((await fetch(url+'?mode=delta&cursor=bad',{headers})).status,400);
  assert.equal((await post([events[0]],-1)).status,400);
  assert.equal((await post([{...events[0],value:6}])).status,400);
  assert.equal((await fetch(url+'?mode=delta')).status,401);
  assert.equal((await fetch(url+'?mode=delta',{headers:{Authorization:'Bearer '+token+'wrong'}})).status,401);
 }finally{cp.kill();await new Promise(r=>cp.once('exit',r));await rm(dir,{recursive:true,force:true})}
});
