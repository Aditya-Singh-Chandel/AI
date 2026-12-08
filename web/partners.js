const $=id=>document.getElementById(id);
let hi=localStorage.lang==="hi", revision=0, catalog=[], profile, coords=null;
let finderState=null;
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
  $("publicLink").textContent=tr("Citizen medicine finder","नागरिक दवा खोज");
  $("area").textContent=tr("Uttar Pradesh / Pharmacy network","उत्तर प्रदेश / दवा दुकानें");
  $("title").textContent=token?tr("Pharmacy inventory desk","दवा दुकान स्टॉक डेस्क"):tr("Find partner stock","सहभागी दुकानों में दवा खोजें");
  $("intro").textContent=token?tr("Publish your shop details and confirm the stock on your shelf.","दुकान का विवरण प्रकाशित करें और उपलब्ध स्टॉक की पुष्टि करें।"):tr("Search participating pharmacies by PIN code. Prices and availability come from each shop's latest report.","पिन कोड से सहभागी दुकानें खोजें। कीमत और उपलब्धता दुकान की नवीनतम रिपोर्ट से आती है।");
  window.unmountTrip($("publicCentres"));$("results").replaceChildren();notice("");
  if(token)operator();else citizen();
}
function selectedItems(finder){
  return Array.from(finder.querySelectorAll("select"),(select,i)=>({
    product:Number(select.value), units:finder.querySelectorAll('input[type="number"]')[i].value
  }));
}
function rememberFinder(){
  const finder=$("finder");
  return finder ? {pin:finder.elements.pin.value, items:selectedItems(finder), searched:$("results").children.length>0} : null;
}
function citizen(){
  $("content").innerHTML='<form id="finder" class="panel partnerForm">'+field("pin",tr("Area PIN","पिन कोड"),"text",'pattern="[1-9][0-9]{5}" placeholder="226010" inputmode="numeric"')+'<label>'+tr("Medicine","दवा")+'<select name="product">'+options()+'</select></label><label>'+tr("Tablets needed","गोलियों की संख्या")+'<input name="units" type="number" min="1" max="999" value="10" required></label><button type="button" id="geo">'+tr("Use my location for distance","दूरी के लिए मेरा स्थान लें")+'</button><button class="primary">'+tr("Check stock","स्टॉक देखें")+'</button></form>';
  const finder=$("finder"), extra=document.createElement("div"), add=document.createElement("button");
  extra.className="stack";add.type="button";add.textContent=tr("Add another medicine","एक और दवा जोड़ें");
  $("geo").before(extra,add);
  const all=document.createElement("a");all.href="/";all.textContent=tr("Find any other medicine by name","कोई दूसरी दवा नाम से खोजें");finder.prepend(all);
  const counter=document.createElement("button");
  counter.type="button";
  counter.textContent=tr("Compare a public counter pickup","सरकारी केंद्र से दवा लेने की तुलना करें");
  finder.append(counter);
  counter.onclick=()=>{
    if(!finder.reportValidity())return;
    const lines=selectedItems(finder).map(item=>({...item, units:Number(item.units)}));
    if(new Set(lines.map(l=>l.product)).size !== lines.length){notice(tr("Combine duplicate medicines.","एक ही दवा की मात्राएँ जोड़ें।"));return;}
    history.replaceState({...history.state, partnerFinder:rememberFinder()},"");
    sessionStorage.setItem("counterHandoff",JSON.stringify({pin:finder.elements.pin.value,lines}));
    location.assign("/counter.html");
  };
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
  let searchVersion=0;
  function clearResults(){
    searchVersion++;
    window.unmountTrip($("publicCentres"));$("results").replaceChildren();
    notice("");
  }
  finder.addEventListener("input",clearResults);
  extra.addEventListener("click",clearResults);
  add.addEventListener("click",clearResults);
  $("finder").onsubmit=async e=>{
    e.preventDefault();
    window.unmountTrip($("publicCentres"));$("results").replaceChildren();notice("");
    const search=++searchVersion;
    const current=()=>finder.isConnected && search===searchVersion;
    const params=new URLSearchParams(new FormData(e.target));
    window.renderDirectory($("publicCentres"),params.get("pin"),hi,selectedItems(finder).map(l=>medicine(catalog[l.product])+" × "+l.units));
    if(extra.children.length){
      const items=selectedItems(finder).map(item=>({...item, units:Number(item.units)}));
      const plans=await request("trip",{pin:params.get("pin"),items,include_call_list:true});
      if(!current())return;
      if(!plans.fewest){
        notice(tr("No complete recently confirmed basket in this PIN.","इस पिन में पूरे पर्चे का ताज़ा स्टॉक पुष्ट नहीं है।"));
        showCallList(plans.calls);
        return;
      }
      $("results").innerHTML=Object.entries(plans).filter(([,p])=>p).map(([key,p])=>'<article class="store stack"><h2>'+(key==="fewest"?tr("Fewest stops","सबसे कम दुकानें"):tr("Lowest total","सबसे कम कीमत"))+' · '+rupees(p.amount)+'</h2>'+p.stops.map(s=>'<section><h3>'+text(s.name)+'</h3><p>'+text(s.address)+'</p>'+s.lines.map(l=>'<p>'+text(medicine(catalog[l.product]))+' · '+l.packs+' × '+l.pack+' · '+rupees(l.amount)+' · '+new Date(l.observed*1000).toLocaleString(hi?"hi-IN":"en-IN")+'</p>').join("")+'<div class="tools"><a class="action" href="tel:'+text(s.phone)+'">'+tr("Call","फ़ोन")+'</a><a class="action" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&destination='+s.latitude+','+s.longitude+'">'+tr("Directions","दिशा देखें")+'</a></div></section>').join("")+'</article>').join("");
      return;
    }
    if(coords)for(const [key,value] of Object.entries(coords))params.set(key,value);
    const rows=await request("nearby?"+params);
    if(!current())return;
    notice(rows.length?"":tr("No participating pharmacy in this PIN yet. Check the official Kendra directory.","इस पिन में अभी सहभागी दुकान नहीं है। आधिकारिक केंद्र सूची देखें।"));
    const statuses={unknown:tr("Stock unreported","स्टॉक की रिपोर्ट नहीं"),insufficient:tr("Insufficient quantity","मात्रा अपर्याप्त"),stale:tr("Report expired","रिपोर्ट पुरानी है"),confirmed:tr("Reported available","उपलब्धता की रिपोर्ट")};
    $("results").innerHTML=rows.map(r=>'<article class="store stack"><div class="between"><h2>'+text(r.name)+'</h2><span class="pill">'+statuses[r.status]+'</span></div><p>'+text(r.address)+(r.km===undefined?"":" · "+r.km+" km")+'</p>'+(r.total===null?"":'<p class="total">'+rupees(r.total)+'</p><small>'+r.needed+' × '+r.pack+' '+tr("tablets","गोलियाँ")+' · '+rupees(r.price)+' / '+tr("pack","पैक")+'</small>')+(r.observed?'<p>'+tr("Shop report","दुकान की रिपोर्ट")+' · '+new Date(r.observed*1000).toLocaleString(hi?"hi-IN":"en-IN")+'</p>':'')+'<div class="tools"><a class="action" href="tel:'+text(r.phone)+'">'+tr("Call pharmacy","फ़ोन करें")+'</a><a class="action" rel="noopener noreferrer" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination='+r.latitude+','+r.longitude+'">'+tr("Directions","दिशा देखें")+' ↗</a></div></article>').join("")+'<p><a href="https://janaushadhi.gov.in/locate-kendra" rel="noopener noreferrer" target="_blank">'+tr("Official Kendra directory","आधिकारिक केंद्र सूची")+' ↗</a></p>';
  };
  if(finderState){
    finder.elements.pin.value=finderState.pin;
    finderState.items.forEach((item,i)=>{
      if(i)add.click();
      finder.querySelectorAll("select")[i].value=String(item.product);
      finder.querySelectorAll('input[type="number"]')[i].value=item.units;
    });
    if(finderState.searched)finder.requestSubmit();
    finderState=null;
  }
}
function showCallList(calls){
  const labels={confirmed:tr("Quantity reported available","मात्रा उपलब्ध बताई गई"),unknown:tr("Ask about unreported stock","स्टॉक की जानकारी पूछें"),
    stale:tr("Ask for a fresh count","ताज़ा संख्या पूछें"),insufficient:tr("Reported quantity is short","बताई गई मात्रा कम है")};
  const lead=tr("Call before travelling","निकलने से पहले फ़ोन करें");
  const help=calls.length?tr("Shops with more confirmed lines appear first. Ask about the other lines and the whole-pack price.","जिन दुकानों में अधिक दवाएँ पुष्ट हैं वे पहले दिखती हैं। बाकी दवाओं और पूरे पैक की कीमत पूछें।"):tr("No participating shop is listed here. The official directory can help you find a Kendra to contact.","यहाँ कोई सहभागी दुकान सूचीबद्ध नहीं है। आधिकारिक निर्देशिका में संपर्क के लिए केंद्र खोजें।");
  $("results").innerHTML='<section class="panel stack"><h2>'+lead+'</h2><p>'+help+'</p>'+calls.map(s=>'<article class="store stack"><div class="between"><h3>'+text(s.name)+'</h3><b>'+s.confirmed+' / '+s.lines.length+' '+tr("lines confirmed","दवाएँ पुष्ट")+'</b></div><p>'+text(s.address)+'</p>'+s.lines.map(l=>'<div class="entry"><span>'+text(medicine(catalog[l.product]))+' × '+l.units+'</span><b>'+labels[l.status]+'</b></div>').join("")+'<a class="action" href="tel:'+text(s.phone)+'">'+tr("Call pharmacy","दुकान को फ़ोन करें")+'</a></article>').join("")+'<a href="https://janaushadhi.gov.in/locate-kendra" target="_blank" rel="noreferrer">'+tr("Official Kendra directory","आधिकारिक केंद्र सूची")+' ↗</a></section>';
}
const columns="product_id,tablets_per_pack,packs_available,pack_price_inr";
function operator(){
  $("content").innerHTML='<form id="profile" class="panel partnerForm">'+field("name",tr("Pharmacy name","दुकान का नाम"))+field("address",tr("Public address","सार्वजनिक पता"))+field("pin",tr("PIN code","पिन कोड"),"text",'pattern="[1-9][0-9]{5}"')+field("phone",tr("Public mobile (+91…)","सार्वजनिक मोबाइल (+91…)"),"tel")+field("latitude",tr("Latitude","अक्षांश"),"number",'min="-90" max="90" step="any"')+field("longitude",tr("Longitude","देशांतर"),"number",'min="-180" max="180" step="any"')+'<label><input type="checkbox" name="consent" '+(profile.active?"checked":"")+'>'+tr("List this shop, contact details and stock publicly","दुकान, संपर्क और स्टॉक सार्वजनिक करें")+'</label><button>'+tr("Save listing","विवरण सहेजें")+'</button></form><form id="inventory" class="panel partnerForm"><h2>'+tr("Stock observation","स्टॉक रिपोर्ट")+'</h2><label>'+tr("Medicine","दवा")+'<select name="product">'+options()+'</select></label>'+field("pack",tr("Tablets per pack","प्रति पैक गोलियाँ"),"number",'min="1" max="999"')+field("packs",tr("Packs available (0 if sold out)","उपलब्ध पैक (खत्म होने पर 0)"),"number",'min="0" max="100000"')+field("price",tr("Price per pack in rupees","प्रति पैक कीमत"),"number",'min=".01" step=".01"')+'<button class="primary">'+tr("Confirm current stock","वर्तमान स्टॉक की पुष्टि करें")+'</button></form><section class="panel stack"><h2>'+tr("Bulk stock update","एक साथ स्टॉक भरें")+'</h2><p>'+text(columns)+'</p><small>'+catalog.map(c=>c.id+' = '+text(medicine(c))).join(" · ")+'</small><input type="file" id="file" accept=".csv"><button id="upload">'+tr("Confirm CSV observations","CSV रिकॉर्ड की पुष्टि करें")+'</button></section>';
  const listing=$("profile"), settings=document.createElement("div");
  settings.innerHTML=field("discount",tr("Standard discount on reported prices (%)","दर्ज कीमतों पर दुकान की छूट (%)"),"number",'min="0" max="99"')+'<label>'+tr("Facility type","संस्थान का प्रकार")+'<select name="facility_kind">'+["Private","Jan Aushadhi","PHC","CHC","DH"].map(k=>'<option '+(profile.facility_kind===k?"selected":"")+'>'+k+'</option>').join("")+'</select></label><label><input type="checkbox" name="whatsapp" '+(profile.whatsapp?"checked":"")+'>'+tr("Receive stock checks on this business WhatsApp number","इस व्यावसायिक WhatsApp नंबर पर स्टॉक अनुरोध लें")+'</label>';
  const districtLabel=document.createElement("label"),district=document.createElement("select");
  districtLabel.textContent=tr("UP district","उत्तर प्रदेश का ज़िला");district.name="district";
  district.add(new Option(tr("Use PIN district","पिन से ज़िला चुनें"),""));districtLabel.append(district);settings.append(districtLabel);
  const tehsilLabel=document.createElement("label"),tehsil=document.createElement("input");
  tehsilLabel.textContent=tr("Tehsil (optional)","तहसील (वैकल्पिक)");tehsil.name="tehsil";tehsil.maxLength=80;tehsil.value=profile.tehsil||"";
  tehsilLabel.append(tehsil);settings.append(tehsilLabel);
  if(profile.district)district.add(new Option(profile.district,profile.district,true,true));
  fetch("/citizen-api/districts").then(r=>r.json()).then(names=>{for(const name of names)if(name!==profile.district)district.add(new Option(name,name));}).catch(()=>{});
  listing.insertBefore(settings,listing.querySelector("button"));
  const packForm=document.createElement("form");
  packForm.className="panel partnerForm";
  packForm.innerHTML='<h2>'+tr("Publish a catalogue pack","सूची के पैक का स्टॉक भरें")+'</h2><label>'+tr("Find the exact product","सही उत्पाद खोजें")+'<input name="query" type="search"></label><label>'+tr("Catalogue pack","सूची का पैक")+'<select name="code" required></select></label><label>'+tr("Packs on shelf","उपलब्ध पैक")+'<input name="packs" type="number" min="0" max="100000" required></label><label>'+tr("Rupees per pack","प्रति पैक रुपये")+'<input name="price" type="number" min=".01" max="100000" step=".01" required></label><button>'+tr("Publish observation","स्टॉक प्रकाशित करें")+'</button>';
  $("inventory").after(packForm);
  const priceLimits=new Map();
  fetch("/citizen-api/packs").then(r=>r.json()).then(({products})=>{
    products.forEach(p=>priceLimits.set(p.code,p.mrp));
    let version=0, timer;
    function choices(){
      const seq=++version;
      clearTimeout(timer);
      const query=packForm.elements.query.value.trim();
      const terms=query.toLowerCase().split(/\s+/);
      const select=packForm.elements.code;
      select.replaceChildren(new Option(tr("Select a pack","पैक चुनें"),""));
      if(!query)return;
      for(const p of products.filter(p=>terms.every(w=>(p.code+" "+p.name).toLowerCase().includes(w))).slice(0,40)){
        select.add(new Option(p.name+" · "+p.pack+" · #"+p.code,p.code));
      }
      timer=setTimeout(async()=>{
        try{
          const r=await fetch("/citizen-api/references?"+new URLSearchParams({q:query}));
          if(!r.ok)throw Error();
          const {matches}=await r.json();
          if(seq!==version)return;
          for(const p of matches.filter(p=>p.reference.startsWith("in:")&&p.pack)){
            select.add(new Option([p.name,p.composition,p.pack,p.maker].filter(Boolean).join(" · "),p.reference));
          }
        }catch{if(seq===version)notice(tr("Brand search unavailable.","ब्रांड खोज उपलब्ध नहीं है।"));}
      },200);
    }
    choices();packForm.elements.query.oninput=choices;
  }).catch(()=>notice(tr("Catalogue unavailable. Reload to retry.","सूची नहीं मिली। फिर लोड करें।")));
  packForm.onsubmit=async e=>{
    e.preventDefault();
    const {code,packs,price}=Object.fromEntries(new FormData(packForm));
    const mrp=priceLimits.get(code);
    if(mrp&&Number(price)*100>mrp&&!window.confirm(tr("Above the published PMBI MRP. Verify the printed pack and decimal before recording this observation.","प्रकाशित पीएमबीआई एमआरपी से अधिक। रिकॉर्ड करने से पहले पैक और दशमलव जाँचें।")+" "+rupees(mrp)))return;
    const r=await fetch("/citizen-api/stock",{method:"POST",headers:{"Content-Type":"application/json","X-Partner":token},
      body:JSON.stringify({...((code.includes(":"))?{reference:code}:{code}),packs:Number(packs),price:Math.round(Number(price)*100),revision})});
    if(!r.ok){const problem=await r.json();notice(typeof problem.detail==="string"?problem.detail:tr("Could not publish. Reopen the desk and check the listing.","प्रकाशित नहीं हुआ। डेस्क फिर खोलकर दुकान की जाँच करें।"));return;}
    revision=(await r.json()).revision;profile=await request("account");displayInventory();notice(tr("Catalogue pack published. Citizens can check it by PIN.","पैक प्रकाशित हुआ। नागरिक पिन कोड से इसकी जाँच कर सकते हैं।"));
  };
  $("profile").onsubmit=async e=>{
    e.preventDefault();const d=Object.fromEntries(new FormData(e.target));d.opted_in=e.target.consent.checked;d.whatsapp=e.target.whatsapp.checked;
    await request("profile",d);profile=await request("account");notice(tr("Listing saved.","दुकान का विवरण सहेजा गया।"));
  };
  function displayInventory(){
    const all=[...profile.inventory.map(r=>({...r,title:medicine(catalog[r.product])})),...(profile.catalogue_stock||[]).map(r=>({...r,title:r.name+" · "+r.code}))];
    $("results").innerHTML=all.length?'<article class="store"><h2>'+tr("Your latest observations","आपके नवीनतम रिकॉर्ड")+'</h2>'+all.map(r=>'<div class="entry"><span>'+text(r.title)+'<small>'+new Date(r.observed*1000).toLocaleString(hi?"hi-IN":"en-IN")+'</small></span><b>'+r.packs+' × '+(r.pack||tr('catalogue pack','सूची पैक'))+' · '+rupees(r.price)+' / '+tr("pack","पैक")+'</b></div>').join("")+'</article>':"";
  }
  displayInventory();
  mountPartnerTools({token,tr,request,notice,revision:()=>revision,refresh:async()=>{profile=await request("account");revision=profile.revision;displayInventory();}});
  async function upload(csv){const data=await request("inventory",{csv_text:csv,revision});profile=await request("account");revision=profile.revision;displayInventory();notice(tr("Stock observations saved","स्टॉक रिकॉर्ड सहेजे गए")+" · "+data.saved);}
  $("inventory").onsubmit=async e=>{e.preventDefault();const d=new FormData(e.target);await upload(columns+"\n"+["product","pack","packs","price"].map(k=>d.get(k)).join(","));};
  $("upload").onclick=async()=>{const f=$("file").files[0];if(!f||f.size>32000){notice(tr("Select a CSV under 32 KB.","32 KB से छोटी CSV चुनें।"));return;}await upload(await f.text());};
}
$("language").onclick=()=>{finderState=rememberFinder();hi=!hi;localStorage.lang=hi?"hi":"en";render();};
window.addEventListener("unhandledrejection",e=>notice(e.reason?.message||tr("Try again.","फिर कोशिश करें।")));
async function init(){finderState=history.state?.partnerFinder;catalog=await (await fetch("/api/catalog")).json();if(token){profile=await request("account");revision=profile.revision;}render();}
init();
