async function offlineDirectory(url){
  const cache=await caches.open(cacheName);
  const centres=await (await cache.match("/directory-data/up-centres")).json();
  const pins=await (await cache.match("/directory-data/up-pins")).json();
  const key=decodeURIComponent(url.pathname.split("/").pop()), byDistrict=url.pathname.includes("/districts/");
  const origin=byDistrict?null:pins[key]?.point;
  function km(point){
    if(!point||!origin)return null;
    const rad=Math.PI/180, a=Math.sin((origin[0]-point[0])*rad/2)**2+Math.cos(origin[0]*rad)*Math.cos(point[0]*rad)*Math.sin((origin[1]-point[1])*rad/2)**2;
    return Math.round(127420*Math.asin(Math.sqrt(Math.min(1,a))))/10;
  }
  const places=centres.map(c=>({...c,km:km(c.point)}));
  const exact=places.filter(c=>byDistrict?c.district===key:c.pin===key).sort((a,b)=>(a.km??Infinity)-(b.km??Infinity));
  const nearby=!byDistrict&&exact.length<3&&origin?places.filter(c=>c.pin!==key&&c.km!=null).sort((a,b)=>a.km-b.km).slice(0,3):[];
  return Response.json({same_pin:exact.length,origin,known:!!(exact.length||origin),as_of:"2026-12-08",centres:[...exact,...nearby]});
}
const cacheName="dawaghar-public-v10";
const publicFiles=["/style.css","/finder.css","/manifest.webmanifest","/icon192.png","/icon512.png","/pmbjp.json","/offline.html","/index.html","/finder.js","/leaflet.css","/up-edl.json","/directory-data/up-pins","/directory-data/up-centres","/directory-data/districts"];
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
    event.respondWith(fetch(event.request).catch(()=>caches.match(["/directory","/programmes"].includes(url.pathname)?"/index.html":"/offline.html")));
  }else if(url.pathname==="/citizen-api/districts"){
    event.respondWith(fetch(event.request).catch(()=>caches.match("/directory-data/districts")));
  }else if(/^\/citizen-api\/(directory|districts)\//.test(url.pathname)){
    event.respondWith(fetch(event.request).catch(()=>offlineDirectory(url)));
  }else if(publicFiles.includes(url.pathname)){
    event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
  }
});
