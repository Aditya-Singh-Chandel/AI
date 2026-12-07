const $ = id => document.getElementById(id);
let hindi = localStorage.lang === "hi", catalog = [], lines = [], room, token, events, lastQuote, revision = 0;
const deskMode = location.pathname === "/desk.html" || new URLSearchParams(location.search).has("desk");
const t = (en, hi) => hindi ? hi : en;
const money = p => "₹" + (p / 100).toLocaleString("en-IN");
const esc = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const shops = ["Gomti Care","Neighbourhood Kendra","Vikas Pharmacy"];
const nameOf = i => (hindi ? catalog[i].hi + (i === 4 ? " (SR)" : "") : catalog[i].name) + " " + catalog[i].strength;
const modal = html => { $("modal").innerHTML = html; if (!$("dialog").open) $("dialog").showModal(); };
function notify(msg){$("toast").textContent = msg; $("toast").hidden = false; clearTimeout(notify.timer); notify.timer=setTimeout(()=>$("toast").hidden=true,4500);}
async function api(path, body, headers={}) {
  const res=await fetch(path,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...headers},body:body===undefined?undefined:JSON.stringify(body)});
  if(!res.ok) throw Error(t("Request failed. Please retry.","अनुरोध विफल। फिर कोशिश करें।"));
  return res.json();
}
function chrome(){
  document.documentElement.lang=hindi?"hi":"en";
  $("home").textContent=t("Medicine finder","दवा खोजें"); $("schemes").textContent=t("Public programmes","सरकारी योजनाएँ");
  $("language").textContent=hindi?"English":"हिन्दी"; $("foot").textContent=t("Rehearsal • Fictional pharmacies, stock and prices","डेमो • काल्पनिक दुकानें, स्टॉक और कीमतें");
}
function home(){
  unmountTrip(document.querySelector("#results .trip"));
  $("main").innerHTML='<section class="hero"><div><div class="eyebrow">'+t("Lucknow / Medicine finder","लखनऊ / दवा खोजें")+'</div><h1>'+t("Find your medicines nearby.","आस-पास अपनी दवाएँ खोजें।")+'</h1><p>'+t("Compare the price of your whole prescription and check pharmacy stock before you travel.","पूरे पर्चे की कीमत की तुलना करें और निकलने से पहले दुकान का स्टॉक जाँचें।")+'</p></div><div class="sheet"><div class="row"><b>℞</b><small>'+t("Sample prescription","नमूना पर्चा")+'</small></div><p>'+nameOf(0)+' <small>× 15</small></p><p>'+nameOf(1)+' <small>× 10</small></p><button id="sample">'+t("Try this prescription →","यह पर्चा आज़माएँ →")+'</button></div></section>'+
  '<div class="workspace"><section class="panel"><h2>'+t("Find a medicine","दवा खोजें")+'</h2><label><input class="search" id="search" placeholder="'+t("Search, e.g. Paracetamol","खोजें, जैसे पैरासिटामोल")+'"></label><div id="matches"></div><div class="tools"><button id="scan">'+t("Scan prescription","पर्चा स्कैन करें")+'</button><button id="voice">'+t("Speak in Hindi","हिंदी में बोलें")+'</button><button id="strip">'+t("Check a strip","स्ट्रिप जाँचें")+'</button></div></section><section class="panel"><div class="between"><h2>'+t("Your prescription","आपका पर्चा")+'</h2><span>℞</span></div><div id="basket"></div></section></div><section class="results" id="results" aria-live="polite"></section><div class="tools op"><a class="action" id="desk" target="_blank" rel="noopener">'+t("Open demo chemist desk ↗","डेमो केमिस्ट डेस्क खोलें ↗")+'</a><button id="report">'+t("Pilot stock report","पायलट स्टॉक रिपोर्ट")+'</button></div>';
  const partnerLink=document.createElement("a");
  partnerLink.className="action";partnerLink.href="/partners.html";
  partnerLink.textContent=t("Find participating pharmacies","सहभागी दवा दुकानें खोजें");
  $("main").querySelector(".op").append(partnerLink);
  const walkthrough=document.createElement("a");
  walkthrough.className="action";walkthrough.href="/judge.html";
  walkthrough.textContent=t("Start the live walkthrough →","लाइव डेमो शुरू करें →");
  $("main").querySelector(".hero p").after(walkthrough);
  $("desk").href="/?desk#"+room+"."+token;
  $("sample").onclick=()=>{lines=[{product:0,units:15},{product:1,units:10}];changed();compare(true);};
  $("search").oninput=matches; $("voice").onclick=voice; $("scan").onclick=()=>photo(false); $("strip").onclick=()=>photo(true);
  $("report").onclick=report; matches(); basket(); if(lastQuote) renderQuote();
}
function matches(){
  const query=$("search").value.trim().toLowerCase();
  if(query.startsWith("calpol")){
    const known=/^calpol (500|650)(?: mg)?(?: tablets?)?$/.exec(query);
    $("matches").innerHTML='<p class="sub">'+(known?t("Check that the pack says standard paracetamol tablets. Strength, release type and dosage form must agree.","जाँचें कि पैक पर सामान्य पैरासिटामोल गोली लिखी है। मात्रा, रिलीज़ प्रकार और दवा का रूप मिलना चाहिए।"):t("Read the full name, strength, release type and form on the pack. The Calpol family includes several formulations.","पैक पर पूरा नाम, मात्रा, रिलीज़ प्रकार और रूप पढ़ें। कैलपोल के कई प्रकार हैं।"))+' <a target="_blank" rel="noopener" href="https://india-pharma.gsk.com/media/3g4mchgd/calpol-tablets-oral-suspension-and-paediatric-drops.pdf#page=1">GSK §2 ↗</a></p>';
    if(known){
      const button=document.createElement("button");
      button.textContent=t("Find the standard tablet","सामान्य गोली खोजें")+" · "+known[1]+" mg";
      button.onclick=()=>{$("search").value="Paracetamol "+known[1]+" mg";matches();};
      $("matches").append(button);
    }
    return;
  }
  const found=catalog.filter(c=>(c.name+" "+c.strength+" "+c.hi).toLowerCase().includes(query));
  $("matches").innerHTML=(query?found:found.slice(0,2)).map(c=>'<div class="entry"><span>'+nameOf(c.id)+'<small> · '+t("tablet","गोली")+'</small></span><button data-add="'+c.id+'">'+t("Add","जोड़ें")+' +</button></div>').join("") || '<p class="sub">'+t("No pilot catalogue match. Check the printed name and strength.","पायलट सूची में मिलान नहीं। नाम और मात्रा जाँचें।")+'</p>';
  $("matches").querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{
    const product=Number(b.dataset.add);if(lines.some(l=>l.product===product)){notify(t("Already in prescription","पहले से पर्चे में है"));return;}
    lines.push({product,units:1});changed();
  });
}
function changed(){unmountTrip(document.querySelector("#results .trip"));revision++;lastQuote=null;$("results").innerHTML="";basket();}
function basket(){
  $("basket").innerHTML=(lines.length?lines.map(l=>'<div class="entry"><span>'+nameOf(l.product)+'</span><div class="row"><input aria-label="'+t("Units of ","इकाइयाँ ")+nameOf(l.product)+'" type="number" min="1" max="999" value="'+l.units+'" data-qty="'+l.product+'"><button aria-label="'+t("Remove ","हटाएँ ")+nameOf(l.product)+'" data-remove="'+l.product+'">×</button></div></div>').join(""):'<p class="sub">'+t("Add each medicine and the number of tablets you need.","हर दवा जोड़ें और गोलियों की संख्या भरें।")+'</p>')+'<button class="primary full" id="compare" '+(lines.length?"":"disabled")+'>'+t("Compare pharmacies →","दुकानों की तुलना करें →")+'</button>';
  $("basket").querySelectorAll("[data-qty]").forEach(el=>el.onchange=()=>{const qty=Number(el.value);if(!Number.isInteger(qty)||qty<1||qty>999){basket();return;}lines.find(l=>l.product===Number(el.dataset.qty)).units=qty;changed();});
  $("basket").querySelectorAll("[data-remove]").forEach(el=>el.onclick=()=>{lines=lines.filter(l=>l.product!==Number(el.dataset.remove));changed();});
  $("compare").onclick=()=>compare(true);
}
async function compare(scroll=false){
  if(!lines.length)return;
  const version=revision; const value=await api("/api/"+room+"/quote",{lines});
  if(version!==revision)return;
  lastQuote=value;renderQuote();if(scroll)$("results").scrollIntoView({behavior:"smooth"});
}
let preference="fewest";
const travelSettings={extra:0,budget:null};
function renderQuote(){
  unmountTrip(document.querySelector("#results .trip"));
  const plan=lastQuote[preference];
  $("results").innerHTML='<div class="between"><div><p class="eyebrow">'+t("Gomti Nagar · Demo inventory","गोमती नगर · डेमो स्टॉक")+'</p><h2>'+t("Your pharmacy options","आपकी दवा दुकानों के विकल्प")+'</h2></div><select id="sort" aria-label="Sort"><option value="fewest">'+t("Fewest stops","सबसे कम दुकानें")+'</option><option value="cheapest">'+t("Lowest total","सबसे कम कीमत")+'</option></select></div>'+
  (plan?'<div class="summary"><div class="between"><div><h3>'+plan.stops.map(s=>shops[s]).join(" + ")+'</h3><small>'+plan.stops.length+' '+t("stop(s) · Whole prescription","दुकान · पूरा पर्चा")+'</small></div><strong class="total">'+money(plan.total)+'</strong></div>'+lines.map((l,i)=>'<div class="entry">'+nameOf(l.product)+' × '+l.units+' <b>'+shops[plan.allocation[i]]+'</b></div>').join("")+'</div>':'<p class="summary">'+t("No complete confirmed basket.","पूरे पर्चे का स्टॉक पुष्ट नहीं है।")+'</p>')+
  lastQuote.stores.map(s=>'<article class="store"><div class="between"><h3>'+s.name+'</h3><span class="pill '+(s.complete?"":"warn")+'">'+(s.complete?t("Can fill prescription","पूरा पर्चा उपलब्ध"):t("Needs confirmation","पुष्टि चाहिए"))+'</span></div><p class="status">'+s.km+' '+t("km · illustrative distance","किमी · उदाहरण दूरी")+'</p>'+s.lines.map(l=>'<div class="entry"><span>'+nameOf(l.product)+'<small> · '+l.packs+' × '+l.pack+' '+t("tablets","गोलियाँ")+' · '+money(l.price)+'/'+t("pack","पैक")+'</small><small class="status"> '+(l.status==="stale"?t("Last report expired","पुरानी रिपोर्ट"):l.status==="insufficient"?t("Insufficient stock","अपर्याप्त स्टॉक"):t("Reported","रिपोर्ट"))+' · '+Math.floor(l.age/60)+' '+t("min ago","मिनट पहले")+'</small></span>'+(l.status==="stale"?'<button data-check="'+s.shop+','+l.product+'">'+t("Ask pharmacy","दुकान से पूछें")+'</button>':'<b>'+money(l.amount)+'</b>')+'</div>').join("")+'</article>').join("");
  const trip=document.createElement("section");
  $("results").querySelector(".summary").after(trip);
  renderTrip(trip,lastQuote,hindi,travelSettings);
  const facility=document.createElement("section");facility.id="publicFacility";$("results").append(facility);
  renderEdl(facility,lines.map(l=>catalog[l.product]),hindi);
  $("sort").value=preference;$("sort").onchange=e=>{preference=e.target.value;renderQuote();};
  if(plan){
    const tools=document.createElement("div");tools.className="tools";
    tools.innerHTML='<button id="catalogueLink">'+t("Compare Jan Aushadhi products","जन औषधि उत्पाद देखें")+'</button><button id="listen">'+t("Listen in Hindi","हिंदी में सुनें")+'</button>';
    $("results").querySelector(".summary").append(tools);
    $("catalogueLink").onclick=programmes;
    $("listen").onclick=()=>{
      if(!window.speechSynthesis){notify(t("Speech unavailable on this browser","इस ब्राउज़र में आवाज़ उपलब्ध नहीं"));return;}
      const message=new SpeechSynthesisUtterance("डेमो कीमत "+(plan.total/100)+" रुपये। दुकानें "+plan.stops.length+"। "+plan.stops.map(s=>shops[s]).join(", "));
      message.lang="hi-IN";message.onerror=()=>notify(t("Hindi voice unavailable","हिंदी आवाज़ उपलब्ध नहीं"));speechSynthesis.cancel();speechSynthesis.speak(message);
    };
  }
  $("results").querySelectorAll("[data-check]").forEach(b=>b.onclick=async()=>{
    const [shop,product]=b.dataset.check.split(",").map(Number);
    let headers={};
    if(shop===0 && JSON.parse(sessionStorage.demo||"{}").handset){
      const key=prompt(t("To message the opted-in WhatsApp test handset, enter the rehearsal key. Leave blank for the local desk.","WhatsApp परीक्षण हेतु कुंजी भरें। स्थानीय डेस्क के लिए खाली छोड़ें।"));
      if(key===null)return;
      if(key)headers={"X-Rehearsal-Key":key};
    }
    const result=await api("/api/"+room+"/checks",{shop,product,units:lines.find(l=>l.product===product).units},headers);
    notify(result.channel==="whatsapp"?t("Sent to test handset","परीक्षण फ़ोन पर भेजा गया"):result.delivery_failed?t("WhatsApp unavailable. Request is at the desk.","WhatsApp उपलब्ध नहीं। डेस्क पर अनुरोध है।"):result.sent?t("Request sent to demo chemist desk","डेमो केमिस्ट डेस्क पर अनुरोध भेजा गया"):t("Recently requested. Check the desk.","हाल ही में अनुरोध भेजा गया।"));});
}
function programmes(){
  renderProgrammes($("modal"));
  if (!$("dialog").open) $("dialog").showModal();
}
function renderProgrammes(content){
  content.innerHTML='<h2>'+t("Public programmes","सरकारी योजनाएँ")+'</h2><div class="stack"><h3>Jan Aushadhi · जन औषधि</h3><p>'+t("Look up the generic product, pack size and listed MRP. Ask a pharmacist to review the exact formulation and confirm local stock.","जेनेरिक दवा, पैक और सूची मूल्य देखें। सही दवा और उपलब्धता की पुष्टि फार्मासिस्ट से करें।")+'</p><p><a href="https://janaushadhi.gov.in/product-portfolio/product-view-list" target="_blank" rel="noopener">PMBI · '+t("Official price catalogue","आधिकारिक मूल्य सूची")+' ↗</a></p><p><a href="https://janaushadhi.gov.in/locate-kendra" target="_blank" rel="noopener">'+t("Find an official Kendra","आधिकारिक केंद्र खोजें")+' ↗</a></p></div>'; 
  content.insertAdjacentHTML("beforeend",'<div class="stack"><h3>'+t("Search the official product list","आधिकारिक उत्पाद सूची खोजें")+'</h3><label><input class="search" id="official" placeholder="'+t("Generic name or product code","जेनेरिक नाम या उत्पाद कोड")+'"></label><div id="officialRows"></div><small>'+t("PMBJP catalogue snapshot · 31 Dec 2025. Ask the Kendra for the current pack price and availability.","पीएमबीजेपी सूची · 31 दिसंबर 2025। वर्तमान मूल्य और स्टॉक केंद्र से जाँचें।")+' <a href="https://www.pib.gov.in/PressReleasePage.aspx?PRID=2224371" target="_blank" rel="noopener">PIB ↗</a></small><h3>Ayushman Bharat · PM-JAY</h3><p>'+t("For a hospital treatment package, ask the empanelled hospital which medicines the package includes. Confirm eligibility with the hospital.","अस्पताल में उपचार के लिए सूचीबद्ध अस्पताल से पैकेज में शामिल दवाएँ और पात्रता पूछें।")+' <a href="https://nha.gov.in/img/resources/HBP-2.2-manual.pdf#page=6" target="_blank" rel="noopener">NHA §1.2 ↗</a></p></div>');
  const edl=document.createElement("section");content.append(edl);
  const choose=document.createElement("select");choose.setAttribute("aria-label",t("Medicine for facility lookup","संस्थान के लिए दवा चुनें"));
  catalog.forEach(c=>choose.add(new Option(nameOf(c.id),c.id)));choose.value=String(lines[0]?.product??0);
  edl.before(choose);const update=()=>renderEdl(edl,[catalog[Number(choose.value)]],hindi);
  choose.onchange=update;update();
  $("official").value=lines.length?catalog[lines[0].product].name:"Paracetamol";
  const field=$("official"), output=$("officialRows");
  fetch("/pmbjp.json").then(r=>r.json()).then(({products})=>{
    function search(){
      const terms=field.value.trim().toLowerCase().split(/\s+/);
      const found=products.filter(p=>terms.every(word=>(p.name+" "+p.code).toLowerCase().includes(word)));
      output.innerHTML='<small>'+found.length+' '+t("catalogue results","सूची परिणाम")+'</small>'+found.slice(0,12).map(p=>'<div class="entry"><span>'+esc(p.name)+'<small>#'+esc(p.code)+' · '+esc(p.pack)+'</small></span></div>').join("");
    }
    field.oninput=search;search();
  }).catch(()=>output.textContent=t("Open the PMBI catalogue above.","ऊपर पीएमबीआई सूची खोलें।"));
}
function voice(){
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition){notify(t("Voice unavailable. Type the medicine name.","आवाज़ उपलब्ध नहीं। दवा का नाम लिखें।"));return;}
  const rec=new Recognition();rec.lang="hi-IN";rec.onresult=e=>{$("search").value=e.results[0][0].transcript;matches();};
  rec.onerror=()=>notify(t("Voice unavailable. Try text search.","आवाज़ उपलब्ध नहीं। नाम लिखें।"));rec.start();
}
function photo(strip, transcriptionOnly=false){
  modal('<h2>'+ (strip?t("Check printed strip details","स्ट्रिप के विवरण जाँचें"):t("Read a prescription","पर्चा पढ़ें"))+'</h2><div class="stack"><p>'+t("Choose a cropped sample image with personal details removed. Windows reads it locally by default. Confirm each field with the original.","व्यक्तिगत जानकारी हटाकर नमूना तस्वीर चुनें। डिफ़ॉल्ट रूप से तस्वीर इसी कंप्यूटर पर पढ़ी जाती है। मूल से हर विवरण जाँचें।")+'</p><label><input type="checkbox" id="cloud"> '+t("Send image to Google Gemini for handwriting","हस्तलिखित पर्चा पढ़ने के लिए Google Gemini को भेजें")+' </label><input id="photo" aria-label="Image" type="file" accept="image/*"><button id="read">'+t("Read image","तस्वीर पढ़ें")+'</button><pre id="reading" role="status"></pre><div id="photoresult"></div></div>');
  const cloud=$("cloud");
  const cloudLabel=cloud.closest("label");
  cloud.disabled=true;
  cloudLabel.hidden=true;
  api("/api/capabilities").then(flags=>{
    if(flags.gemini_configured){cloud.disabled=false;cloudLabel.hidden=false;}
  }).catch(()=>{ /* Local reading remains available. */ });
  let target=null,example=null;
  if(transcriptionOnly){
    $("modal").querySelector("h2").textContent=t("Read printed medicine text","दवा का छपा विवरण पढ़ें");
  }
  const preview=document.createElement("img");preview.alt=t("Image for review","समीक्षा की तस्वीर");preview.style.cssText="width:100%;max-height:230px;object-fit:contain";preview.hidden=true;
  $("read").before(preview);
  let previewUrl="";
  function showImage(blob){
    if(previewUrl)URL.revokeObjectURL(previewUrl);
    preview.hidden=!blob;
    if(blob){previewUrl=URL.createObjectURL(blob);preview.src=previewUrl;}
    $("reading").textContent="";$("photoresult").replaceChildren();
  }
  $("photo").onchange=()=>{example=null;showImage($("photo").files[0]);};
  $("dialog").addEventListener("close",()=>URL.revokeObjectURL(previewUrl),{once:true});
  if(!strip && !transcriptionOnly){
    const sample=document.createElement("button");sample.textContent=t("Use a sample prescription","नमूना पर्चा चुनें");
    sample.onclick=async()=>{const r=await fetch("/sample-prescription.png");if(!r.ok)throw Error();example=await r.blob();$("photo").value="";showImage(example);};
    $("photo").after(sample);
  }
  if(strip && lines.length){
    const label=document.createElement("label");
    label.textContent=t("Prescription line to check ","पर्चे की दवा चुनें ");
    target=document.createElement("select");
    for(const line of lines)target.add(new Option(nameOf(line.product),line.product));
    label.append(target);$("photo").before(label);
  }
  $("read").onclick=async()=>{
    const f=example||$("photo").files[0];if(!f||f.size>5e6){$("reading").textContent=t("Choose an image under 5 MB.","5 MB से छोटी तस्वीर चुनें।");return;}
    $("read").disabled=true;$("reading").textContent=t("Reading image…","तस्वीर पढ़ रहे हैं…");
    try{const r=await fetch("/api/read-label?cloud="+$("cloud").checked,{method:"POST",body:f});if(!r.ok)throw Error();
      const data=await r.json();$("reading").textContent=data.text;
      if(transcriptionOnly)return;
      const extracted=data.text.trim().split(/\r?\n/).filter(Boolean);
      const compact=value=>value.toLowerCase().replace(/\s+/g," ").trim();
      const exact=catalog.find(c=>[c.name+" "+c.strength+" tablet",c.name+" "+c.strength+" tablets"].some(label=>compact(label)===compact(data.text)));
      if(strip){
        $("photoresult").innerHTML='<h3>'+t("Printed label comparison","स्ट्रिप की तुलना")+'</h3><p>'+(!exact||!target?t("Unable to verify. Ask the pharmacist to check the original.","पुष्टि नहीं हो सकी। फार्मासिस्ट से जाँचें।"):Number(target.value)===exact.id?t("Visible label agrees with the selected medicine. Check the full pack with your pharmacist.","दिखता लेबल चुनी दवा से मिलता है। पूरा पैक फार्मासिस्ट से जाँचें।"):t("Different presentation. Ask the pharmacist to review.","अलग दवा या मात्रा। फार्मासिस्ट से जाँच कराएँ।"))+'</p>';
        if(target)target.onchange=()=>{$("photoresult").textContent=t("Read again to compare the new selection.","नई दवा की तुलना के लिए फिर पढ़ें।");};
      }else{
        $("photoresult").innerHTML=extracted.map((line,i)=>'<div class="entry"><label>'+esc(line)+'<select data-pick="'+i+'"><option value="">'+t("Choose exact medicine","सही दवा चुनें")+'</option>'+catalog.map(c=>'<option value="'+c.id+'">'+nameOf(c.id)+'</option>').join("")+'</select></label><input type="number" min="1" max="999" aria-label="Quantity" placeholder="Qty" data-count="'+i+'"></div>').join("")+'<button id="review">'+t("Add reviewed lines","जाँची दवाएँ जोड़ें")+'</button>';
        extracted.forEach((line,i)=>{
          const parts=/^(.+?)\s+tablets?\s+(?:qty\s*:?\s*|[x×]\s*)([1-9]\d{0,2})$/i.exec(line.trim());
          if(!parts)return;
          const candidate=catalog.find(c=>compact(c.name+" "+c.strength)===compact(parts[1]));
          if(!candidate)return;
          $("photoresult").querySelector('[data-pick="'+i+'"]').value=String(candidate.id);
          $("photoresult").querySelector('[data-count="'+i+'"]').value=parts[2];
        });
        $("review").onclick=()=>{
          const additions=[];
          for(const select of $("photoresult").querySelectorAll("[data-pick]")){
            if(select.value==="")continue;
            const product=Number(select.value),units=Number($("photoresult").querySelector('[data-count="'+select.dataset.pick+'"]').value);
            if(!Number.isInteger(units)||units<1||units>999){notify(t("Check tablet count","गोलियों की संख्या जाँचें"));return;}
            additions.push({product,units});
          }
          if(!additions.length)return;
          const merged=new Map(lines.map(l=>[l.product,l.units]));
          additions.forEach(l=>merged.set(l.product,(merged.get(l.product)||0)+l.units));
          if([...merged.values()].some(n=>n>999)){notify(t("Quantity exceeds limit","मात्रा सीमा से अधिक"));return;}
          lines=Array.from(merged,([product,units])=>({product,units}));$("dialog").close();changed();
        };
      }
    }catch{$("reading").textContent=t("Photo reader unavailable. Enter the medicine details manually.","तस्वीर पढ़ना उपलब्ध नहीं। दवा का विवरण भरें।");}finally{$("read").disabled=false;}
  };
}
async function desk(){
  const rows=await api("/api/"+room+"/desk",undefined,{"X-Operator":token});
  $("main").innerHTML='<div class="stack"><p class="eyebrow">'+t("Lucknow / Demo operator","लखनऊ / डेमो ऑपरेटर")+'</p><h1>'+t("Chemist desk","केमिस्ट डेस्क")+'</h1><p>'+t("Confirm the requested quantity at the displayed demo pack price.","दिखाई गई डेमो कीमत पर माँगी गई मात्रा की पुष्टि करें।")+'</p></div>'+ (rows.length?rows.map(r=>'<article class="store stack"><p class="eyebrow">'+shops[r.shop]+'</p><h2>'+nameOf(r.product)+'</h2><p>'+r.units+' '+t("tablets requested","गोलियाँ चाहिए")+' · '+money(r.price)+' / '+r.pack+'</p>'+(r.status==="pending"?'<div class="row"><button class="primary" data-reply="'+r.id+',1">'+t("Can fill at this price","इस कीमत पर उपलब्ध")+'</button><button data-reply="'+r.id+',0">'+t("Sold out","स्टॉक समाप्त")+'</button></div>':'<b>'+esc(r.status)+'</b>')+'</article>').join(""):'<div class="summary">'+t("Waiting for a citizen stock check. Leave this desk open.","नागरिक के अनुरोध की प्रतीक्षा है। यह डेस्क खुली रखें।")+'</div>');
  document.querySelectorAll("[data-reply]").forEach(b=>b.onclick=async()=>{
    const [id,yes]=b.dataset.reply.split(",");await api("/api/"+room+"/reply/"+id,{available:yes==="1"},{"X-Operator":token});await desk();});
}
function report(){
  window.open("/shortages.html#"+encodeURIComponent(room),"_blank","noopener");
}
async function init(){
  chrome();catalog=await api("/api/catalog");
  if(new URLSearchParams(location.search).has("public")){
    const showPublic=()=>{
      chrome();
      $("home").hidden=true;
      $("schemes").hidden=true;
      $("foot").textContent=t("Public catalogue and facility references","सार्वजनिक सूची और संस्थान संदर्भ");
      renderProgrammes($("main"));
      const read=document.createElement("button");
      read.id="readPublic";read.textContent=t("Read printed medicine text","दवा का छपा विवरण पढ़ें");
      read.onclick=()=>photo(false,true);
      const back=document.createElement("a");
      back.className="action";back.href="/partners.html";
      back.textContent=t("Find participating pharmacies","सहभागी दवा दुकानें खोजें");
      const actions=document.createElement("div");actions.className="tools";
      actions.append(back,read);$("main").prepend(actions);
    };
    $("language").onclick=()=>{hindi=!hindi;localStorage.lang=hindi?"hi":"en";showPublic();};
    showPublic();return;
  }
  if(deskMode){[room,token]=location.hash.slice(1).split(".");await desk();}
  else{let data=JSON.parse(sessionStorage.getItem("demo")||"null");if(!data){data=await api("/api/rooms",{});sessionStorage.setItem("demo",JSON.stringify(data));}
    room=data.room;token=data.operator;home();if(new URLSearchParams(location.search).has('scan'))photo(false);}
  events=new EventSource("/api/"+room+"/events");events.onmessage=()=>{if(deskMode)desk();else if(lastQuote)compare();};
}
$("language").onclick=()=>{hindi=!hindi;localStorage.lang=hindi?"hi":"en";chrome();if(deskMode)desk();else home();};
$("schemes").onclick=programmes;$("home").onclick=()=>{if(deskMode)location.href="/";else window.scrollTo({top:0,behavior:"smooth"});};
$("close").onclick=()=>$("dialog").close();
window.addEventListener("unhandledrejection",()=>notify(t("Connection interrupted. Please retry.","कनेक्शन बाधित। फिर कोशिश करें।")));
init().catch(()=>$("main").textContent=t("Unable to open this pilot. Open the citizen page to begin a session.","डेमो खोलने में समस्या। नागरिक पेज खोलें।"));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
