const $=id=>document.getElementById(id);
let hi=localStorage.lang==="hi", revision=0, catalog=[], profile, coords=null;
const token=location.hash.slice(1);
const tr=(en,hindi)=>hi?hindi:en;
const text=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const rupees=p=>"₹"+(p/100).toLocaleString("en-IN");
const medicine=c=>(hi?c.hi+(c.id===4?" SR":""):c.name)+" "+c.strength;
async function request(path,body){
  const headers={"Content-Type":"application/json"};
  if(token && !path.startsWith("nearby"))headers["X-Partner"]=token;
  const r=await fetch("/partner-api/"+path,{method:body?"POST":"GET",headers,body:body?JSON.stringify(body):undefined,cache:"no-store"});
  const data=await r.json();
  if(!r.ok)throw Error(typeof data.detail==="string"?data.detail:tr("Check the form values.","फॉर्म के मान जाँचें।"));
  return data;
}
function field(key,label,type="text",attrs=""){
  return '<label>'+label+'<input name="'+key+'" type="'+type+'" value="'+text(profile?.[key])+'" '+attrs+' required></label>';
}
function options(){return catalog.map(c=>'<option value="'+c.id+'">'+text(medicine(c))+'</option>').join("");}
function notice(msg){$("feedback").textContent=msg;}
function render(){
  document.documentElement.lang=hi?"hi":"en";$("language").textContent=hi?"English":"हिन्दी";
  $("publicLink").textContent=tr("Public catalogue","सार्वजनिक सूची");
  $("area").textContent=tr("Lucknow / Partner network","लखनऊ / सहभागी दुकानें");
  $("title").textContent=token?tr("Pharmacy inventory desk","दवा दुकान स्टॉक डेस्क"):tr("Find partner stock","सहभागी दुकानों में दवा खोजें");
  $("intro").textContent=token?tr("Publish your shop details and confirm the stock on your shelf.","दुकान का विवरण प्रकाशित करें और उपलब्ध स्टॉक की पुष्टि करें।"):tr("Search participating pharmacies by PIN code. Prices and availability come from each shop's latest report.","पिन कोड से सहभागी दुकानें खोजें। कीमत और उपलब्धता दुकान की नवीनतम रिपोर्ट से आती है।");
  $("results").replaceChildren();notice("");
  if(token)operator();else citizen();
}
function citizen(){
  $("content").innerHTML='<form id="finder" class="panel partnerForm">'+field("pin",tr("Area PIN","पिन कोड"),"text",'pattern="[1-9][0-9]{5}" placeholder="226010" inputmode="numeric"')+'<label>'+tr("Medicine","दवा")+'<select name="product">'+options()+'</select></label><label>'+tr("Tablets needed","गोलियों की संख्या")+'<input name="units" type="number" min="1" max="999" value="10" required></label><button type="button" id="geo">'+tr("Use my location for distance","दूरी के लिए मेरा स्थान लें")+'</button><button class="primary">'+tr("Check stock","स्टॉक देखें")+'</button></form>';
  const finder=$("finder"), extra=document.createElement("div"), add=document.createElement("button");
  extra.className="stack";add.type="button";add.textContent=tr("Add another medicine","एक और दवा जोड़ें");
  $("geo").before(extra,add);
  add.onclick=()=>{
    if(extra.children.length>=catalog.length-1)return;
    const row=document.createElement("div");row.className="row";
    row.innerHTML='<label>'+tr("Medicine","दवा")+'<select>'+options()+'</select></label><label>'+tr("Tablets needed","गोलियों की संख्या")+'<input type="number" min="1" max="999" value="10" required></label><button type="button">×</button>';
    const used=new Set([finder.elements.product.value,...Array.from(extra.querySelectorAll("select"),s=>s.value)]);
    row.querySelector("select").value=String(catalog.find(c=>!used.has(String(c.id)))?.id??0);
    row.querySelector("button").onclick=()=>row.remove();extra.append(row);
  };
  $("geo").onclick=()=>{
    if(!navigator.geolocation){notice(tr("Use the PIN search.","पिन कोड से खोजें।"));return;}
    navigator.geolocation.getCurrentPosition(p=>{coords={latitude:p.coords.latitude,longitude:p.coords.longitude};notice(tr("Location ready. Check stock to see straight-line distances.","स्थान मिल गया। दूरी देखने के लिए स्टॉक जाँचें।"));},()=>notice(tr("PIN search is available.","पिन कोड से खोजें।")),{timeout:8000});
  };
  $("finder").onsubmit=async e=>{
    e.preventDefault();
    $("results").replaceChildren();notice("");
    const params=new URLSearchParams(new FormData(e.target));
    if(extra.children.length){
      const items=[{product:Number(params.get("product")),units:Number(params.get("units"))},...Array.from(extra.children,r=>({product:Number(r.querySelector("select").value),units:Number(r.querySelector("input").value)}))];
      const plans=await request("trip",{pin:params.get("pin"),items});
      notice(plans.fewest?"":tr("No complete recently confirmed basket in this PIN. Try a single medicine to see partial stock.","इस पिन में पूरे पर्चे का ताज़ा स्टॉक नहीं मिला। एक दवा से खोजें।"));
      $("results").innerHTML=Object.entries(plans).filter(([,p])=>p).map(([key,p])=>'<article class="store stack"><h2>'+(key==="fewest"?tr("Fewest stops","सबसे कम दुकानें"):tr("Lowest total","सबसे कम कीमत"))+' · '+rupees(p.amount)+'</h2>'+p.stops.map(s=>'<section><h3>'+text(s.name)+'</h3><p>'+text(s.address)+'</p>'+s.lines.map(l=>'<p>'+text(medicine(catalog[l.product]))+' · '+l.packs+' × '+l.pack+' · '+rupees(l.amount)+' · '+new Date(l.observed*1000).toLocaleString(hi?"hi-IN":"en-IN")+'</p>').join("")+'<div class="tools"><a class="action" href="tel:'+text(s.phone)+'">'+tr("Call","फ़ोन")+'</a><a class="action" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&destination='+s.latitude+','+s.longitude+'">'+tr("Directions","दिशा देखें")+'</a></div></section>').join("")+'</article>').join("");
      return;
    }
    if(coords)for(const [key,value] of Object.entries(coords))params.set(key,value);
    const rows=await request("nearby?"+params);
    notice(rows.length?"":tr("No participating pharmacy in this PIN yet. Check the official Kendra directory.","इस पिन में अभी सहभागी दुकान नहीं है। आधिकारिक केंद्र सूची देखें।"));
    const statuses={unknown:tr("Stock unreported","स्टॉक की रिपोर्ट नहीं"),insufficient:tr("Insufficient quantity","मात्रा अपर्याप्त"),stale:tr("Report expired","रिपोर्ट पुरानी है"),confirmed:tr("Reported available","उपलब्धता की रिपोर्ट")};
    $("results").innerHTML=rows.map(r=>'<article class="store stack"><div class="between"><h2>'+text(r.name)+'</h2><span class="pill">'+statuses[r.status]+'</span></div><p>'+text(r.address)+(r.km===undefined?"":" · "+r.km+" km")+'</p>'+(r.total===null?"":'<p class="total">'+rupees(r.total)+'</p><small>'+r.needed+' × '+r.pack+' '+tr("tablets","गोलियाँ")+' · '+rupees(r.price)+' / '+tr("pack","पैक")+'</small>')+(r.observed?'<p>'+tr("Shop report","दुकान की रिपोर्ट")+' · '+new Date(r.observed*1000).toLocaleString(hi?"hi-IN":"en-IN")+'</p>':'')+'<div class="tools"><a class="action" href="tel:'+text(r.phone)+'">'+tr("Call pharmacy","फ़ोन करें")+'</a><a class="action" rel="noopener noreferrer" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination='+r.latitude+','+r.longitude+'">'+tr("Directions","दिशा देखें")+' ↗</a></div></article>').join("")+'<p><a href="https://janaushadhi.gov.in/locate-kendra" rel="noopener noreferrer" target="_blank">'+tr("Official Kendra directory","आधिकारिक केंद्र सूची")+' ↗</a></p>';
  };
}
const columns="product_id,tablets_per_pack,packs_available,pack_price_inr";
function operator(){
  $("content").innerHTML='<form id="profile" class="panel partnerForm">'+field("name",tr("Pharmacy name","दुकान का नाम"))+field("address",tr("Public address","सार्वजनिक पता"))+field("pin",tr("PIN code","पिन कोड"),"text",'pattern="[1-9][0-9]{5}"')+field("phone",tr("Public mobile (+91…)","सार्वजनिक मोबाइल (+91…)"),"tel")+field("latitude",tr("Latitude","अक्षांश"),"number",'min="-90" max="90" step="any"')+field("longitude",tr("Longitude","देशांतर"),"number",'min="-180" max="180" step="any"')+'<label><input type="checkbox" name="consent" '+(profile.active?"checked":"")+'>'+tr("List this shop, contact details and stock publicly","दुकान, संपर्क और स्टॉक सार्वजनिक करें")+'</label><button>'+tr("Save listing","विवरण सहेजें")+'</button></form><form id="inventory" class="panel partnerForm"><h2>'+tr("Stock observation","स्टॉक रिपोर्ट")+'</h2><label>'+tr("Medicine","दवा")+'<select name="product">'+options()+'</select></label>'+field("pack",tr("Tablets per pack","प्रति पैक गोलियाँ"),"number",'min="1" max="999"')+field("packs",tr("Packs available (0 if sold out)","उपलब्ध पैक (खत्म होने पर 0)"),"number",'min="0" max="100000"')+field("price",tr("Price per pack in rupees","प्रति पैक कीमत"),"number",'min=".01" step=".01"')+'<button class="primary">'+tr("Confirm current stock","वर्तमान स्टॉक की पुष्टि करें")+'</button></form><section class="panel stack"><h2>'+tr("Bulk stock update","एक साथ स्टॉक भरें")+'</h2><p>'+text(columns)+'</p><small>'+catalog.map(c=>c.id+' = '+text(medicine(c))).join(" · ")+'</small><input type="file" id="file" accept=".csv"><button id="upload">'+tr("Confirm CSV observations","CSV रिकॉर्ड की पुष्टि करें")+'</button></section>';
  $("profile").onsubmit=async e=>{
    e.preventDefault();const d=Object.fromEntries(new FormData(e.target));d.opted_in=e.target.consent.checked;
    await request("profile",d);profile=await request("account");notice(tr("Listing saved.","दुकान का विवरण सहेजा गया।"));
  };
  function displayInventory(){
    $("results").innerHTML=profile.inventory.length?'<article class="store"><h2>'+tr("Your latest observations","आपके नवीनतम रिकॉर्ड")+'</h2>'+profile.inventory.map(r=>'<div class="entry"><span>'+text(medicine(catalog[r.product]))+'<small>'+new Date(r.observed*1000).toLocaleString(hi?"hi-IN":"en-IN")+'</small></span><b>'+r.packs+' × '+r.pack+' · '+rupees(r.price)+' / '+tr("pack","पैक")+'</b></div>').join("")+'</article>':"";
  }
  displayInventory();
  async function upload(csv){const data=await request("inventory",{csv_text:csv,revision});profile=await request("account");revision=profile.revision;displayInventory();notice(tr("Stock observations saved","स्टॉक रिकॉर्ड सहेजे गए")+" · "+data.saved);}
  $("inventory").onsubmit=async e=>{e.preventDefault();const d=new FormData(e.target);await upload(columns+"\n"+["product","pack","packs","price"].map(k=>d.get(k)).join(","));};
  $("upload").onclick=async()=>{const f=$("file").files[0];if(!f||f.size>32000){notice(tr("Select a CSV under 32 KB.","32 KB से छोटी CSV चुनें।"));return;}await upload(await f.text());};
}
$("language").onclick=()=>{hi=!hi;localStorage.lang=hi?"hi":"en";render();};
window.addEventListener("unhandledrejection",e=>notice(e.reason?.message||tr("Try again.","फिर कोशिश करें।")));
async function init(){catalog=await (await fetch("/api/catalog")).json();if(token){profile=await request("account");revision=profile.revision;}render();}
init();
