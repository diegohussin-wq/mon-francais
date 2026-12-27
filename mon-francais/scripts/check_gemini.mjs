// Optional real-world smoke test. Never log API keys, prompts, or response bodies.
import {syncAuthorization} from '../public/sync-auth.js';
const base=process.argv[2],key=process.env.MF_SYNC_TOKEN;
if(!/^https:\/\/mon-francais\.[a-z0-9-]+\.workers\.dev$/.test(base||''))throw Error('Endereço inesperado.');
const headers={Authorization:await syncAuthorization(key),'Content-Type':'application/json'};
const health=await(await fetch(base+'/api/health')).json();
if(!health.geminiConfigured)throw Error('Gemini ainda não configurado.');
const a=await fetch(base+'/api/gemini/ask',{method:'POST',headers,body:JSON.stringify({context:'Francês A1: bonjour',question:'O que significa bonjour? Responda em uma frase.'})});
if(!a.ok)throw Error('Gemini texto: HTTP '+a.status);
if(!(await a.json()).answer)throw Error('Gemini texto: resposta vazia.');
const b=await fetch(base+'/api/gemini/tts',{method:'POST',headers,body:JSON.stringify({voice:'Kore',text:'Bonjour, comment allez-vous ?'})});
if(!b.ok)throw Error('Gemini voz: HTTP '+b.status);
const wav=new Uint8Array(await b.arrayBuffer());
if(wav.length<44||String.fromCharCode(...wav.slice(0,4))!=='RIFF')throw Error('Gemini voz: WAV inválido.');
console.log('Gemini: texto e áudio WAV verificados em produção (HTTP 200).');
