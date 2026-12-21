// Raster Voice shell cache: retains the avaz-shell- prefix so earlier installed caches are evicted cleanly.
// Only static application assets are cached. Account and vocabulary APIs are never cached.
const CACHE='avaz-shell-v1';
const STATIC_ASSETS=['/','/icon.svg','/icon-192.png','/icon-512.png','/apple-touch-icon.png','/manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(STATIC_ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('avaz-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api')||url.pathname.startsWith('/auth'))return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put('/',copy));}return r;}).catch(()=>caches.open(CACHE).then(c=>c.match('/'))));return;}
 if(!/^\/(assets\/|icon\.svg$|icon-192\.png$|icon-512\.png$|apple-touch-icon\.png$|manifest\.webmanifest$)/.test(url.pathname))return;
 event.respondWith(caches.open(CACHE).then(cache=>cache.match(event.request).then(hit=>hit||fetch(event.request).then(r=>{if(r.ok){const copy=r.clone();cache.put(event.request,copy);}return r;}))));
});
