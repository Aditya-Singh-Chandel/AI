const $=id=>document.getElementById(id),room=location.hash.slice(1);
let hindi=localStorage.lang==="hi",report=null,version=0;
let statewide=[],mapVersion=0;
const t=(en,hi)=>hindi?hi:en;
const visible=()=>report.rows.filter(r=>!$("kind").value||r.facility_type===$("kind").value);
function facilityName(value){
  return Array.from($("kind").options).find(option=>option.value===value)?.textContent||value;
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
  $("statePanel").hidden=!!room;
  $("tehsilFilter").hidden=!!room||!(report?.tehsils?.length);
  if(report?.tehsils){const active=report.tehsil||"";
    $("tehsil").replaceChildren(new Option(t("All tehsils","सभी तहसीलें"),""),...report.tehsils.map(s=>new Option(s,s)));$("tehsil").value=active;}
  followUp(report?visible():[]);
  if(!report)return;
  $("network").textContent=room?t("Simulated reporting network","काल्पनिक नेटवर्क"):t("Participating pharmacies","सहभागी दुकानें");
  const counts=report.responding+" / "+report.participating;
  $("message").textContent=t("District reporting coverage","ज़िले की रिपोर्ट भागीदारी")+" · "+counts+" · "+t("An unanswered request stays unknown.","जवाब न मिलने पर स्थिति अज्ञात रहती है।");
  if(!room)$("message").textContent+=" · "+t("District searches without a confirmed offer","ज़िले में बिना पुष्ट स्टॉक वाली खोजें")+" "+report.without_confirmed_offer+" / "+report.search_lines;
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
    const params=new URLSearchParams({room,district:$("district").value||"Lucknow",window_hours:$("hours").value,tehsil:$("tehsil").value});
    const r=await fetch("/api/v1/govt/shortages?"+params,{cache:"no-store"});
    if(!r.ok)throw Error();const data=await r.json();if(id!==version)return;report=data;render();
  }catch{if(id===version){report=null;render();$("message").textContent=room?t("Open this view from an active DawaGhar session.","सक्रिय डेमो सत्र से यह पेज खोलें।"):t("Could not load these reports. Check your connection and retry.","रिपोर्ट नहीं खुलीं। कनेक्शन जाँचकर फिर प्रयास करें।");}}
}
function openDistrict(name){
  $("district").value=name;$("mapDistrict").value=name;$("tehsil").value="";refresh();
}
function drawState(){
  if(!statewide.length)return;
  const svgNS="http://www.w3.org/2000/svg",svg=document.createElementNS(svgNS,"svg");
  svg.setAttribute("viewBox","0 0 580 350");svg.setAttribute("aria-label",t("Uttar Pradesh district reports","उत्तर प्रदेश ज़िला रिपोर्ट"));
  const valid=statewide.filter(r=>r.point),xs=valid.map(r=>r.point[1]),ys=valid.map(r=>r.point[0]);
  const west=Math.min(...xs),north=Math.max(...ys);
  const scale=Math.min(544/(Math.max(...xs)-west),314/((north-Math.min(...ys))*1.13));
  const select=$("mapDistrict");select.replaceChildren();
  for(const r of statewide){
    const status=r.sold_out==null?"unknown":r.sold_out?"shortage":"current";
    const label=r.district+" · "+(status==="unknown"?t("No reports","रिपोर्ट नहीं मिली"):t("Responding pharmacies","जवाब देने वाली दुकानें")+" "+r.responding+" · "+t("Sold-out reports","स्टॉक समाप्त रिपोर्ट")+" "+r.sold_out);
    select.add(new Option(label,r.district));
    if(!r.point)continue;
    const dot=document.createElementNS(svgNS,"circle");dot.setAttribute("cx",18+(r.point[1]-west)*scale);dot.setAttribute("cy",18+(north-r.point[0])*scale*1.13);
    dot.setAttribute("r","6");dot.dataset.state=status;dot.setAttribute("role","button");dot.setAttribute("tabindex","0");dot.setAttribute("aria-label",label);
    const title=document.createElementNS(svgNS,"title");title.textContent=label;dot.append(title);
    dot.onclick=()=>openDistrict(r.district);dot.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openDistrict(r.district);}};
    svg.append(dot);
  }
  select.value=$("district").value;$("districtPlot").replaceChildren(svg);
  $("stateMessage").textContent=statewide.filter(r=>r.responding>0).length+" / "+statewide.length+" "+t("districts with a report in this period","ज़िलों में इस अवधि में रिपोर्ट मिली");
}
async function loadState(){
  if(room||!$("statePanel").open)return;
  const id=++mapVersion;statewide=[];$("districtPlot").replaceChildren();$("mapDistrict").replaceChildren();
  $("stateMessage").textContent=t("Loading district reports…","ज़िला रिपोर्ट लोड हो रही हैं…");
  try{const r=await fetch("/api/v1/govt/coverage?window_hours="+$("hours").value,{cache:"no-store"});if(!r.ok)throw Error();
    const data=await r.json();if(id!==mapVersion)return;statewide=data.districts;drawState();
  }catch{if(id===mapVersion)$("stateMessage").textContent=t("Map unavailable. Close and reopen it to retry.","मानचित्र उपलब्ध नहीं है। बंद करके फिर खोलें।");}
}
$("statePanel").ontoggle=loadState;$("mapDistrict").onchange=()=>openDistrict($("mapDistrict").value);
$("tehsil").onchange=refresh;$("hours").onchange=()=>{refresh();loadState();};$("kind").onchange=render;
$("lang").onclick=()=>{hindi=!hindi;localStorage.lang=hindi?"hi":"en";render();drawState();};
$("export").onclick=()=>{
  const fields=["district","tehsil","facility_type","name","strength","participating","responding","sold_out","last_reply","window_hours","as_of","source"];
  const csv=[fields,...visible().map(r=>fields.map(k=>(k==="sold_out"&&!r.responding)?"":(r[k]??report[k]??"")))].map(row=>row.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=report.district+"-stock-reports.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$("district").add(new Option("Lucknow","Lucknow"));$("district").disabled=!!room;
if(!room)fetch("/citizen-api/districts").then(r=>r.json()).then(ds=>{$("district").replaceChildren(...ds.map(d=>new Option(d,d,false,d==="Lucknow")));}).catch(()=>{});
$("district").onchange=()=>openDistrict($("district").value);render();refresh();
if(room){const stream=new EventSource("/api/"+encodeURIComponent(room)+"/events");stream.onmessage=refresh;window.addEventListener("pagehide",()=>stream.close());}
