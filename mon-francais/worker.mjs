// Mon Français — Cloudflare Workers / D1 adapter, AGPL-3.0.
const LIMIT=2*1024*1024;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(status,value)=>new Response(JSON.stringify(value),{status,headers});
function validEvent(e){return e && typeof e.id==='string' && /^[a-zA-Z0-9-]{8,90}$/.test(e.id) && ['attempt','chapter','review','card'].includes(e.type) && typeof e.key==='string' && e.key.length<=250 && Number.isFinite(e.at) && JSON.stringify(e).length<=10000}
async function authorize(request,token){
 if(typeof token!=='string'||token.length<24)return false;
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(request.headers.get('Authorization')||'')),crypto.subtle.digest('SHA-256',enc.encode('Bearer '+token))]);
 let mismatch=0; const av=new Uint8Array(a),bv=new Uint8Array(b);
 for(let i=0;i<av.length;i++)mismatch|=av[i]^bv[i];
 return mismatch===0;
}
async function readBody(request){
 if(Number(request.headers.get('content-length')||0)>LIMIT)throw new RangeError();
 const reader=request.body?.getReader();if(!reader)throw new SyntaxError();
 let size=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>LIMIT){await reader.cancel();throw new RangeError()}parts.push(value)}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.byteLength}
 return JSON.parse(new TextDecoder().decode(bytes));
}
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path==='/api/health')return json(200,{ok:!!env.DB,syncConfigured:typeof env.SYNC_TOKEN==='string'&&env.SYNC_TOKEN.length>=24&&!!env.DB});
  if(path!=='/api/sync'){if(path.startsWith('/api/'))return json(404,{error:'Rota não encontrada'});return env.ASSETS.fetch(request)}
  if(!await authorize(request,env.SYNC_TOKEN))return json(401,{error:'Chave de sincronização inválida ou servidor não configurado.'});
  if(!env.DB)return json(503,{error:'Banco indisponível'});
  if(!['GET','POST'].includes(request.method))return json(405,{error:'Método não permitido'});
  let body={events:[]};
  if(request.method==='POST'){
   try{body=await readBody(request)}catch(e){return json(e instanceof RangeError?413:400,{error:e instanceof RangeError?'Lote grande demais':'JSON inválido'})}
   if(!Array.isArray(body?.events)||body.events.length>500||!body.events.every(validEvent))return json(400,{error:'Eventos inválidos'});
  }
  try{
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, payload TEXT NOT NULL)').run();
   // Pass the batch as a bound JSON parameter, not SQL interpolation. Atomic, idempotent insert.
   if(body.events.length)await env.DB.prepare("INSERT OR IGNORE INTO events (id,payload) SELECT json_extract(value,'$.id'),value FROM json_each(?)").bind(JSON.stringify(body.events)).run();
   const {results}=await env.DB.prepare('SELECT payload FROM events').all();
   return json(200,{events:results.map(r=>JSON.parse(r.payload))});
  }catch(e){console.error('D1 sync failed',e.name);return json(500,{error:'Erro de sincronização. O progresso local foi preservado.'})}
 }
};
