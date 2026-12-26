import http from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {validSyncKey,verifySyncAuthorization} from './public/sync-auth.js';
import {validEvent,parseStoredEvent,parseCursor,deltaPage,MAX_BATCH,PAGE_SIZE} from './public/progress.js';
import { DatabaseSync } from 'node:sqlite';
const ROOT=dirname(fileURLToPath(import.meta.url)), PUBLIC=resolve(ROOT,'public');
const DATA=process.env.DATA_DIR || resolve(ROOT,'data');
const token=process.env.SYNC_TOKEN || '';
await mkdir(DATA,{recursive:true,mode:0o700});
const db=new DatabaseSync(resolve(DATA,'progress.sqlite'));
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
const put=db.prepare('INSERT OR IGNORE INTO events(id,payload) VALUES (?,?)'), list=db.prepare('SELECT payload FROM events'), since=db.prepare('SELECT rowid AS seq,payload FROM events WHERE rowid > ? ORDER BY rowid LIMIT ?');
const json=(r,code,obj)=>{r.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});r.end(JSON.stringify(obj))};
const validToken=req=>verifySyncAuthorization(req.headers.authorization,token);
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.mp3':'audio/mpeg','.wav':'audio/wav','.txt':'text/plain'};
http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://local'),path=url.pathname;
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 if(path==='/api/health')return json(res,200,{ok:true,syncConfigured:validSyncKey(token)});
 if(path==='/api/sync'){
  if(!validSyncKey(token))return json(res,503,{error:'Sincronização ainda não configurada no servidor.'});
  if(!await validToken(req))return json(res,401,{error:'A chave de sincronização não corresponde à cadastrada.'});
  if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Método não permitido'});
  const delta=url.searchParams.get('mode')==='delta';
  let body={events:[]};
  if(req.method==='POST'){
   let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>2*1024*1024)return json(res,413,{error:'Lote grande demais'});parts.push(chunk)}
   try{body=JSON.parse(Buffer.concat(parts))}catch{return json(res,400,{error:'JSON inválido'})}
   if(!Array.isArray(body?.events)||body.events.length>MAX_BATCH||!body.events.every(validEvent))return json(res,400,{error:'Eventos inválidos'});
  }
  const cursor=delta?parseCursor(req.method==='POST'?body.cursor:url.searchParams.get('cursor')):0;
  if(cursor===null)return json(res,400,{error:'Cursor inválido'});
  if(body.events.length){db.exec('BEGIN');try{for(const e of body.events)put.run(e.id,JSON.stringify(e));db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
  if(delta)return json(res,200,deltaPage(since.all(cursor,PAGE_SIZE+1),cursor,body.events));
  return json(res,200,{events:list.all().map(r=>parseStoredEvent(r.payload)).filter(Boolean)});
 }
 if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Método não permitido'});
 let file=resolve(PUBLIC,'.'+decodeURIComponent(path==='/'?'/index.html':path));
 if(!file.startsWith(PUBLIC+sep))return json(res,403,{error:'Acesso negado'});
 try{if(!(await stat(file)).isFile())throw Error()}catch{return json(res,404,{error:'Arquivo não encontrado'})}
 res.writeHead(200,{'Content-Type':MIME[extname(file)]||'application/octet-stream','Cache-Control':file.endsWith('.mp3')?'public,max-age=31536000,immutable':'no-cache'});
 res.end(req.method==='HEAD'?undefined:await readFile(file));
 }catch(e){console.error(e.message);if(!res.headersSent)json(res,500,{error:'Erro interno'});else res.end()}
}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Mon Français pronto'));
