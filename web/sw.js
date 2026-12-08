async function offlineDirectory(url){
  const cache=await caches.open(cacheName);
  const centres=await (await cache.match("/directory-data/up-centres")).json();
  const pins=await (await cache.match("/directory-data/up-pins")).json();
  const key=decodeURIComponent(url.pathname.split("/").pop()), byDistrict=url.pathname.includes("/districts/");
  const byCode=(a,b)=>a.code<b.code?-1:a.code>b.code?1:0;
  if(byDistrict){
    const rows=centres.filter(c=>c.district===key).map(c=>({...c,km:null}));
    if(!rows.length)return Response.json({detail:"Unknown district"},{status:404});
    rows.sort((a,b)=>(a.pin<b.pin?-1:a.pin>b.pin?1:0)||byCode(a,b));
    return Response.json({centres:rows,as_of:"2026-12-08",same_pin:0,known:true});
  }
  if(!/^[1-9][0-9]{5}$/.test(key))return Response.json({detail:"Enter a six-digit PIN"},{status:422});
  const origin=pins[key]?.point??null;
  function km(point){
    if(!point||!origin)return null;
    const rad=Math.PI/180, a=Math.sin((origin[0]-point[0])*rad/2)**2+Math.cos(origin[0]*rad)*Math.cos(point[0]*rad)*Math.sin((origin[1]-point[1])*rad/2)**2;
    return Math.round(127420*Math.asin(Math.sqrt(Math.min(1,a))))/10;
  }
  const places=centres.map(c=>({...c,km:km(c.point)}));
  const ranked=(a,b)=>(a.km??Infinity)-(b.km??Infinity)||byCode(a,b);
  const exact=places.filter(c=>c.pin===key);
  const district=exact[0]?.district??pins[key]?.district??null;
  const nearby=exact.length<3?places.filter(c=>c.pin!==key&&(origin?c.km!=null:c.district===district)).sort(ranked).slice(0,3):[];
  return Response.json({pin:key,district,same_pin:exact.length,origin,known:!!(exact.length||pins[key]),as_of:"2026-12-08",centres:[...exact.sort(ranked),...nearby]});
}
const cacheName="dawaghar-public-v14";
const publicFiles=["/style.css","/finder.css?v=14","/manifest.webmanifest","/icon192.png","/icon512.png","/pmbjp.json","/offline.html","/index.html","/finder.js?v=14","/leaflet.css","/up-edl.json","/directory-data/up-pins","/directory-data/up-centres","/directory-data/districts"];
publicFiles.push("/medicine-knowledge.json","/knowledge-embeddings.json","/pharmacy-counter.webp");
self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(publicFiles.map(path=>new Request(path,{cache:"reload"})));
  await self.skipWaiting();
})()));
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
    event.respondWith(fetch(event.request).catch(()=>caches.match(["/directory","/programmes","/guide","/illness"].includes(url.pathname)?"/index.html":"/offline.html")));
  }else if(url.pathname==="/citizen-api/districts"){
    event.respondWith(fetch(event.request).catch(()=>caches.match("/directory-data/districts")));
  }else if(/^\/citizen-api\/(directory|districts)\//.test(url.pathname)){
    event.respondWith(fetch(event.request).catch(()=>offlineDirectory(url)));
  }else if(publicFiles.includes(url.pathname+url.search)){
    event.respondWith(caches.open(cacheName).then(cache=>cache.match(event.request)).then(cached=>cached||fetch(event.request)));
  }
});
