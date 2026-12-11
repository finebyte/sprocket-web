const CACHE='sprocket-web-app-v5';
const ASSETS=['./','./index.html','./manifest.webmanifest','./app/icon.svg','./app/style.css','./app/studio-main.mjs?v=0.5.0','./app/studio.css?v=0.5.0','./app/studio.mjs?v=0.5.0','./app/media.mjs','./app/qr.mjs','./app/storage.mjs?v=0.5.0','./app/image.mjs','./app/ble.mjs','./app/ledger.mjs','./experiments/dry-run/virtual.mjs','./experiments/live-print/guard.mjs'];
const urls=new Set(ASSETS.map(x=>new URL(x,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sprocket-web-app-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!urls.has(e.request.url))return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{}));}return r;}).catch(()=>caches.match(e.request).then(r=>r||Response.error())));});
