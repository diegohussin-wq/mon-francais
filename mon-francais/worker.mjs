// Mon Français — Cloudflare Workers / D1 adapter, AGPL-3.0.
import {validSyncKey,verifySyncAuthorization} from './public/sync-auth.js';
import {validEvent,parseStoredEvent,parseCursor,deltaPage,MAX_BATCH,PAGE_SIZE} from './public/progress.js';
import {geminiRoute} from './gemini.mjs';
const LIMIT=2*1024*1024;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(status,value)=>new Response(JSON.stringify(value),{status,headers});
async function readBody(request){
 if(Number(request.headers.get('content-length')||0)>LIMIT)throw new RangeError();
 const reader=request.body?.getReader();if(!reader)throw new SyntaxError();
 let size=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>LIMIT){await reader.cancel();throw new RangeError()}parts.push(value)}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.byteLength}
 return JSON.parse(new TextDecoder().decode(bytes));
}
export default {
 async fetch(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(path==='/api/health')return json(200,{ok:!!env.DB,syncConfigured:validSyncKey(env.SYNC_TOKEN)&&!!env.DB,geminiConfigured:!!env.GEMINI_API_KEY});
  if(path.startsWith('/api/gemini/'))return geminiRoute(request,env);
  if(path!=='/api/sync'){if(path.startsWith('/api/'))return json(404,{error:'Rota não encontrada'});return env.ASSETS.fetch(request)}
  if(!validSyncKey(env.SYNC_TOKEN))return json(503,{error:'Sincronização ainda não configurada no servidor.'});
  if(!await verifySyncAuthorization(request.headers.get('Authorization'),env.SYNC_TOKEN))return json(401,{error:'A chave de sincronização não corresponde à cadastrada.'});
  if(!env.DB)return json(503,{error:'Banco indisponível'});
  if(!['GET','POST'].includes(request.method))return json(405,{error:'Método não permitido'});
  const delta=url.searchParams.get('mode')==='delta';
  let body={events:[]};
  if(request.method==='POST'){
   try{body=await readBody(request)}catch(e){return json(e instanceof RangeError?413:400,{error:e instanceof RangeError?'Lote grande demais':'JSON inválido'})}
   if(!Array.isArray(body?.events)||body.events.length>MAX_BATCH||!body.events.every(validEvent))return json(400,{error:'Eventos inválidos'});
  }
  const cursor=delta?parseCursor(request.method==='POST'?body.cursor:url.searchParams.get('cursor')):0;
  if(cursor===null)return json(400,{error:'Cursor inválido'});
  try{
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, payload TEXT NOT NULL)').run();
   // Pass the batch as a bound JSON parameter, not SQL interpolation. Atomic, idempotent insert.
   if(body.events.length)await env.DB.prepare("INSERT OR IGNORE INTO events (id,payload) SELECT json_extract(value,'$.id'),value FROM json_each(?)").bind(JSON.stringify(body.events)).run();
   if(delta){
    const {results}=await env.DB.prepare('SELECT rowid AS seq,payload FROM events WHERE rowid > ? ORDER BY rowid LIMIT ?').bind(cursor,PAGE_SIZE+1).all();
    return json(200,deltaPage(results,cursor,body.events));
   }
   const {results}=await env.DB.prepare('SELECT payload FROM events').all();
   return json(200,{events:results.map(r=>parseStoredEvent(r.payload)).filter(Boolean)});
  }catch(e){console.error('D1 sync failed',e.name);return json(500,{error:'Erro de sincronização. O progresso local foi preservado.'})}
 }
};
