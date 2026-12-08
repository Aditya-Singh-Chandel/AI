import {useEffect,useRef,useState} from "react";
import * as L from "leaflet";
import type {T} from "./common";
export type Point=[number,number];
type Place={point:Point|null;label:string;status?:string};
export function Proximity({origin,places,t}:{origin:Point|null;places:Place[];t:T}){
  const [open,setOpen]=useState(false),[online,setOnline]=useState(navigator.onLine);
  const host=useRef<HTMLDivElement>(null);
  useEffect(()=>{const sync=()=>setOnline(navigator.onLine);window.addEventListener("online",sync);window.addEventListener("offline",sync);return()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};},[]);
  const plotted=places.filter((p):p is Place&{point:Point}=>!!p.point);
  const key=JSON.stringify([origin,plotted]);
  const [tileFailed,setTileFailed]=useState(false);
  useEffect(()=>{
    if(!open||!online||!host.current||tileFailed||(!origin&&!plotted.length))return;
    const map=L.map(host.current,{scrollWheelZoom:false}).setView(origin||plotted[0].point,12);
    const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
    tiles.on("tileerror",()=>setTileFailed(true));
    const points:Point[]=[];
    for(const p of [...(origin?[{label:t("Search origin","खोज का स्थान"),point:origin,status:"origin"}]:[]),...plotted]){
      const label=document.createElement("span");label.textContent=p.label;
      L.circleMarker(p.point,{radius:7,color:p.status==="origin"?"#183f79":p.status==="confirmed"?"#19724a":p.status==="stale"?"#ae5819":"#576675",fillOpacity:.9}).addTo(map).bindPopup(label);
      points.push(p.point);
    }
    if(points.length>1)map.fitBounds(L.latLngBounds(points),{padding:[24,24],maxZoom:15});
    return()=>{map.remove();};
  },[open,online,key,tileFailed]);
  const centre=origin||plotted[0]?.point;
  if(!centre)return null;
  const positions=plotted.map(p=>({p,x:(p.point[1]-centre[1])*Math.cos(centre[0]*Math.PI/180),y:centre[0]-p.point[0]}));
  const radius=Math.max(.002,...positions.map(p=>Math.hypot(p.x,p.y)));
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t("Nearby map","आसपास का नक्शा")}</summary>
    {open&&(online&&!tileFailed?<div ref={host} className="proximityMap"/>:<><svg viewBox="-110 -110 220 220" className="proximityMap" aria-label={t("Relative locations, north up","सापेक्ष स्थान, उत्तर ऊपर")}><circle r="96" fill="none" stroke="#abbfb1"/><circle r="4" fill="#183f79"/>{positions.map(({p,x,y},i)=><g key={i} transform={`translate(${94*x/radius},${94*y/radius})`}><circle r="7" fill="#19724a"/><text textAnchor="middle" y="3" fontSize="8" fill="white">{i+1}</text><title>{p.label}</title></g>)}</svg><ol>{plotted.map((p,i)=><li key={i}>{p.label}</li>)}</ol></>)}</details>;
}
