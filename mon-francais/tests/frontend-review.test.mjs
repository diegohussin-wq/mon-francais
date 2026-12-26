import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {ProgressStore} from '../public/storage.js';
import {restoreQuizState,resultFor,sampleBySkill} from '../public/lessons.js';

class MemoryStorage{
 constructor(){this.data=new Map();this.failWrites=false}
 get length(){return this.data.size}
 key(i){return [...this.data.keys()][i]??null}
 getItem(k){return this.data.get(String(k))??null}
 setItem(k,v){if(this.failWrites&&k==='mf-progress-v2-fallback')throw Error('simulated quota');this.data.set(String(k),String(v))}
 removeItem(k){this.data.delete(String(k))}
}
const event=(id,value=4)=>({id:'review-event-'+id,key:'card:bonjour',type:'review',at:Date.now(),value});
test('local journal recovers answers after quota failure or immediate reload; failed commit does not advance cursor',async()=>{
 const original=globalThis.localStorage,storage=new MemoryStorage();globalThis.localStorage=storage;
 try{
  const s=new ProgressStore();await s.init();assert.equal(s.degraded,true);
  const e=event('pending');s.stage([e]);assert.equal(s.hasUncommitted(),true);
  storage.failWrites=true;await assert.rejects(s.commit({ack:[e.id],cursor:7}),/quota/);
  assert.equal(s.cursor,0);assert.deepEqual(s.all(),[e]);assert.equal(s.hasUncommitted(),true);
  assert.ok(storage.getItem('mf-event-journal:'+e.id));
  // A different app instance starts after an interrupted local write.
  storage.failWrites=false;const recovered=new ProgressStore();await recovered.init();
  assert.deepEqual(recovered.all(),[e]);assert.deepEqual(recovered.pending(),[e]);assert.equal(recovered.hasUncommitted(),false);
  assert.equal(storage.getItem('mf-event-journal:'+e.id),null);
  await recovered.commit({ack:[e.id],cursor:7});assert.equal(recovered.cursor,7);assert.deepEqual(recovered.pending(),[]);
 }finally{globalThis.localStorage=original}
});
test('fallback cross-tab writes preserve cursor and prior remote records; malformed metadata cannot crash migration',async()=>{
 const original=globalThis.localStorage,storage=new MemoryStorage();globalThis.localStorage=storage;
 try{
  storage.setItem('mf-progress-v2-fallback',JSON.stringify({records:{invalid:true},cursor:'broken'}));
  storage.setItem('mf-events-v1',JSON.stringify([event('legacy'),null]));
  const a=new ProgressStore(),b=new ProgressStore();await a.init();await b.init();
  const remote=event('remote'),local=event('local');
  await a.commit({remoteEvents:[remote],ack:[event('legacy').id],cursor:16});
  // b retains a stale cursor until refresh, but a commit cannot regress it.
  assert.equal(b.cursor,0);b.stage([local]);await b.commit({cursor:0});
  assert.equal(b.cursor,16);assert.equal(b.all().length,3);assert.deepEqual(b.pending().map(x=>x.id),[local.id]);
  await a.refresh();assert.equal(a.cursor,16);assert.equal(a.all().length,3);
 }finally{globalThis.localStorage=original}
});
test('quiz restore tolerates a previous session and rejects corrupted content; skipped audio cannot mark passing',()=>{
 const qs=[{id:'q1',question:'Traduza',correct:'bonjour',options:[],answers:['bonjour'],skill:'writing'}];
 const state={qs,i:0,heading:'Teste',kind:'lesson',key:'a1-unit-1-l1',answers:[],chosen:'bonjour',order:[-1,88],correct:true};
 const restored=restoreQuizState(state);assert.equal(restored.chosen,'bonjour');assert.equal(restored.correct,true);assert.deepEqual(restored.order,[]);assert.ok(restored.session);
 assert.equal(restoreQuizState({...state,qs:[null]}),null);
 assert.equal(restoreQuizState({...state,answers:[null]}),null);
 assert.equal(resultFor([{skill:'writing',correct:true}],0).passed,true);
 assert.equal(resultFor([{skill:'writing',correct:true}],1).passed,false);
});
test('balanced reviews cover all six lessons and diagnostic covers all eight units, with prioritized errors',()=>{
 const skills=['grammar','reading','vocabulary','writing','listening'];
 const pool=Array.from({length:8},(_,u)=>Array.from({length:6},(_,l)=>skills.map(skill=>({id:'q-'+u+'-'+l+'-'+skill,unitId:'a1-unit-'+u,lessonId:'a1-unit-'+u+'-l'+l,skill})))).flat(2);
 const unit=pool.filter(q=>q.unitId==='a1-unit-0'),errors=unit.slice(0,4).map(q=>q.id);
 const quick=sampleBySkill(unit,18,77,errors);assert.equal(quick.length,18);assert.equal(new Set(quick.map(q=>q.id)).size,18);assert.equal(new Set(quick.map(q=>q.lessonId)).size,6);assert.equal(new Set(quick.map(q=>q.skill)).size,5);assert.ok(quick.some(q=>errors.includes(q.id)));
 const diagnostic=sampleBySkill(pool,40,88,errors);assert.equal(diagnostic.length,40);assert.equal(new Set(diagnostic.map(q=>q.unitId)).size,8);assert.equal(new Set(diagnostic.map(q=>q.skill)).size,5);
});
test('service worker serves cached audio ranges and fetches complete files for a cold range request',async()=>{
 const code=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),handlers={},cache=new Map(),origin='https://test.invalid';
 let network=0;const file=new Uint8Array([0,1,2,3,4,5,6,7,8,9]);
 const context=vm.createContext({self:{addEventListener:(name,fn)=>handlers[name]=fn},location:{origin},URL,Request,Response,Uint8Array,fetch:async req=>{network++;assert.equal(req.headers.get('Range'),null);return new Response(file,{headers:{'Content-Type':'audio/mpeg'}})},caches:{open:async()=>({match:async req=>cache.get(req.url)?.clone(),put:async(req,r)=>{assert.equal(r.status,200);cache.set(req.url,r.clone())}})}});
 vm.runInContext(code,context);
 const url=origin+'/audio/test.mp3',request=async range=>{let response;handlers.fetch({request:new Request(url,range?{headers:{Range:range}}:{}),respondWith:p=>response=p});return response};
 const first=await request('bytes=2-4');assert.equal(first.status,206);assert.equal(first.headers.get('Content-Range'),'bytes 2-4/10');assert.deepEqual([...new Uint8Array(await first.arrayBuffer())],[2,3,4]);assert.equal(network,1);
 const offline=await request('bytes=-3');assert.equal(offline.status,206);assert.deepEqual([...new Uint8Array(await offline.arrayBuffer())],[7,8,9]);assert.equal(network,1);
 const invalid=await request('bytes=20-');assert.equal(invalid.status,416);assert.equal(invalid.headers.get('Content-Range'),'bytes */10');assert.equal(network,1);
 const full=await request();assert.equal(full.status,200);assert.deepEqual([...new Uint8Array(await full.arrayBuffer())],[...file]);assert.equal(network,1);
});
test('optional self-listening releases a microphone after navigation and only creates temporary blob URLs',async()=>{
 const code=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const section=code.slice(code.indexOf('// Optional self-listening:'),code.indexOf('function hasLocalVoice()'));
 const nodes=new Map([['#record-status',{}],['#record-play',{pause(){},removeAttribute(k){delete this[k]},hidden:true}],['[data-action="record-start"]',{}],['[data-action="record-stop"]',{}],['[data-action="record-clear"]',{}]]);
 const created=[],revoked=[],stream=()=>({stops:0,getTracks(){return[{stop:()=>this.stops++}]}});
 let requested,recorded;
 class Recorder{
  constructor(s){this.stream=s;this.state='inactive';this.mimeType='audio/webm';recorded=this}
  start(){this.state='recording'}
  stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['voice'])});this.onstop?.()}
 }
 const context=vm.createContext({navigator:{mediaDevices:{getUserMedia:()=>Promise.resolve(requested)}},MediaRecorder:Recorder,Blob,
 location:{hash:'#lesson/one'},$:s=>nodes.get(s),stopAudio(){},setTimeout:()=>1,clearTimeout(){},
 URL:{createObjectURL:b=>{created.push(b);return 'blob:voice'},revokeObjectURL:url=>revoked.push(url)}});
 vm.runInContext(section,context);
 requested=stream();await vm.runInContext('startRecording()',context);
 assert.equal(recorded.state,'recording');vm.runInContext('stopRecording()',context);
 assert.ok(requested.stops>0);assert.equal(nodes.get('#record-play').src,'blob:voice');assert.equal(created[0].size,5);
 vm.runInContext('clearRecording()',context);assert.deepEqual(revoked,['blob:voice']);assert.equal(nodes.get('#record-play').hidden,true);
 requested=stream();let permission;context.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{permission=resolve});
 const opening=vm.runInContext('startRecording()',context);context.location.hash='#home';vm.runInContext('clearRecording()',context);
 permission(requested);await opening;assert.ok(requested.stops>0);assert.equal(created.length,1);
});
