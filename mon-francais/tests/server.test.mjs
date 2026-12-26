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
