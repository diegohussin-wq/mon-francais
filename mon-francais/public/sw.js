const CACHE='mf-core-v4', AUDIO='mf-audio-v1', CORE=['/','/app.js','/engine.js','/conversation.js','/sync-auth.js','/style.css','/manifest.webmanifest','/catalog.json','/icon-192.png','/icon-512.png','/audio-index.json'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('mf-core-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{let u=new URL(e.request.url);if(u.origin!==location.origin||e.request.method!=='GET'||u.pathname.startsWith('/api/'))return;
if(u.pathname.startsWith('/audio/')){e.respondWith(caches.open(AUDIO).then(async c=>{let hit=await c.match(e.request);if(hit)return hit;let r=await fetch(e.request);if(r.ok)await c.put(e.request,r.clone());return r}));return;}
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('/')));return;}
e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request)));
});
