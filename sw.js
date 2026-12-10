const CACHE='moi-trenirovki-v5';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon.svg','./icon-512.png','./apple-touch-icon.png','./photos.js','./cloud.js','./vendor/supabase-2.120.0.js'];
const allowed=new Set(ASSETS.map(x=>new URL(x,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('moi-trenirovki-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('fetch',e=>{
 const q=e.request,u=new URL(q.url),base=new URL(self.registration.scope);
 if(q.method!=='GET'||u.origin!==base.origin||q.headers.has('authorization'))return;
 const canonical=u.origin+u.pathname;
 if(!allowed.has(canonical))return;
 e.respondWith(fetch(q).then(async r=>{if(r.ok)try{await (await caches.open(CACHE)).put(canonical,r.clone())}catch{}return r}).catch(async()=>await (await caches.open(CACHE)).match(canonical)||Response.error()));
});
