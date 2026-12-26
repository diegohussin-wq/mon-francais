// In production, read the secret only from the process environment;
// never print the key, derived bearer credential, or progress data.
import {normalizeSyncKey,validSyncKey,syncAuthorization} from '../public/sync-auth.js';
const endpoint=process.argv[2]?.replace(/\/$/,'')+'/api/sync';
const key=normalizeSyncKey(process.env.MF_SYNC_TOKEN);
try{
 if (!validSyncKey(key)) throw Error('Chave de publicação inválida.');
 if (!/^https:\/\/mon-francais\.[a-z0-9-]+\.workers\.dev\/api\/sync$/.test(endpoint)) throw Error('Endereço de sincronização inesperado.');
 const auth=await syncAuthorization(key);
 let res=await fetch(endpoint,{cache:'no-store',headers:{Authorization:auth}});
 if(res.status!==200)throw Error('Teste autenticado: HTTP '+res.status);
 let payload=await res.json();
 if(!Array.isArray(payload.events))throw Error('Resposta autenticada inválida.');
 res=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({events:[]})});
 if(res.status!==200)throw Error('Teste de sincronização POST: HTTP '+res.status);
 payload=await res.json();
 if(!Array.isArray(payload.events))throw Error('Resposta POST inválida.');
 res=await fetch(endpoint,{cache:'no-store'});
 if(res.status!==401)throw Error('Teste sem chave: HTTP '+res.status);
 res=await fetch(endpoint,{cache:'no-store',headers:{Authorization:'Bearer mf1.'+'0'.repeat(64)}});
 if(res.status!==401)throw Error('Teste chave incorreta: HTTP '+res.status);
 const delta=endpoint+'?mode=delta';
 res=await fetch(delta+'&cursor=0',{cache:'no-store',headers:{Authorization:auth}});
 if(res.status!==200)throw Error('Teste delta GET: HTTP '+res.status);
 payload=await res.json();
 const validDelta=p=>Array.isArray(p.events)&&p.events.length<=300&&Number.isSafeInteger(p.cursor)&&p.cursor>=0&&typeof p.hasMore==='boolean'&&Array.isArray(p.ack);
 if(!validDelta(payload))throw Error('Resposta delta GET inválida.');
 res=await fetch(delta,{method:'POST',cache:'no-store',headers:{Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({events:[],cursor:payload.cursor})});
 if(res.status!==200)throw Error('Teste delta POST: HTTP '+res.status);
 if(!validDelta(await res.json()))throw Error('Resposta delta POST inválida.');
 console.log('Sincronização autenticada GET e POST, incluindo delta: HTTP 200; sem chave e com chave incorreta: HTTP 401.');
}catch(e){console.error(e.message);process.exitCode=1}
