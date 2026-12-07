const $=id=>document.getElementById(id),room=location.hash.slice(1);
let hindi=localStorage.lang==="hi",report=null,version=0;
const t=(en,hi)=>hindi?hi:en;
const visible=()=>report.rows.filter(r=>!$("kind").value||r.facility_type===$("kind").value);
function render(){
  document.documentElement.lang=hindi?"hi":"en";$("lang").textContent=hindi?"English":"हिन्दी";
  document.querySelectorAll("[data-en]").forEach(el=>el.textContent=hindi?el.dataset.hi:el.dataset.en);
  $("head").replaceChildren(...[t("Medicine","दवा"),t("Facility","संस्थान"),t("Sold out","स्टॉक समाप्त"),t("Replied / participating","जवाब / सहभागी"),t("Last reply","नवीनतम जवाब")].map(s=>{const th=document.createElement("th");th.textContent=s;return th;}));
  $("rows").replaceChildren();$("export").disabled=!report;
  if(!report)return;
  const counts=report.responding+" / "+report.participating;
  $("message").textContent=t("District reporting coverage","ज़िले की रिपोर्ट भागीदारी")+" · "+counts+" · "+t("An unanswered request stays unknown.","जवाब न मिलने पर स्थिति अज्ञात रहती है।");
  for(const r of visible()){
    const tr=document.createElement("tr");
    for(const value of [(hindi?r.hi:r.name)+" "+r.strength,r.facility_type,r.responding?r.sold_out:"—",r.responding+" / "+r.participating,r.last_reply?new Date(r.last_reply*1000).toLocaleTimeString(hindi?"hi-IN":"en-IN"):"—"]){
      const td=document.createElement("td");td.textContent=value;tr.append(td);
    }
    $("rows").append(tr);
  }
}
async function refresh(){
  const id=++version;
  try{
    const params=new URLSearchParams({room,district:"Lucknow",window_hours:$("hours").value});
    const r=await fetch("/api/v1/govt/shortages?"+params,{cache:"no-store"});
    if(!r.ok)throw Error();const data=await r.json();if(id!==version)return;report=data;render();
  }catch{if(id===version){report=null;render();$("message").textContent=t("Open this view from an active DawaGhar session.","सक्रिय डेमो सत्र से यह पेज खोलें।");}}
}
$("hours").onchange=refresh;$("kind").onchange=render;$("lang").onclick=()=>{hindi=!hindi;localStorage.lang=hindi?"hi":"en";render();};
$("export").onclick=()=>{
  const fields=["district","tehsil","facility_type","name","strength","participating","responding","sold_out","last_reply","window_hours","as_of","source"];
  const csv=[fields,...visible().map(r=>fields.map(k=>(k==="sold_out"&&!r.responding)?"":(r[k]??report[k]??"")))].map(row=>row.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="Lucknow-simulated-stock-reports.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
render();refresh();
if(room){const stream=new EventSource("/api/"+encodeURIComponent(room)+"/events");stream.onmessage=refresh;window.addEventListener("pagehide",()=>stream.close());}
