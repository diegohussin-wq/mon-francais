import {validEvent,sanitizeEvents} from './progress.js';
const LEGACY='mf-events-v1',FALLBACK='mf-progress-v2-fallback',JOURNAL='mf-event-journal:';
const toPromise=r=>new Promise((ok,bad)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});
const txDone=tx=>new Promise((ok,bad)=>{tx.oncomplete=ok;tx.onabort=()=>bad(tx.error||Error('Transação interrompida'));tx.onerror=()=>bad(tx.error||Error('Transação falhou'))});
function parse(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
const safeCursor=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const validRecord=r=>r&&typeof r.pending==='boolean'&&validEvent(r.event)&&r.id===r.event.id;
function recordMap(rows){return new Map((Array.isArray(rows)?rows:[]).filter(validRecord).map(r=>[r.id,r]))}
function fallback(){const fb=parse(FALLBACK,{});return{records:recordMap(fb?.records),cursor:safeCursor(fb?.cursor)}}
function journal(){
 const events=[];try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(JOURNAL)){const e=parse(key,null);if(validEvent(e)&&key===JOURNAL+e.id)events.push(e)}}}catch{}
 return events;
}
export class ProgressStore {
 db=null; records=new Map(); staged=new Map(); cursor=0; degraded=false;
 async init(){
  const legacy=sanitizeEvents(parse(LEGACY,[])),fb=fallback();
  // A synchronous write-ahead journal covers a reload/close before IndexedDB
  // commits an answer. Its entries are removed only after durable persistence.
  this.stage(journal());
  try{
   if(!globalThis.indexedDB)throw Error('IndexedDB indisponível');
   const req=indexedDB.open('mon-francais-progress',2);
   req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('events'))db.createObjectStore('events',{keyPath:'id'});if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta')};
   this.db=await toPromise(req);await this.refresh();
   const missing=[...legacy,...[...fb.records.values()].map(r=>r.event)].filter(e=>!this.records.has(e.id));
   if(missing.length||this.staged.size)await this.commit({newEvents:missing});
  }catch(e){
   this.db?.close();this.db=null;this.degraded=true;
   for(const r of fb.records.values())if(!this.records.has(r.id))this.records.set(r.id,r);
   this.cursor=Math.max(this.cursor,fb.cursor);
   this.stage(legacy.filter(e=>!this.records.has(e.id)));
   if(this.records.size||this.staged.size){try{await this.commit()}catch{/* staged journal remains available for export/retry */}}
  }
  return this.all();
 }
 stage(newEvents=[]){
  const valid=sanitizeEvents(newEvents);
  for(const e of valid){if(this.records.has(e.id)||this.staged.has(e.id))continue;this.staged.set(e.id,e);try{localStorage.setItem(JOURNAL+e.id,JSON.stringify(e))}catch{/* keep in memory; IndexedDB can still commit */}}
  return valid;
 }
 hasUncommitted(){return this.staged.size>0}
 all(){const rows=new Map(this.records);for(const e of this.staged.values())if(!rows.has(e.id))rows.set(e.id,{id:e.id,event:e,pending:true});return [...rows.values()].map(r=>r.event).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))}
 pending(limit=300){return [...this.records.values()].filter(r=>r.pending).slice(0,limit).map(r=>r.event)}
 async refresh(){
  if(this.db){
   const tx=this.db.transaction(['events','meta'],'readonly'),done=txDone(tx);
   const [rows,cursor]=await Promise.all([toPromise(tx.objectStore('events').getAll()),toPromise(tx.objectStore('meta').get('cursor'))]);await done;
   this.records=recordMap(rows);this.cursor=safeCursor(cursor);
  }else{
   const fb=fallback();for(const r of fb.records.values())this.records.set(r.id,r);this.cursor=Math.max(this.cursor,fb.cursor);
  }
  return this.all();
 }
 // Commit events and ack/cursor atomically against fresh database records.
 // Cross-tab local writes cannot regress a cursor or turn an acknowledged event pending.
 async commit({newEvents=[],remoteEvents=[],ack=[],cursor=this.cursor}={}){
  if(!Number.isSafeInteger(cursor)||cursor<0)throw Error('Cursor inválido');
  this.stage(newEvents);
  const local=[...this.staged.values()],remote=sanitizeEvents(remoteEvents),ids=[...new Set([...local.map(e=>e.id),...remote.map(e=>e.id),...ack.filter(x=>typeof x==='string')])];
  const applyTo=(base)=>{
   const changes=new Map(),get=id=>changes.get(id)||base.get(id);
   for(const e of local)if(!get(e.id))changes.set(e.id,{id:e.id,event:e,pending:true});
   for(const e of remote)if(!get(e.id))changes.set(e.id,{id:e.id,event:e,pending:false});
   for(const id of ack){const r=get(id);if(r?.pending)changes.set(id,{...r,pending:false})}
   return changes;
  };
  let base,changes,nextCursor;
  if(this.db){
   const tx=this.db.transaction(['events','meta'],'readwrite'),done=txDone(tx),os=tx.objectStore('events'),meta=tx.objectStore('meta');
   // Read within the same read-write transaction, not from another tab's stale snapshot.
   try{
    const [rows,dbCursor]=await Promise.all([Promise.all(ids.map(id=>toPromise(os.get(id)))),toPromise(meta.get('cursor'))]);
    base=recordMap(rows);changes=applyTo(base);nextCursor=Math.max(safeCursor(dbCursor),cursor);
    for(const r of changes.values())os.put(r);meta.put(nextCursor,'cursor');
    await done;
   }catch(e){try{tx.abort()}catch{}try{await done}catch{}throw e}
  }else{
   const fb=fallback();base=new Map([...this.records,...fb.records]);changes=applyTo(base);nextCursor=Math.max(this.cursor,fb.cursor,cursor);
   const copy=new Map([...base,...changes]);localStorage.setItem(FALLBACK,JSON.stringify({records:[...copy.values()],cursor:nextCursor}));
  }
  for(const [id,r] of [...base,...changes])this.records.set(id,r);this.cursor=nextCursor;
  for(const e of local){
   this.staged.delete(e.id);
   try{localStorage.removeItem(JOURNAL+e.id)}catch{}
  }
 }
}
