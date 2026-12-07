const $=id=>document.getElementById(id);
let hi=localStorage.lang==="hi", session, baseline, quote, quantity=10, decision="", readout="", busy=false, source, pilotCatalog=[];
const travelSettings={extra:0,budget:null};
let travelEvidence=null;
const t=(en,hindi)=>hi?hindi:en;
const money=p=>"₹"+(p/100).toLocaleString("en-IN");
async function call(path,body,auth=false){
  const r=await fetch(path,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...(auth?{"X-Operator":session.operator}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  if(!r.ok)throw Error("Request failed");return r.json();
}
async function action(fn){
  if(busy)return;busy=true;draw();
  try{await fn();}catch{$("status").textContent=t("The request failed. Start fresh to retry.","अनुरोध विफल। फिर शुरू करें।");}finally{busy=false;draw();}
}
function api(path){return "/api/"+session.room+"/"+path;}
function calculate(){return call(api("quote"),{lines:[{product:0,units:15},{product:1,units:quantity}]});}
async function reset(){
  session=await call("/api/rooms",{});unmountTrip($("trip"));quantity=10;travelSettings.first=0;travelSettings.extra=0;travelSettings.budget=null;decision="";readout="";$("status").textContent="";
  quote=await calculate();baseline=quote;$("district").href="/shortages.html#"+session.room;
}
function draw(){
  document.documentElement.lang=hi?"hi":"en";$("language").textContent=hi?"English":"हिन्दी";
  document.querySelectorAll("[data-en]").forEach(e=>e.textContent=hi?e.dataset.hi:e.dataset.en);
  $("preview").src="/synthetic-label-"+$("label").value+"mg.png";$("count").textContent=quantity;
  for(const id of ["reset","counterPlanner","yes","no","more","receipt","read","label"])$(id).disabled=busy||(!quote&&id!=="reset");
  for(const id of ["yes","no"])$(id).disabled=busy||!quote||!!decision;
  $("more").disabled=busy||!quote||quantity===11;
  $("reading").textContent=readout;
  if(source)$("reference").textContent=t("Official catalogue entry","आधिकारिक सूची प्रविष्टि")+" #"+source.code+" · "+source.name+" · "+source.pack+" · 31 Dec 2025";
  if(pilotCatalog.length)renderEdl($("publicFacility"),pilotCatalog.slice(0,2),hi);
  if(!quote)return;
  $("plans").replaceChildren();
  for(const [key,title] of [["fewest",t("Fewest stops","सबसे कम दुकानें")],["cheapest",t("Lowest spend","सबसे कम कीमत")]]){
    const plan=quote[key],card=document.createElement("article");card.className="panel stack";
    const h=document.createElement("h3");h.textContent=title;card.append(h);
    if(plan){
      const total=document.createElement("div");total.className="total";total.textContent=money(plan.total);card.append(total);
      for(const [index,shop] of plan.allocation.entries()){
        const store=quote.stores[shop],line=store.lines[index],p=document.createElement("p");
        p.textContent=store.name+" · "+["Paracetamol","Cetirizine"][index]+" · "+line.packs+" × "+money(line.price)+" = "+money(line.amount);card.append(p);
      }
    }else card.append(t("No complete basket","पूरा पर्चा उपलब्ध नहीं"));
    $("plans").append(card);
  }
  renderTrip($("trip"),quote,hi,travelSettings,d=>travelEvidence=d);
  $("units").value=quantity;
  const comparable=quantity===10;
  $("impact").textContent=comparable?t("Initial one-stop quote","शुरुआती एक-दुकान कीमत")+" "+money(baseline.fewest.total)+" → "+money(quote.fewest.total)+" · "+t("Difference in this simulated basket","इस काल्पनिक पर्चे का अंतर")+" "+money(baseline.fewest.total-quote.fewest.total):t("Quantity changed. The initial and current totals cover different baskets.","मात्रा बदल गई है। शुरुआती और वर्तमान कीमतें अलग पर्चों की हैं।");
}
async function respond(available){
  await call(api("checks"),{shop:0,product:1,units:quantity});
  const checks=await call(api("desk"),undefined,true),check=checks.find(c=>c.product===1&&c.shop===0);
  if(!check)throw Error();
  await call(api("reply/"+check.id),{available},true);
  decision=available?"confirmed":"sold out";quote=await calculate();
  $("status").textContent=t("Demo reply saved. Both baskets have been recalculated.","डेमो उत्तर सहेजा गया। दोनों कीमतें फिर से निकाली गईं।");
}
$("editQuantity").onsubmit=e=>{e.preventDefault();const next=Number($("units").value);action(async()=>{quantity=next;quote=await calculate();});};
$("counterPlanner").onclick=()=>{
  sessionStorage.setItem("counterHandoff",JSON.stringify({room:session.room,
    lines:[{product:0,units:15},{product:1,units:quantity}],travelSettings}));
  location.assign("/counter.html");
};
$("yes").onclick=()=>action(()=>respond(true));$("no").onclick=()=>action(()=>respond(false));
$("more").onclick=()=>action(async()=>{quantity=11;quote=await calculate();});$("reset").onclick=()=>action(reset);
$("language").onclick=()=>{hi=!hi;localStorage.lang=hi?"hi":"en";draw();};
$("label").onchange=()=>{readout="";draw();};
$("read").onclick=()=>action(async()=>{
  const image=await fetch($("preview").src);
  const result=await fetch("/api/read-label",{method:"POST",body:await image.blob()});
  if(!result.ok){readout=t("Local OCR unavailable on this host. Inspect the visible label.","इस होस्ट पर स्थानीय OCR उपलब्ध नहीं। छपे लेबल की जाँच करें।");return;}
  const {text}=await result.json(),normalized=text.trim().toLowerCase().replace(/\s+/g," ");
  readout=text.trim()+" · "+(normalized==="paracetamol 500 mg tablets"?t("Visible fields agree.","दिखते विवरण मेल खाते हैं।"):normalized==="paracetamol 650 mg tablets"?t("Strength differs. Ask the pharmacist to review.","मात्रा अलग है। फार्मासिस्ट से जाँचें।"):t("Unable to verify.","पुष्टि नहीं हो सकी।"));
});
$("receipt").onclick=()=>{
  const evidence={type:"synthetic rehearsal",timestamp:new Date().toISOString(),currency:"INR paise",quantity,chemist_reply:decision||"pending",travel_and_budget:travelEvidence,baseline_quantity:10,baseline_one_stop:baseline.fewest,current_one_stop:quote.fewest,current_lowest:quote.cheapest,stock_and_price_evidence:quote.stores,ocr:readout||null,catalogue:source};
  const url=URL.createObjectURL(new Blob([JSON.stringify(evidence,null,2)],{type:"application/json"})),a=document.createElement("a");
  a.href=url;a.download="DawaGhar-rehearsal.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
action(async()=>{await reset();pilotCatalog=await call("/api/catalog");source=(await call("/pmbjp.json")).products.find(p=>p.code==="23");});
