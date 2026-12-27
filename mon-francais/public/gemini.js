import {syncAuthorization,validSyncKey} from './sync-auth.js';
export const VOICES=[['Kore','Feminina · firme'],['Aoede','Feminina · leve'],['Leda','Feminina · jovem'],['Charon','Masculina · informativa'],['Puck','Masculina · expressiva'],['Orus','Masculina · firme']];
export const GEMINI_CACHE='mf-gemini-audio-v1';
export const voicePreference=()=>{try{const v=localStorage.getItem('mf-gemini-voice');return VOICES.some(x=>x[0]===v)||v==='device'||v==='legacy'?v:'Kore'}catch{return 'Kore'}};
export const neuralVoice=v=>VOICES.some(x=>x[0]===v);
export function cachePath(key,voice){return '/gemini-cache/v1/'+voice+'/'+key+'.wav'}
async function digest(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
async function api(action,body,token){
 if(!navigator.onLine)throw Error('Sem internet. Consulte os áudios e explicações já salvos.');
 if(!validSyncKey(token))throw Error('Configure a chave privada de sincronização para usar o Gemini.');
 const r=await fetch('/api/gemini/'+action,{method:'POST',cache:'no-store',headers:{Authorization:await syncAuthorization(token),'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok){let e={};try{e=await r.json()}catch{}throw Error(e.error||'Gemini indisponível (HTTP '+r.status+').')}
 return r;
}
export async function geminiCached(key,voice){try{return !!(await (await caches.open(GEMINI_CACHE)).match(cachePath(key,voice)))}catch{return false}}
const pending=new Map();
export async function geminiAudio({key,voice,text,lines,token}){
 const path=cachePath(key,voice);
 if(pending.has(path))return pending.get(path);
 const task=(async()=>{
  let c;try{c=await caches.open(GEMINI_CACHE);const cached=await c.match(path);if(cached)return await cached.blob()}catch{}
  const r=await api('tts',{voice,text,...(lines?{lines}: {})},token);
  const blob=await r.blob();
  if(blob.type!=='audio/wav'||blob.size<44)throw Error('O Gemini não retornou áudio válido.');
  try{await c?.put(path,new Response(blob,{headers:{'Content-Type':'audio/wav'}}))}catch{}
  return blob;
 })();
 pending.set(path,task);try{return await task}finally{pending.delete(path)}
}
export async function geminiAsk(context,question,token){
 const key='mf-gemini-ask:'+await digest(context+'\n'+question);
 try{const answer=localStorage.getItem(key);if(answer)return {answer,cached:true}}catch{}
 const r=await api('ask',{context,question},token),x=await r.json();
 if(typeof x.answer!=='string'||!x.answer.trim())throw Error('Resposta vazia.');
 try{localStorage.setItem(key,x.answer)}catch{}
 return {answer:x.answer,cached:false};
}
