const $=id=>document.getElementById(id),room=location.hash.slice(1);
let hindi=localStorage.lang==="hi",report=null,version=0;
const t=(en,hi)=>hindi?hi:en;
const visible=()=>report.rows.filter(r=>!$("kind").value||r.facility_type===$("kind").value);
function facilityName(value){
  return ({"Private":t("Private","निजी दुकान"),"Jan Aushadhi":t("Jan Aushadhi","जन औषधि"),"PHC":t("PHC","प्राथमिक स्वास्थ्य केंद्र")})[value] || value;
}
function followUp(rows){
  const box=$("followUp");
  box.replaceChildren();
  box.hidden=!report;
  if(!report)return;
  const heading=document.createElement("h2");
  heading.textContent=t("Which stock reports need a follow-up?","किस स्टॉक रिपोर्ट की दोबारा जाँच करें?");
  box.append(heading);
  const flagged=rows.filter(row=>row.sold_out>0).sort((a,b)=>b.sold_out-a.sold_out || b.last_reply-a.last_reply);
  if(!flagged.length){
    const empty=document.createElement("p");
    empty.textContent=t("No sold-out reply in this selection. Use the coverage counts below to see where reports are missing.","इस चयन में स्टॉक समाप्त होने का कोई जवाब नहीं है। नीचे भागीदारी से देखें कि कहाँ जानकारी नहीं मिली।");
    box.append(empty);
    return;
  }
  for(const r of flagged){
    const card=document.createElement("article");
    card.className="pickupShop";
    const label=document.createElement("h3");
    label.textContent=(hindi?r.hi:r.name)+" "+r.strength+" · "+facilityName(r.facility_type);
    const details=document.createElement("p");
    details.textContent=t("Reported sold out","स्टॉक समाप्त बताया")+" · "+r.sold_out+" / "+r.responding+" "+t("respondents","जवाब देने वाले");
    const next=document.createElement("p");
    next.textContent=t("Ask for a fresh count. Participating shops yet to reply for this tablet","नई गिनती पूछें। इस गोली के लिए जिन सहभागी दुकानों का जवाब बाकी है")+" · "+(r.participating-r.responding);
    card.append(label,details,next);box.append(card);
  }
}
function render(){
  document.documentElement.lang=hindi?"hi":"en";$("lang").textContent=hindi?"English":"हिन्दी";
  document.querySelectorAll("[data-en]").forEach(el=>el.textContent=hindi?el.dataset.hi:el.dataset.en);
  $("head").replaceChildren(...[t("Medicine","दवा"),t("Facility","संस्थान"),t("Sold out","स्टॉक समाप्त"),t("Replied / participating","जवाब / सहभागी"),t("Last reply","नवीनतम जवाब")].map(s=>{const th=document.createElement("th");th.textContent=s;return th;}));
  $("rows").replaceChildren();$("export").disabled=!report;
  followUp(report?visible():[]);
  if(!report)return;
  $("network").textContent=room?t("Simulated reporting network","काल्पनिक नेटवर्क"):t("Participating pharmacies","सहभागी दुकानें");
  const counts=report.responding+" / "+report.participating;
  $("message").textContent=t("District reporting coverage","ज़िले की रिपोर्ट भागीदारी")+" · "+counts+" · "+t("An unanswered request stays unknown.","जवाब न मिलने पर स्थिति अज्ञात रहती है।");
  if(!room)$("message").textContent+=" · "+t("Search lines without a confirmed offer","बिना पुष्ट स्टॉक वाली खोजें")+" "+report.without_confirmed_offer+" / "+report.search_lines;
  for(const r of visible()){
    const tr=document.createElement("tr");
    for(const value of [(hindi?r.hi:r.name)+" "+r.strength,facilityName(r.facility_type),r.responding?r.sold_out:"—",r.responding+" / "+r.participating,r.last_reply?new Date(r.last_reply*1000).toLocaleTimeString(hindi?"hi-IN":"en-IN"):"—"]){
      const td=document.createElement("td");td.textContent=value;tr.append(td);
    }
    $("rows").append(tr);
  }
}
async function refresh(){
  const id=++version;
  report=null;render();$("message").textContent=t("Checking reports…","रिपोर्ट जाँची जा रही हैं…");
  try{
    const params=new URLSearchParams({room,district:$("district").value||"Lucknow",window_hours:$("hours").value});
    const r=await fetch("/api/v1/govt/shortages?"+params,{cache:"no-store"});
    if(!r.ok)throw Error();const data=await r.json();if(id!==version)return;report=data;render();
  }catch{if(id===version){report=null;render();$("message").textContent=t("Open this view from an active DawaGhar session.","सक्रिय डेमो सत्र से यह पेज खोलें।");}}
}
$("hours").onchange=refresh;$("kind").onchange=render;$("lang").onclick=()=>{hindi=!hindi;localStorage.lang=hindi?"hi":"en";render();};
$("export").onclick=()=>{
  const fields=["district","tehsil","facility_type","name","strength","participating","responding","sold_out","last_reply","window_hours","as_of","source"];
  const csv=[fields,...visible().map(r=>fields.map(k=>(k==="sold_out"&&!r.responding)?"":(r[k]??report[k]??"")))].map(row=>row.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=report.district+"-stock-reports.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$("district").add(new Option("Lucknow","Lucknow"));$("district").disabled=!!room;
if(!room)fetch("/citizen-api/districts").then(r=>r.json()).then(ds=>{$("district").replaceChildren(...ds.map(d=>new Option(d,d,false,d==="Lucknow")));}).catch(()=>{});
$("district").onchange=refresh;render();refresh();
if(room){const stream=new EventSource("/api/"+encodeURIComponent(room)+"/events");stream.onmessage=refresh;window.addEventListener("pagehide",()=>stream.close());}
