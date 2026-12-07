const cacheName="dawaghar-public-v9";
const publicFiles=["/style.css","/finder.css","/manifest.webmanifest","/icon192.png","/icon512.png","/pmbjp.json","/offline.html"];
self.addEventListener("install",event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(publicFiles))));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith("dawaghar-public-") && name!==cacheName)await caches.delete(name);
  }
  await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET")return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin)return;
  if(event.request.mode==="navigate"){
    event.respondWith(fetch(event.request).catch(()=>caches.match("/offline.html")));
  }else if(publicFiles.includes(url.pathname)){
    event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
  }
});
