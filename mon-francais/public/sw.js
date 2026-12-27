const CACHE='mf-core-v6',AUDIO='mf-audio-v1', CORE=['/','/app.js','/engine.js','/conversation.js','/sync-auth.js','/storage.js','/progress.js','/lessons.js','/gemini.js','/style.css','/manifest.webmanifest','/catalog.json','/icon-192.png','/icon-512.png','/audio-index.json','/audio-sizes.json'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('mf-core-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
async function ranged(response,range){
 if(!range)return response;
 const match=/^bytes=(\d*)-(\d*)$/.exec(range);if(!match)return response;
 const bytes=await response.arrayBuffer(),size=bytes.byteLength;
 let start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
 return new Response(bytes.slice(start,end+1),{status:206,headers:{'Content-Type':response.headers.get('Content-Type')||'audio/mpeg','Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':String(end-start+1)}})
}
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(u.origin!==location.origin||e.request.method!=='GET'||u.pathname.startsWith('/api/'))return;
 if(u.pathname.startsWith('/audio/')){
  e.respondWith((async()=>{const c=await caches.open(AUDIO),key=new Request(u.href),hit=await c.match(key),range=e.request.headers.get('Range');if(hit)return ranged(hit,range);
   const r=await fetch(key);if(r.status===200){try{await c.put(key,r.clone())}catch{}return ranged(r,range)}return r
  })());return;
 }
 if(e.request.mode==='navigate'){e.respondWith(caches.open(CACHE).then(c=>c.match('/')).then(hit=>hit||fetch(e.request)));return}
 e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(hit=>hit||fetch(e.request)));
});
