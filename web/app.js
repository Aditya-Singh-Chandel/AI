const $ = id => document.getElementById(id);
let hindi = localStorage.lang === "hi", catalog = [], lines = [], room, token, events, lastQuote, revision = 0;
let partialPhotoBasket = false;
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
  const exampleMode=new URLSearchParams(location.search).has("example");
  if(!exampleMode){
    $("main").querySelector(".sheet").remove();
    $("search").placeholder=t("Enter the name on your pack","पैक पर लिखा नाम दर्ज करें");
  }
  const partnerLink=document.createElement("a");
  partnerLink.className="action";partnerLink.href="/partners.html";
  partnerLink.textContent=t("Find participating pharmacies","सहभागी दवा दुकानें खोजें");
  $("main").querySelector(".op").append(partnerLink);
  const walkthrough=document.createElement("a");
  walkthrough.className="action";walkthrough.href="/judge.html";
  walkthrough.textContent=t("Start the live walkthrough →","लाइव डेमो शुरू करें →");
  $("main").querySelector(".hero p").after(walkthrough);
  $("desk").href="/?desk#"+room+"."+token;
  if(exampleMode)$("sample").onclick=()=>{partialPhotoBasket=false;lines=[{product:0,units:15},{product:1,units:10}];changed();compare(true);};
  $("search").oninput=matches; $("voice").onclick=voice; $("scan").onclick=()=>photo(false); $("strip").onclick=()=>photo(true);
  $("report").onclick=report; matches(); basket(); if(lastQuote) renderQuote();
}
function catalogueTerms(value){
  let query=value.normalize("NFC").toLowerCase().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x966))
    .replace(/मि[.\s]*ग्रा\.?|मिलीग्राम/g," mg ").replace(/गोली|गोलियाँ|टैबलेट/g," tablet ");
  for(const item of [...catalog].sort((a,b)=>b.hi.length-a.hi.length)){
    query=query.replaceAll(item.hi.normalize("NFC"),item.name.toLowerCase());
  }
  return query.replace(/(\d)(mg|mcg|ml)\b/g,"$1 $2").replace(/पैरासिटामॉल|पैरासेटामोल|पेरासिटामोल/g,"paracetamol").trim().split(/\s+/).filter(Boolean);
}
function matchesTerms(value, terms){
  const normalized=value.toLowerCase();
  const numbers=normalized.match(/\d+(?:\.\d+)?/g)||[];
  return terms.every(term=>/^\d+(?:\.\d+)?$/.test(term)?numbers.includes(term):normalized.includes(term));
}
function matches(){
  const query=$("search").value.trim().toLowerCase();
  if(!query){$("matches").replaceChildren();return;}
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
  const terms=catalogueTerms(query);
  const found=catalog.filter(c=>matchesTerms(c.name+" "+c.strength+" "+c.hi+" tablet",terms));
  $("matches").innerHTML=found.map(c=>'<div class="entry"><span>'+nameOf(c.id)+'<small> · '+t("tablet","गोली")+'</small></span><button data-add="'+c.id+'">'+t("Add","जोड़ें")+' +</button></div>').join("") || '<p class="sub">'+t("No pilot catalogue match. Check the printed name and strength.","पायलट सूची में मिलान नहीं। नाम और मात्रा जाँचें।")+'</p>';
  $("matches").querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{
    const product=Number(b.dataset.add);if(lines.some(l=>l.product===product)){notify(t("Already in prescription","पहले से पर्चे में है"));return;}
    lines.push({product,units:1});changed();
  });
}
function changed(){unmountTrip(document.querySelector("#results .trip"));revision++;lastQuote=null;$("results").innerHTML="";basket();}
function basket(){
  if(!lines.length)partialPhotoBasket=false;
  $("basket").innerHTML=(lines.length?lines.map(l=>'<div class="entry"><span>'+nameOf(l.product)+'</span><div class="row"><input aria-label="'+t("Units of ","इकाइयाँ ")+nameOf(l.product)+'" type="number" min="1" max="999" value="'+l.units+'" data-qty="'+l.product+'"><button aria-label="'+t("Remove ","हटाएँ ")+nameOf(l.product)+'" data-remove="'+l.product+'">×</button></div></div>').join(""):'<p class="sub">'+t("Add each medicine and the number of tablets you need.","हर दवा जोड़ें और गोलियों की संख्या भरें।")+'</p>')+'<button class="primary full" id="compare" '+(lines.length?"":"disabled")+'>'+t("Compare pharmacies →","दुकानों की तुलना करें →")+'</button>';
  $("basket").querySelectorAll("[data-qty]").forEach(el=>el.onchange=()=>{const qty=Number(el.value);if(!Number.isInteger(qty)||qty<1||qty>999){basket();return;}lines.find(l=>l.product===Number(el.dataset.qty)).units=qty;changed();});
  $("basket").querySelectorAll("[data-remove]").forEach(el=>el.onclick=()=>{lines=lines.filter(l=>l.product!==Number(el.dataset.remove));changed();});
  $("compare").onclick=()=>compare(true);
  if(partialPhotoBasket){
    const note=document.createElement("p");
    note.setAttribute("role","note");
    note.textContent=t("This basket prices reviewed lines only. You left some image text unresolved. Check it with your pharmacist.","इस पर्चे में केवल जाँची गई पंक्तियों की कीमत है। तस्वीर का कुछ पाठ अनसुलझा है। फार्मासिस्ट से जाँचें।");
    $("basket").prepend(note);
  }
}
let quoteSequence=0;
async function compare(scroll=false){
  if(!lines.length)return;
  const sequence=++quoteSequence;
  const version=revision; const value=await api("/api/"+room+"/quote",{lines});
  if(version!==revision || sequence!==quoteSequence)return;
  lastQuote=value;renderQuote();if(scroll)$("results").scrollIntoView({behavior:"smooth"});
}
let preference="fewest";
const travelSettings={extra:0,budget:null};
function renderQuote(){
  unmountTrip(document.querySelector("#results .trip"));
  const plan=lastQuote[preference];
  $("results").innerHTML='<div class="between"><div><p class="eyebrow">'+t("Gomti Nagar · Demo inventory","गोमती नगर · डेमो स्टॉक")+'</p><h2>'+t("Your pharmacy options","आपकी दवा दुकानों के विकल्प")+'</h2></div><select id="sort" aria-label="Sort"><option value="fewest">'+t("Fewest stops","सबसे कम दुकानें")+'</option><option value="cheapest">'+t("Lowest total","सबसे कम कीमत")+'</option></select></div>'+
  (plan?'<div class="summary"><div class="between"><div><h3>'+plan.stops.map(s=>shops[s]).join(" + ")+'</h3><small>'+plan.stops.length+' '+t("stop(s) · Medicine cost","दुकान · दवाओं का खर्च")+'</small></div><strong class="total">'+money(plan.total)+'</strong></div>'+lines.map((l,i)=>'<div class="entry">'+nameOf(l.product)+' × '+l.units+' <b>'+shops[plan.allocation[i]]+'</b></div>').join("")+'</div>':'<p class="summary">'+t("No complete confirmed basket.","पूरे पर्चे का स्टॉक पुष्ट नहीं है।")+'</p>')+
  lastQuote.stores.map(s=>'<article class="store"><div class="between"><h3>'+s.name+'</h3><span class="pill '+(s.complete?"":"warn")+'">'+(s.complete?t("Can fill prescription","पूरा पर्चा उपलब्ध"):t("Needs confirmation","पुष्टि चाहिए"))+'</span></div><p class="status">'+s.km+' '+t("km · illustrative distance","किमी · उदाहरण दूरी")+'</p>'+s.lines.map(l=>'<div class="entry"><span>'+nameOf(l.product)+'<small> · '+l.packs+' × '+l.pack+' '+t("tablets","गोलियाँ")+' · '+money(l.price)+'/'+t("pack","पैक")+'</small><small class="status"> '+(l.status==="stale"?t("Last report expired","पुरानी रिपोर्ट"):l.status==="insufficient"?t("Insufficient stock","अपर्याप्त स्टॉक"):t("Reported","रिपोर्ट"))+' · '+Math.floor(l.age/60)+' '+t("min ago","मिनट पहले")+'</small></span>'+(l.status==="stale"?'<button data-check="'+s.shop+','+l.product+'">'+t("Ask pharmacy","दुकान से पूछें")+'</button>':'<b>'+money(l.amount)+'</b>')+'</div>').join("")+'</article>').join("");
  const trip=document.createElement("section");
  const counter=document.createElement("button");
  counter.textContent=t("Compare a public counter pickup", "सरकारी केंद्र से दवा लेने की तुलना करें");
  counter.onclick=()=>{
    history.replaceState({...history.state,counterReturn:{room,lines,partial:partialPhotoBasket,travelSettings}}, "");
    sessionStorage.setItem("counterHandoff",JSON.stringify({room,lines,partial:partialPhotoBasket,travelSettings}));
    location.assign("/counter.html");
  };
  $("results").querySelector(".summary").append(counter);
  $("results").querySelector(".summary").after(trip);
  if(partialPhotoBasket){
    const scope=document.createElement("p");
    scope.textContent=t("Price for reviewed lines only. Some text from your image remains unresolved.","केवल जाँची पंक्तियों की कीमत। तस्वीर का कुछ पाठ अभी अनसुलझा है।");
    $("results").querySelector(".summary").prepend(scope);
  }
  renderTrip(trip,lastQuote,hindi,travelSettings,undefined,partialPhotoBasket);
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
  choose.add(new Option(t("Choose a medicine","दवा चुनें"),""));
  catalog.forEach(c=>choose.add(new Option(nameOf(c.id),c.id)));choose.value=String(lines[0]?.product??"");
  edl.before(choose);const update=()=>renderEdl(edl,choose.value===""?[]:[catalog[Number(choose.value)]],hindi);
  choose.onchange=update;update();
  $("official").value=lines.length?catalog[lines[0].product].name:"";
  const field=$("official"), output=$("officialRows");
  fetch("/pmbjp.json").then(r=>r.json()).then(({products})=>{
    function search(){
      const terms=catalogueTerms(field.value);
      if(!terms.length){output.replaceChildren();return;}
      const found=products.filter(p=>matchesTerms(p.name+" "+p.code,terms));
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
function reviewPhotoLines(rawLines,preselect=false){
  const host=$("photoresult");
  host.replaceChildren();
  const help=document.createElement("p");
  help.textContent=t("Check the name, strength, form and tablet count against the original. Ask your pharmacist or prescriber about unclear writing. A dosing schedule does not give a pack quantity.","मूल पर्चे से नाम, ताकत, रूप और गोलियों की संख्या मिलाएँ। अस्पष्ट लिखावट के लिए फार्मासिस्ट या डॉक्टर से पूछें। खुराक के समय से पैक की मात्रा तय नहीं होती।");
  const rows=document.createElement("div");
  const compact=value=>value.normalize("NFKC").toLowerCase().replace(/(\d)\s*mg\b/g,"$1 mg").replace(/\s+/g," ").trim();
  function addRow(raw){
    const i=rows.children.length, row=document.createElement("div");
    row.className="entry";
    row.innerHTML='<label>'+esc(raw||t("Manually verified line","स्वयं जाँची गई पंक्ति"))+'<select data-pick="'+i+'"><option value="">'+t("Unresolved · choose exact medicine","अनसुलझा · सही दवा चुनें")+'</option>'+catalog.map(c=>'<option value="'+c.id+'">'+esc(nameOf(c.id))+'</option>').join("")+'</select></label><label>'+t("Total tablets","कुल गोलियाँ")+'<input type="number" min="1" max="999" data-count="'+i+'"></label>';
    rows.append(row);
    // Accept an explicit presentation and dispensing count. Frequencies and durations stay unresolved.
    const match=/^(?:(?:tab\.?|tablets?)\s+(.+?)|(.+?)\s+tablets?)[,\s]+(?:(?:qty|quantity)\.?\s*:?\s*|[x×]\s*)([1-9]\d{0,2})$/i.exec(raw.trim());
    if(!match)return;
    const product=catalog.find(c=>compact(c.name+" "+c.strength)===compact(match[1]||match[2]));
    if(!product)return;
    function applyMatch(){row.querySelector("select").value=String(product.id);row.querySelector("input").value=match[3];}
    if(preselect){applyMatch();return;}
    const use=document.createElement("button");
    use.textContent=t("Use after checking","जाँच के बाद चुनें")+" · "+nameOf(product.id)+" × "+match[3];
    use.onclick=()=>{applyMatch();use.remove();};row.append(use);
  }
  rawLines.forEach(addRow);
  const extra=document.createElement("button");
  extra.textContent=t("Add a missed line","छूटी हुई पंक्ति जोड़ें");
  extra.onclick=()=>{addRow("");rows.lastElementChild.querySelector("select").focus();};
  const omit=document.createElement("label");
  omit.innerHTML='<input type="checkbox" id="omitUnresolved"> '+t("Continue with reviewed lines only if other text is unresolved.","बाकी पाठ अस्पष्ट हो तो केवल जाँची गई पंक्तियाँ लें।");
  const message=document.createElement("p");message.setAttribute("role","status");
  const coverage=document.createElement("p"),reference=document.createElement("a");
  reference.href="/?public=1";reference.target="_blank";reference.rel="noopener";
  reference.textContent=t("Search the Indian public catalogue","भारत की सार्वजनिक दवा सूची खोजें");
  coverage.append(t("This finder prices six tablet presentations. If yours is missing, leave it unresolved. ","यह खोज छह तरह की गोलियों की कीमत बताती है। आपकी दवा न मिले तो पंक्ति अनसुलझी छोड़ें। "),reference);
  const submit=document.createElement("button");submit.id="review";submit.textContent=t("Add reviewed lines","जाँची दवाएँ जोड़ें");
  submit.onclick=()=>{
    const merged=new Map(lines.map(l=>[l.product,l.units]));
    let selected=0,skipped=0;
    for(const row of rows.children){
      const pick=row.querySelector("select"),count=row.querySelector("input");
      if(pick.value===""){skipped++;continue;}
      const units=Number(count.value), id=Number(pick.value);
      if(!Number.isInteger(units)||units<1||units>999){
        message.textContent=t("Enter the verified total tablet count for each selected medicine.","हर चुनी दवा की जाँची हुई कुल गोली संख्या भरें।");count.focus();return;
      }
      merged.set(id,(merged.get(id)||0)+units);selected++;
    }
    if(!selected || (skipped && !$("omitUnresolved").checked)){
      message.textContent=t("Choose a verified line. Resolve each remaining line or explicitly leave it out.","एक पुष्ट पंक्ति चुनें। बाकी हर पंक्ति जाँचें या उसे छोड़ने की पुष्टि करें।");return;
    }
    if([...merged.values()].some(n=>n>999)){message.textContent=t("Quantity exceeds limit","मात्रा सीमा से अधिक");return;}
    partialPhotoBasket=partialPhotoBasket||skipped>0;
    lines=Array.from(merged,([product,units])=>({product,units}));$("dialog").close();changed();
  };
  host.append(help,rows,extra,omit,submit,message,coverage);
}
function photo(strip, transcriptionOnly=false){
  modal('<h2>'+ (strip?t("Check printed strip details","स्ट्रिप के विवरण जाँचें"):t("Read a prescription","पर्चा पढ़ें"))+'</h2><div class="stack"><p>'+t("Remove personal details before selecting an image. By default the DawaGhar server reads it with Windows OCR. Check each field against the original.","तस्वीर चुनने से पहले व्यक्तिगत विवरण हटाएँ। डिफ़ॉल्ट रूप से दवाघर सर्वर तस्वीर को Windows OCR से पढ़ता है। हर विवरण को मूल से मिलाएँ।")+'</p><label><input type="checkbox" id="cloud"> '+t("Send this image to Google Gemini","यह तस्वीर Google Gemini को भेजें")+' </label><input id="photo" aria-label="Image" type="file" accept="image/*"><button id="read">'+t("Read image","तस्वीर पढ़ें")+'</button><pre id="reading" role="status"></pre><div id="photoresult"></div></div>');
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
  const frame=document.createElement("div");frame.className="scanFrame";
  preview.style.cssText="display:block;max-width:100%;max-height:250px;width:auto;height:auto";
  frame.append(preview);$("read").before(frame);
  let previewUrl="", imageVersion=0;
  const readButton=$("read");
  const currentImage=version=>version===imageVersion && readButton.isConnected && $("dialog").open;
  const prescription=!strip && !transcriptionOnly;
  let cropTools,band,topEdge,bottomEdge,enhance,manual,share,shareInfo,shareId;
  function clearReading(){
    imageVersion++;
    shareId=null;
    cloud.checked=false;
    readButton.disabled=false;
    $("reading").textContent="";$("photoresult").replaceChildren();
  }
  if(prescription){
    cropTools=document.createElement("details");cropTools.hidden=true;
    cropTools.innerHTML='<summary>'+t("Focus on a handwritten line","हस्तलिखित पंक्ति चुनें")+'</summary><p>'+t("Move the edges to surround one medicine line. Try higher contrast for faint ink.","किनारों को खिसकाकर दवा की एक पंक्ति चुनें। हल्की स्याही के लिए कंट्रास्ट बढ़ाकर देखें।")+'</p>';
    function edge(label,value){
      const wrap=document.createElement("label"),input=document.createElement("input");
      input.type="range";input.min="0";input.max="100";input.value=value;
      const output=document.createElement("output");output.textContent=value+"%";
      wrap.append(label+" ",output,input);cropTools.append(wrap);
      input.oninput=()=>{
        if(input===topEdge)input.value=Math.min(Number(input.value),Number(bottomEdge.value)-1);
        else input.value=Math.max(Number(input.value),Number(topEdge.value)+1);
        output.textContent=input.value+"%";updateBand();clearReading();
      };
      return input;
    }
    topEdge=edge(t("Top edge","ऊपरी किनारा"),"0");bottomEdge=edge(t("Bottom edge","निचला किनारा"),"100");
    const label=document.createElement("label");enhance=document.createElement("input");enhance.type="checkbox";enhance.onchange=clearReading;
    label.append(enhance," "+t("Increase contrast for this read","इस बार कंट्रास्ट बढ़ाएँ"));cropTools.append(label);frame.after(cropTools);
    band=document.createElement("div");band.className="scanBand";band.hidden=true;frame.append(band);
    manual=document.createElement("button");manual.id="manualPhoto";manual.textContent=t("Enter a pharmacist-verified line manually","फार्मासिस्ट से जाँची हुई पंक्ति भरें");
    manual.onclick=()=>{clearReading();reviewPhotoLines([""]);};$("photoresult").before(manual);
    shareInfo=document.createElement("p");shareInfo.hidden=true;
    shareInfo.textContent=t("Share only the medicine line. The demo pharmacist can view the selected area for up to 15 minutes. A reply or cancellation removes the image.","केवल दवा की पंक्ति भेजें। डेमो फार्मासिस्ट चुना हिस्सा 15 मिनट तक देख सकते हैं। उत्तर या रद्द होने पर तस्वीर हटती है।");
    share=document.createElement("button");share.id="shareLine";share.hidden=true;
    share.textContent=t("Share selected area with demo pharmacist","चुना हिस्सा डेमो फार्मासिस्ट को भेजें");
    share.onclick=async()=>{
      const file=example||$("photo").files[0],version=imageVersion;
      if(!file||file.size>5e6){notify(t("Choose an image under 5 MB.","5 MB से छोटी तस्वीर चुनें।"));return;}
      share.disabled=true;
      try{
        shareId=shareId||crypto.randomUUID();
        await shareLineImage(file,Number(topEdge.value),Number(bottomEdge.value),shareId);
        if(currentImage(version))$("dialog").close();
        await refreshLineReview();$("lineReview").scrollIntoView({block:"center"});
      }catch(e){notify(e.message||t("Unable to share this line.","पंक्ति भेजी नहीं जा सकी।"));}
      finally{share.disabled=false;}
    };
    manual.after(shareInfo,share);
  }
  function updateBand(){
    band.hidden=topEdge.value==="0" && bottomEdge.value==="100";
    band.style.top=topEdge.value+"%";band.style.bottom=(100-Number(bottomEdge.value))+"%";
  }
  function showImage(blob){
    clearReading();
    if(previewUrl)URL.revokeObjectURL(previewUrl);
    preview.hidden=!blob;
    frame.hidden=!blob;
    if(blob){previewUrl=URL.createObjectURL(blob);preview.src=previewUrl;}
    if(cropTools){
      cropTools.hidden=!blob;cropTools.open=false;enhance.checked=false;
      share.hidden=!blob;shareInfo.hidden=!blob;
      topEdge.value="0";bottomEdge.value="100";updateBand();
      cropTools.querySelectorAll("output").forEach((el,i)=>el.textContent=i?"100%":"0%");
    }
  }
  $("photo").onchange=()=>{example=null;showImage($("photo").files[0]);};
  $("dialog").addEventListener("close",()=>{imageVersion++;URL.revokeObjectURL(previewUrl);},{once:true});
  if(!strip && !transcriptionOnly){
    const sample=document.createElement("button");sample.textContent=t("Use a sample prescription","नमूना पर्चा चुनें");
    sample.onclick=async()=>{
      example=null;$("photo").value="";showImage(null);
      const version=imageVersion;
      const r=await fetch("/sample-prescription.png");if(!r.ok)throw Error();
      const blob=await r.blob();
      if(currentImage(version)){example=blob;showImage(example);}
    };
    $("photo").after(sample);
  }
  if(strip && lines.length){
    const label=document.createElement("label");
    label.textContent=t("Prescription line to check ","पर्चे की दवा चुनें ");
    target=document.createElement("select");
    for(const line of lines)target.add(new Option(nameOf(line.product),line.product));
    label.append(target);$("photo").before(label);
  }
  readButton.onclick=async()=>{
    const f=example||$("photo").files[0];if(!f||f.size>5e6){$("reading").textContent=t("Choose an image under 5 MB.","5 MB से छोटी तस्वीर चुनें।");return;}
    const version=imageVersion;
    readButton.disabled=true;$("reading").textContent=t("Reading image…","तस्वीर पढ़ रहे हैं…");
    $("photoresult").replaceChildren();
    const params=new URLSearchParams({cloud:String(cloud.checked)});
    if(cropTools){
      params.set("top",topEdge.value);params.set("bottom",bottomEdge.value);params.set("enhance",String(enhance.checked));
    }
    try{const r=await fetch("/api/read-label?"+params,{method:"POST",body:f});
      if(!r.ok){
        if(prescription && r.status===422 && currentImage(version)){
          $("reading").textContent=t("No readable medicine line. Focus on one line or enter details checked with your pharmacist.","दवा की पंक्ति पढ़ी नहीं गई। एक पंक्ति चुनें या फार्मासिस्ट से जाँचा विवरण भरें।");return;
        }
        throw Error();
      }
      const data=await r.json();
      if(!currentImage(version))return;
      $("reading").textContent=(prescription?t("Unverified OCR text","ओसीआर का अपुष्ट पाठ")+"\n":"")+data.text;
      if(transcriptionOnly)return;
      const extracted=data.text.trim().split(/\r?\n/).filter(Boolean);
      const compact=value=>value.toLowerCase().replace(/\s+/g," ").trim();
      const exact=catalog.find(c=>[c.name+" "+c.strength+" tablet",c.name+" "+c.strength+" tablets"].some(label=>compact(label)===compact(data.text)));
      if(strip){
        $("photoresult").innerHTML='<h3>'+t("Printed label comparison","स्ट्रिप की तुलना")+'</h3><p>'+(!exact||!target?t("Unable to verify. Ask the pharmacist to check the original.","पुष्टि नहीं हो सकी। फार्मासिस्ट से जाँचें।"):Number(target.value)===exact.id?t("Visible label agrees with the selected medicine. Check the full pack with your pharmacist.","दिखता लेबल चुनी दवा से मिलता है। पूरा पैक फार्मासिस्ट से जाँचें।"):t("Different presentation. Ask the pharmacist to review.","अलग दवा या मात्रा। फार्मासिस्ट से जाँच कराएँ।"))+'</p>';
        if(target)target.onchange=()=>{$("photoresult").textContent=t("Read again to compare the new selection.","नई दवा की तुलना के लिए फिर पढ़ें।");};
      }else{
        reviewPhotoLines(extracted.length?extracted:[""],Boolean(example));
      }
    }catch{
      if(currentImage(version))$("reading").textContent=t("Photo reader unavailable. Enter the medicine details manually.","तस्वीर पढ़ना उपलब्ध नहीं। दवा का विवरण भरें।");
    }finally{if(currentImage(version))readButton.disabled=false;}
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
    room=data.room;token=data.operator;
    const prior=history.state?.counterReturn;
    if(prior?.room===room){
      lines=prior.lines;partialPhotoBasket=prior.partial;Object.assign(travelSettings,prior.travelSettings);
      history.replaceState({...history.state,counterReturn:null},"");
    }
    home();
    if(prior?.room===room)await compare(true);
    else if(new URLSearchParams(location.search).has('scan'))photo(false);}
  refreshLineReview();
  events=new EventSource("/api/"+room+"/events");events.onmessage=()=>{refreshLineReview();if(deskMode)desk();else if(lastQuote)compare();};
}
$("language").onclick=()=>{hindi=!hindi;localStorage.lang=hindi?"hi":"en";chrome();if(deskMode)desk();else home();refreshLineReview();};
$("schemes").onclick=programmes;$("home").onclick=()=>{if(deskMode)location.href="/";else window.scrollTo({top:0,behavior:"smooth"});};
$("close").onclick=()=>$("dialog").close();
window.addEventListener("unhandledrejection",()=>notify(t("Connection interrupted. Please retry.","कनेक्शन बाधित। फिर कोशिश करें।")));
init().catch(()=>$("main").textContent=t("Unable to open this pilot. Open the citizen page to begin a session.","डेमो खोलने में समस्या। नागरिक पेज खोलें।"));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
