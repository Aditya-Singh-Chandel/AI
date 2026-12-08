"use strict";
const $ = id => document.getElementById(id);
const film = new URLSearchParams(location.search).has("film");
if (film) document.body.classList.add("film");
const connected = location.pathname === "/case" && location.protocol.startsWith("http");
const esc = text => String(text ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = p => "₹" + (p / 100).toLocaleString("en-IN", {minimumFractionDigits:p % 100 ? 2 : 0,maximumFractionDigits:2});
const sampleText = "Patient: Meera Sharma. Email: meera@example.org. Rx: Paracetamol 500 mg tablet. Qty 15.";
const sampleMask = "Patient: <PERSON>. Email: <EMAIL_ADDRESS>. Rx: Paracetamol 500 mg tablet. Qty 15.";
const pmbi = "https://janaushadhi.gov.in/product-portfolio/product-mrp-list";
const order = "https://nppa.gov.in/storage/uploads/tender/0fd8be342c35d5a46a13b281cadc5e4f.pdf";
const complaint = "https://nppaipdms.gov.in/NPPA/PharmaJanSamadhan/complaintDtlTransList";
const alertPdf = "https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2018/UploadAlertsFiles/NSQ%20ALERT%20MAY-2025.pdf#page=7";
const nhs = "https://www.nhs.uk/medicines/ibuprofen-for-adults/";
const warfarin = "https://www.nhs.uk/medicines/warfarin/";
const officialScheme = "https://nha.gov.in/PM-JAY";
const pages = [
  ["opening","LUCKNOW · A FAMILY’S QUESTION","One prescription. One trip?","एक पर्चा। एक ही चक्कर?","Meera has ₹60 and two medicines to collect.","मीरा के पास ₹60 हैं और दो दवाएँ लेनी हैं।","hero"],
  ["read","01  /  दवा पहचानें","Read the prescription","पर्चे पर क्या लिखा है?","Type, speak or photograph the prescription. Check every line.","लिखें, बोलें या फ़ोटो लें। हर पंक्ति जाँचें।","mint"],
  ["review","01  /  दवा पहचानें","What does the last word say?","आख़िरी शब्द साफ़ नहीं है","A missing suffix can change the ingredients.","एक अधूरा नाम दवा के घटक बदल सकता है।","gold"],
  ["privacy","01  /  निजता","Share the medicine line","पहचान छिपाकर साझा करें","Our Indian PII model runs locally on the extracted text.","हमारा मॉडल पढ़े गए पाठ में निजी जानकारी स्थानीय रूप से पहचानता है।","dark"],
  ["context","02  /  सही जानकारी","What else matters for Meera?","उम्र के अलावा क्या पूछें?","Medicine, health history and current medicines shape the questions she takes to the pharmacist.","दवा, स्वास्थ्य और चल रही दवाएँ तय करती हैं कि फ़ार्मासिस्ट से क्या पूछना है।","mint"],
  ["stock","03  /  दुकान से पूछें","Ask before she travels","निकलने से पहले दुकान से पूछें","Up to 5 opted-in shops within 3 km. A shop and formulation share a two-hour cooldown.","3 किमी में अधिकतम 5 सहमत दुकानें। उसी दवा पर दोबारा पूछने से पहले 2 घंटे।","dark"],
  ["trip","03  /  आने-जाने का खर्च","Which trip fits ₹60?","साठ रुपये में कौन सा चक्कर?","Same prescription. Fifteen paracetamol tablets and ten cetirizine tablets.","वही पर्चा। पैरासिटामोल की 15 और सेटिरिज़िन की 10 गोलियाँ।","gold"],
  ["sheet","04  /  काउंटर पर","A price sheet she can carry","दो भाषाओं में कीमत की पर्ची","A dated public price and a stock confirmation answer different questions.","सूची की कीमत और दुकान का स्टॉक, दोनों की अलग जाँच होती है।","mint"],
  ["liquid","04  /  काउंटर पर","Buy enough liquid","पूरी बोतलों का हिसाब","Compare complete packs for the confirmed volume. Keep the leftover visible.","तय मात्रा के लिए पूरी बोतलों की कीमत और बची मात्रा देखें।","gold"],
  ["bill","04  /  काउंटर पर","Check the strip and the bill","स्ट्रिप और बिल जाँचें","Read the printed strength first. Then compare a dated purchase with its applicable price order.","पहले स्ट्रिप की ताकत जाँचें। फिर खरीद की तारीख के हिसाब से मूल्य आदेश देखें।","dark"],
  ["batch","04  /  काउंटर पर","Which batch is affected?","किस बैच पर सूचना है?","The exact batch, product and manufacturer identify the notice.","सूचना के लिए उत्पाद, निर्माता और बैच तीनों का मिलना ज़रूरी है।","mint"],
  ["cabinet","05  /  घर पर देखभाल","Check the medicine cabinet","घर की दवाएँ भी जाँचें","Confirm current prescription and over-the-counter products.","पर्चे वाली और बिना पर्चे खरीदी गई, दोनों तरह की दवाएँ जोड़ें।","gold"],
  ["refill","05  /  घर पर देखभाल","Collect before supply runs out","दवा ख़त्म होने से पहले लें","Start on 9 December. Use only the daily counts already recorded.","9 दिसंबर से गिनें। पहले से दर्ज रोज़ की खपत इस्तेमाल करें।","mint"],
  ["restock","06  /  दुकान और ज़िला","Count the shelf before reordering","ऑर्डर से पहले बचा स्टॉक गिनें","An invoice records a delivery. The pharmacist counts what is still on the shelf.","बिल से आई मात्रा पता चलती है। बची मात्रा फ़ार्मासिस्ट गिनता है।","dark"],
  ["architecture","07  /  तकनीक","How one reply changes a trip","एक उत्तर से यात्रा कैसे बदलती है","The language tools read; a confirmed product, quantity and price drive the calculation.","भाषा के टूल पढ़ते हैं। हिसाब पुष्ट दवा, संख्या और कीमत से होता है।","mint"],
  ["scale","07  /  तकनीक","Sixteen clients. Four database connections.","सोलह क्लाइंट। चार डेटाबेस कनेक्शन।","Two local measurements with different workloads.","दो अलग कामों के स्थानीय माप।","dark"],
  ["voice","08  /  हिन्दी आवाज़","Set up Hindi voice","हिन्दी आवाज़ कैसे चलाएँ","Audio is editable before lookup. Speaker playback uses a device voice.","खोज से पहले बोले हुए शब्द जाँचें। जवाब यंत्र की आवाज़ में सुनें।","mint"],
  ["close","LUCKNOW · MEERA’S ANSWER","Both medicines. One stop.","दोनों दवाएँ। एक ही चक्कर।","₹56 at the confirmed shop. ₹4 left for Meera.","पुष्ट दुकान पर ₹56। मीरा के पास ₹4 बचे।","hero"]
];
const link = (label,url) => '<a class="smallLink" target="_blank" rel="noopener" href="'+esc(url)+'">'+esc(label)+' ↗</a>';
const card = (name,tag,body,cls="") => '<article class="card '+cls+'"><div class="bar"><span>'+name+'</span><small>'+tag+'</small></div><div class="body">'+body+'</div></article>';
const row = (title,description,amount="") => '<div class="line"><div><b>'+title+'</b><small>'+description+'</small></div><div class="amt">'+amount+'</div></div>';
const msg = (type,title,sub="") => '<div class="'+type+'">'+title+(sub?'<small>'+sub+'</small>':'')+'</div>';
const btn = (id,text,alt=false) => '<button data-do="'+id+'" class="'+(alt?'alt':'')+'">'+text+'</button>';
const actions = (...buttons) => '<div class="actions">'+buttons.join("")+'</div>';
const source = html => '<div class="src">'+html+'</div>';
const tile = (key,val,detail,gold=false) => '<div class="tile '+(gold?'goldTile':'')+'"><div class="smallCaps">'+key+'</div><strong>'+val+'</strong><span>'+detail+'</span></div>';
const ledger = (...tiles) => '<div class="ledger">'+tiles.join("")+'</div>';
const opts = (id,label,list,value) => '<label>'+label+'<select id="'+id+'">'+list.map(x=>'<option value="'+esc(x[0])+'" '+(String(x[0])===String(value)?'selected':'')+'>'+esc(x[1])+'</option>').join("")+'</select></label>';
const num = (id,label,value,min=1,max=999) => '<label>'+label+'<input type="number" step="1" min="'+min+'" max="'+max+'" id="'+id+'" value="'+esc(value)+'"></label>';
const input = (id,label,value,type="text") => '<label>'+label+'<input id="'+id+'" type="'+type+'" value="'+esc(value)+'"></label>';
const rail = n => '<div class="rail"><i style="width:'+n+'%"></i></div>';
const flow = nodes => '<div class="flow">'+nodes.map(([a,b])=>'<div class="node"><strong>'+a+'</strong><span>'+b+'</span></div>').join('<span class="arrow">→</span>')+'</div>';
const hints = {"opening":"Fictional household • Lucknow, Uttar Pradesh","read":"Local OCR • synthetic paper","review":"Synthetic crop • ambiguity stays visible","privacy":"Indic PII • Presidio + MiniLM-L12 v5 • local ONNX INT8","context":"Evidence and questions for pharmacist review","stock":"WhatsApp button format • local transport fixture","trip":"Fictional inventory • first return fare ₹0","sheet":"Public catalogue snapshot • 8 Dec 2026","liquid":"Public MRP and a fictional 100 mL offer","bill":"Historical price order • fictional bill","batch":"Historical CDSCO bulletin • May 2025","cabinet":"Public sources • illustrative cabinet","refill":"Fictional stock and arrival dates","restock":"Fictional shop and district reports","architecture":"DawaGhar application and case integration","scale":"Local results • pool probe and search benchmark","voice":"Server-side recognition • device playback","close":"Fictional stock and fare • worked case"};
const stored = (key,fallback) => {try{return JSON.parse(localStorage.getItem("dg.film."+key))??fallback}catch{return fallback}};
const save = (key,val) => {try{localStorage.setItem("dg.film."+key,JSON.stringify(val))}catch{}};
const fresh = () => ({read:[],approved:false,review:false,masked:"",entities:[],context:[],scheme:false,asked:false,reply:"",one:7600,split:4800,fare:12,hold:false,sheetUnits:15,brand:"Calpol",liquidNeed:100,otherStrength:"5",bill:false,billPaid:2200,tax:5,billStrength:"500",billDate:"2026-04-02",billUnits:20,batch:"KA1334",maker:"KAPL",lotNotice:false,watch:stored("watch",""),cab:false,combo:true,war:false,refill:false,count:4,target:12,order:stored("order",null),district:false,guide:false,voice:false,pub:false,arrival:11,lang:"en"});
let state=fresh(), page=0, session=null, busy=false, pageEpoch=0;
const txt = (en,hi) => state.lang==="hi"?hi+" / "+en:en+" / "+hi;
const act = (id,en,hi,alt=false) => btn(id,txt(en,hi),alt);
const captions = (en,hi) => {$("enCap").textContent=en;$("hiCap").textContent=hi};
const notify = text => {$("notice").textContent=text};
function number(id,min,max){const value=$(id)?.value;if(value===""||value==null||!Number.isInteger(Number(value))||Number(value)<min||Number(value)>max)throw Error(txt("Check the entered quantity","दर्ज संख्या जाँचें"));return Number(value)}
function api(url,body,headers={}){return fetch(url,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...headers},body:body===undefined?undefined:JSON.stringify(body)}).then(async r=>{if(!r.ok)throw Error(txt("Request failed. Try again","अनुरोध विफल। फिर प्रयास करें"));return r.json()})}
async function room(){if(!session)session=await api("/api/rooms",{});return session}
async function updateQuote(){const r=await room();const q=await api("/api/"+r.room+"/quote",{lines:[{product:0,units:15},{product:1,units:10}]});state.one=q.fewest.total;state.split=q.cheapest.total;}
function priceSheet(){
  const n=state.sheetUnits, packs=Math.ceil(n/10), matched=state.brand==="Calpol";
  return {packs,total:matched?packs*656:null,brand:matched?packs*1800:null};
}
function deskPanel(){
  const answered=!!state.reply;
  return card("Gomti Care · गोमती केयर","WhatsApp · स्थानीय डेमो",
    '<div class="cap">09 DEC · STOCK ENQUIRY / स्टॉक पूछताछ</div><div class="bubble">Cetirizine 10 mg · 10 tablets<br><strong>क्या यह पैक ₹20 में उपलब्ध है?</strong></div>'+
    (!state.asked?actions(act("ask","Ask pharmacy","दुकान से पूछें")):
      !answered?actions(act("yes","Available","उपलब्ध"),act("no","Sold out","स्टॉक ख़त्म",true)):
      '<div class="bubble reply">'+(state.reply==="yes"?"✓ Available at ₹20 / उपलब्ध":"Sold out / स्टॉक ख़त्म")+'</div>')+
    (answered?msg(state.reply==="yes"?"positive":"warning",state.reply==="yes"?"One-stop basket "+money(state.one)+" · एक दुकान":"Sold-out report saved · स्टॉक ख़त्म दर्ज",state.reply==="yes"?txt("In stock for 12 h · sold out for 6 h", "उपलब्ध होने की खबर 12 घंटे और स्टॉक ख़त्म होने की खबर 6 घंटे तक दिखाई जाती है।"):"The older offer is excluded. पुरानी कीमत हटा दी गई।"):source("Only the medicine, quantity and offered pack price are sent. केवल दवा, संख्या और कीमत।")));
}
function sheetPanel(){
  const s=priceSheet(),matched=s.total!==null;
  return card("Counter copy · दाम की पर्ची","08 DEC 2026",
    '<div class="inputs">'+opts("brand","Brand / ब्रांड",[["Calpol","Calpol 500 · standard tablet"],["unknown","Unreadable brand / अस्पष्ट नाम"]],state.brand)+num("units","Tablets / गोलियाँ",state.sheetUnits,1,999)+'</div>'+
    (matched?row("PMBI #23 · Paracetamol 500 mg","10 per pack · ₹6.56 public MRP",s.packs+" × ₹6.56")+ledger(tile("WHOLE PACKS / पूरे पैक",money(s.total),s.packs+" packs for "+state.sheetUnits+" tablets"),tile("COMPARABLE DIFFERENCE",money(s.brand-s.total),"Fictional brand quote "+money(s.brand),true)):msg("warning","Unmatched / नाम अपुष्ट","Excluded from the price difference."))+
    source("Additional unreadable line · unresolved / अस्पष्ट पंक्ति अलग। "+link("PMBI",pmbi))+
    actions(act("sheet","Update","हिसाब करें"),act("print","Print sheet","पर्ची छापें",true),'<a class="btn alt" href="offline-brand-index.zip" download>Offline brands / ऑफ़लाइन सूची ↓</a>'));
}
function liquidPanel(){
  const a=Math.ceil(state.liquidNeed/60),b=Math.ceil(state.liquidNeed/100);
  return card("Cetirizine syrup · सेटिरिज़िन सिरप","ORAL / मुँह से",
    '<div class="inputs">'+num("volume","Required mL / ज़रूरत",state.liquidNeed,1,2000)+opts("concentration","Second bottle / दूसरी बोतल",[["5","5 mg / 5 mL"],["10","10 mg / 5 mL"]],state.otherStrength)+'</div>'+
    (state.otherStrength==="5"?ledger(tile("60 mL · PMBI #239",money(a*1341),a+" × ₹13.41 · "+(a*60-state.liquidNeed)+" mL left / शेष"),tile("100 mL · SAMPLE OFFER",money(b*2400),b+" × ₹24 · "+(b*100-state.liquidNeed)+" mL left / शेष",true)):
    msg("warning","Different concentration · सांद्रता अलग","Price comparison blocked. फ़ार्मासिस्ट से जाँचें।"))+
    source("Same ingredient, concentration, route and form. "+link("PMBI",pmbi))+actions(act("liquid","Compare bottles","बोतलें मिलाएँ")));
}
function billPanel(){
  if(!state.bill)return card("Strip check · स्ट्रिप जाँच","AT PICKUP / काउंटर",
    ledger(tile("PRESCRIBED / पर्चा","500 mg","Paracetamol tablet"),tile("PRINTED / स्ट्रिप","650 mg","Paracetamol tablet",true))+
    msg("warning","Strength differs · ताकत अलग है","Show the pharmacist before accepting this pack. लेने से पहले जाँच कराएँ।")+
    actions(act("bill","Read sample bill","नमूना बिल जाँचें")));
  const exact=state.billStrength==="500"&&state.billDate==="2026-04-02",base=93*state.billUnits,limit=Math.round(base*(100+state.tax)/100);
  return card("Pharmacy bill · दुकान का बिल","SEPARATE RECEIPT / अलग बिल",
    '<div class="inputs">'+opts("billStrength","Paracetamol tablet",[["500","500 mg"],["650","650 mg"]],state.billStrength)+input("billDate","Purchase / तारीख",state.billDate,"date")+num("billUnits","Tablets / गोलियाँ",state.billUnits,1,200)+'</div>'+
    '<div class="inputs">'+num("billPaid","Paid (paise) / भुगतान",state.billPaid,1,100000)+num("tax","Receipt tax % / कर",state.tax,0,28)+'</div>'+
    (exact?msg("info","₹0.93 × "+state.billUnits+" + "+state.tax+"% = "+money(limit),money(state.billPaid)+" paid · "+money(Math.max(0,state.billPaid-limit))+" above comparison / अंतर"):
    msg("warning","Unverified / आदेश की पुष्टि नहीं","This case contains one reviewed purchase date and formulation."))+
    source(link("Scanned receipt / बिल चित्र","case-bill.png")+" &nbsp;·&nbsp; "+link("NPPA S.O. 1575(E), row 573",order)+" &nbsp;·&nbsp; "+link("Pharma Jan Samadhan / शिकायत",complaint))+
    actions(act("checkbill","Check amount","बिल मिलाएँ")));
}
function batchPanel(){
  const exact=state.batch.trim().toUpperCase()==="KA1334"&&state.maker==="KAPL";
  return card("Quality notice · गुणवत्ता सूचना","ARCHIVE / पुराना रिकॉर्ड",
    row("Paracetamol tablet IP 500 mg","May 2025 CDSCO bulletin · item 56","")+
    '<div class="inputs">'+input("batch","Batch / बैच",state.batch)+opts("maker","Manufacturer / निर्माता",[["KAPL","Karnataka Antibiotics & Pharmaceuticals"],["other","Different manufacturer / अन्य"]],state.maker)+'</div>'+
    (state.lotNotice?msg(exact?"warning":"info",exact?"Exact batch · Not of Standard Quality":"No match in loaded notice / मिलान नहीं",exact?"KA1334 · test observation: Description · CDTL Indore":"Check the latest official notices with the pharmacist."):source("Search the product, manufacturer and batch together."))+
    (state.watch?source("✓ Local watch / सहेजा बैच · "+esc(state.watch)): "")+
    (state.bulletin?msg("info",state.watch==="KAPL / KA1334"?"Saved batch found in May bulletin · सहेजे बैच पर सूचना":"No saved match · सहेजे बैच से मिलान नहीं","Archive replay · bulletin checked on this device / इस यंत्र पर जाँच।"):"")+
    actions(act("batch","Check notice","सूचना मिलाएँ"),act("watch","Watch batch","बैच सहेजें",true),...(state.watch?[act("bulletin","Load bulletin","नई सूची पढ़ें",true)]:[]),link("CDSCO notice",alertPdf)));
}
function refillPanel(){
  const deadline=12,ok=state.arrival<deadline;
  return card("Refill calendar · दवा फिर लें","DECEMBER 2026",
    row("Medicine A · दवा A","6 tablets ÷ recorded 2/day = 3 days","09–11 Dec")+
    row("Medicine B · दवा B","10 tablets ÷ recorded 2/day = 5 days","09–13 Dec")+
    (state.refill?ledger(tile("PICKUP / साथ लें",ok?"₹56 + ₹0":"Too late","Both packs · "+state.arrival+" Dec · "+(ok?"within supply":"after supply")),tile("DELIVERY / घर पर","₹48 + ₹15","13 Dec · misses first refill",true)):
      msg("info","First supply ends 11 Dec · पहले 11 दिसंबर","Choose a full-quantity option that arrives before the next dose is due."))+
    '<div class="inputs">'+opts("arrival","Pickup date / लेने की तारीख",[["11","11 Dec"],["13","13 Dec"]],state.arrival)+'</div>'+
    actions(act("refill","Compare pickup and delivery","दोनों विकल्प जाँचें")));
}
const profileOptions=[["kidney","Kidney history","गुर्दे की बीमारी"],["allergy","Allergies","एलर्जी"],["pregnancy","Pregnancy","गर्भावस्था"],["current","Current medicines","चल रही दवाएँ"]];
function contextPanel(){
  return card("Care context · स्वास्थ्य संदर्भ","OPTIONAL / वैकल्पिक",
    '<div class="cap">FOR THE PHARMACIST / फ़ार्मासिस्ट के लिए</div><div class="chips" style="margin:12px 0">'+profileOptions.map(([id,e,h])=>btn("flag-"+id,(state.context.includes(id)?"✓ ":"")+txt(e,h),!state.context.includes(id))).join("")+'</div>'+
    (state.context.length?msg("info","Review checklist / जाँच सूची",profileOptions.filter(x=>state.context.includes(x[0])).map(x=>esc(x[1])+" · "+esc(x[2])).join(" &nbsp;|&nbsp; ")):
    source("Add the details you want to discuss. जो बताना चाहें, वही चुनें।"))+
    (state.scheme?msg("positive","PM-JAY · hospital care / अस्पताल","Check eligibility and empanelled hospitals with the official programme. Routine outpatient stock is verified separately."):
    row("Care setting, age and cover","इलाज की जगह, उम्र और मौजूदा कवर",""))+
    actions(act("scheme","Hospital scheme guide","अस्पताल योजना"),link("PM-JAY",officialScheme),link("Medicine information",nhs)));
}
function panel(id){
  if(id==="opening"||id==="close")return "";
  if(id==="read")return card("Prescription reader · पर्चा पढ़ें","LOCAL OCR / स्थानीय",
    (state.read.length?state.read.map((line,i)=>'<div class="line"><label class="rxfield">Line '+(i+1)+' / पंक्ति<input class="rxedit" id="rx'+i+'" value="'+esc(line)+'" maxlength="110" '+(state.approved?'readonly':'')+'></label></div>').join(""):
    '<img class="paperImage" src="case-prescription.png" alt="Synthetic printed prescription for fifteen paracetamol and ten cetirizine tablets">')+
    (state.readWarning?msg("warning","Line needs review · पंक्ति जाँचें","The fixed case uses the two printed quantities. Recheck the paper or use the finder for a different basket."):"")+
    (state.approved?msg("positive","2 lines confirmed · दोनों पंक्तियाँ पुष्ट","Exact medicine and quantity checked against the paper."):
    actions(state.read.length?act("approve","Confirm both lines","दोनों पंक्तियाँ जाँचीं"):act("read","Read photo locally","फ़ोटो पढ़ें"))));
  if(id==="review")return card("Pharmacist review · फ़ार्मासिस्ट जाँच","SYNTHETIC CROP",
    '<img class="inkImage" src="unclear-line.png" alt="Synthetic handwriting where the suffix after Solvin is unclear">'+
    row("Solvin … ?","Suffix unreadable / आख़िरी शब्द अस्पष्ट","?")+row("Solvin Cold Tablet","Combination product / मिश्रित घटक","≠")+
    (state.review?msg("warning","Prescriber clarification requested · डॉक्टर से पुष्टि","0 lines added · Basket unchanged / सूची में कोई नई दवा नहीं।"):actions(act("review","Ask for clarification","डॉक्टर से पुष्टि"))));
  if(id==="privacy")return card("Private text preview · निजी पाठ","CPU · ONNX INT8",
    '<div class="cap">SYNTHETIC EXTRACT / नमूना पाठ</div><div class="maskText">'+(state.masked?esc(state.masked).replace(/&lt;([^&]+)&gt;/g,"<mark>[$1]</mark>"):esc(sampleText))+'</div>'+
    (state.masked?msg("positive",esc(state.entities.length)+" identifiers masked · पहचान छिपी","PERSON + EMAIL_ADDRESS · medicine and quantity retained."):
      actions(act("mask","Mask personal details","पहचान छिपाएँ")))+source("Text preview only • photo sharing requires separate review and consent."));
  if(id==="context")return contextPanel();
  if(id==="stock")return deskPanel();
  if(id==="trip"){
    const second=state.split+state.fare*100, cheapest=Math.min(state.one,second);
    if(state.route)return card("Pickup route · लेने का रास्ता","FICTIONAL SHOP / नमूना",
      flow([["घर / Home","start"],["Gomti Care","collect both"],["घर / Home","return"]])+
      msg("positive","Pickup hold accepted · 90 मिनट","Both prescribed medicines are on the pickup list. पर्चे की दोनों दवाएँ सूची में हैं।")+
      row("Basket total · पूरे पर्चे की कीमत","First return fare ₹0 / पहली यात्रा का किराया शून्य",money(state.one))+
      source("Schematic route for fictional inventory. Real partner directions appear with a reported address."));
    return card("Trip comparison · यात्रा का हिसाब","₹60 BUDGET",
      ledger(tile("ONE STOP / एक दुकान",money(state.one),state.reply==="yes"?"Gomti Care · 2 × ₹18 + ₹20":"Fresh complete quote"),tile("TWO STOPS / दो दुकानें",money(second),money(state.split)+" medicine + "+money(state.fare*100)+" travel",true))+
      msg("positive",money(6000-cheapest)+" left · बजट में शेष","Round trip starts at ₹0 in this worked example.")+
      '<div class="inputs">'+num("fare","Extra-stop fare ₹ / अतिरिक्त किराया",state.fare,0,200)+'</div>'+
      actions(act("fare","Recalculate","फिर गिनें"),state.reply!=="yes"?act("verify","View stock check","स्टॉक की जाँच",true):!state.hold?act("hold","Request pickup","दवा अलग रखने को कहें",true):state.hold==="pending"?act("accept","Shop accepts hold","दुकान की पुष्टि"):act("route","Pickup route","लेने का रास्ता",true))+
      (state.hold==="pending"?source("Request sent to the sample desk · दुकान की पुष्टि बाक़ी।"):state.hold?msg("positive","Pickup hold accepted · दवा अलग रखी गई","90 minutes · fictional counter / नमूना दुकान"):""));
  }
  if(id==="sheet")return sheetPanel();
  if(id==="liquid")return liquidPanel();
  if(id==="bill")return billPanel();
  if(id==="batch")return batchPanel();
  if(id==="cabinet")return card("Current medicines · चल रही दवाएँ","SOURCE-LINKED",
    '<div class="chips">'+btn("combo",(state.combo?"✓ ":"")+"Calpol + Solvin Cold",!state.combo)+btn("war",(state.war?"✓ ":"")+"Warfarin + ibuprofen",!state.war)+'</div>'+
    (state.cab&&state.combo?msg("warning","Paracetamol appears twice · घटक दो बार","Calpol 500 + combination cold tablet. Ask the pharmacist to review both labels."):"")+
    (state.cab&&state.war?msg("warning","Interaction to review · परस्पर असर","NHS lists ibuprofen among medicines that can affect warfarin. फ़ार्मासिस्ट से जाँच कराएँ।"):"")+
    (!state.cab?row("Check ingredients across brands","ब्रांड के साथ सभी सक्रिय घटक जाँचें",""):"")+
    actions(act("cab","Check selected products","चुनी दवाएँ जाँचें"),link("NHS • warfarin",warfarin))+source(link("NPPA • combination formula","https://nppa.gov.in/storage/uploads/tender/597108c46b8f5f654e78e599459796f1.pdf")));
  if(id==="refill")return refillPanel();
  if(id==="restock"&&state.district)return card("District coverage · ज़िला रिपोर्ट","LUCKNOW SADAR",
    ledger(tile("RESPONDED / जवाब","1 of 3","1 sold-out observation / स्टॉक ख़त्म"),tile("UNKNOWN / अज्ञात","2 shops","No report from these pharmacies",true))+
    msg("info","Latest report per shop and formulation","Coverage travels with every shortage count. रिपोर्ट की पहुँच साथ दिखाई जाती है।")+
    actions(act("desk","Back to pharmacy","दुकान पर लौटें",true)));
  if(id==="restock")return card("Pharmacy desk · दुकान का स्टॉक","TRAINING INVENTORY",
    row("Invoice received · खरीद बिल","24 packs delivered / 24 पैक आए","24")+
    '<div class="inputs">'+num("count","On shelf / शेल्फ पर",state.count,0,999)+num("target","Target / लक्ष्य",state.target,1,999)+num("discount","Discount % / छूट",state.discount??10,0,100)+'</div>'+
    (state.order?msg("positive","Restock draft · "+state.order.packs+" packs / पैक","Count "+state.order.count+" · target "+state.order.target+" · reviewed sale price "+money(state.order.price??1800)+"/pack."):
    source("Sample pack MRP ₹20 · confirm the discounted sale price with the shelf count."))+
    actions(act("restock","Save restock draft","भरपाई मसौदा"),act("district","District coverage","ज़िले की रिपोर्ट",true)));
  if(id==="architecture")return card("Request and reply · अनुरोध और उत्तर","DATA FLOW",
    flow([["Citizen / नागरिक","PWA · Android"],["FastAPI","LangGraph router"],["Read & review","OCR · Whisper · PII"]])+
    flow([["Exact pack","5 identity fields"],["Trip solver","whole packs + fare"],["Citizen quote","price + provenance"]])+
    (state.guide?flow([["Shop button","signed webhook"],["PostgreSQL","commit report"],["Redis → SSE","refresh quote"]]):
      msg("info","pgvector → sourced guidance · OSRM → road distance","Private pharmacist crop access expires after 15 minutes."))+
    actions(act("architecture","Trace shop reply","दुकान का उत्तर देखें")));
  if(id==="scale")return card("Two measured runs · दो माप","LOCAL EVIDENCE",
    flow([["16 clients","concurrent pgbench"],["PgBouncer","transaction pool = 4"],["4 backends","16/16 committed"]])+
    ledger(tile("WARM SEARCH","64 / 64","8 concurrent · all returned"),tile("TAIL LATENCY","190 ms","p95 · median 66 ms",true))+
    msg("info","12 h available · 6 h sold out · 2 h cooldown","Redis wakes subscribers; durable stock survives a cache outage.")+
    source("The pool probe and the application search run are separate workloads."));
  if(id==="voice"&&state.dubbing)return card("Record your team · अपनी आवाज़ लगाएँ","FILM NARRATION",
    row("1 · Record a WAV from time zero","कैप्शन के समय पर शुरुआत से एक पूरी WAV रिकॉर्ड करें।","WAV")+
    row("2 · Open the submission folder","इसी फ़ोल्डर में रिकॉर्डिंग team.wav नाम से रखें।","")+
    '<div class="codebox">python voiceover.py team.wav DawaGhar-team.mp4</div>'+
    msg("positive","New MP4 · नई आवाज़ वाली फ़िल्म","Keeps the picture, captions and music bed. FFmpeg must be available on PATH."));
  if(id==="voice")return card("Voice settings · आवाज़ सेटअप","SERVER + PHONE",
    '<div class="codebox">.&#92;.pilot&#92;Scripts&#92;Activate.ps1<br>python -m pip install -r requirements-voice.txt<br>python tools/prepare_whisper.py<br>.&#92;start.ps1</div>'+
    row("Finder → हिन्दी → माइक्रोफ़ोन","localhost or HTTPS · 20 seconds per clip","🎙")+
    (state.voice?'<div class="inputs">'+input("transcript","Whisper transcript / जो सुना, उसे जाँचें",state.transcript)+'</div>'+actions(act("playquery","Read checked text","जाँचा पाठ सुनें")):actions(act("voice","Transcribe Hindi clip","हिन्दी आवाज़ पढ़ें")))+
    actions(act("dubbing","Use your team’s voice in the film","फ़िल्म में अपनी आवाज़",true)));
  return "";
}
const appScreens={
  read:["finder.webp","Citizen finder · नागरिक ऐप","Type, speak or photograph","लिखें, बोलें या पर्चे की फ़ोटो लें।","Guest search works in Hindi and English."],
  review:["handwriting.webp","Pharmacist review · पर्चा जाँच","Crop one uncertain line","केवल चुना हिस्सा साझा करें।","A shared crop expires in 15 minutes."],
  context:["android.webp","Android · ऑफ़लाइन ऐप","A guide on the phone","बिना इंटरनेट दवा संबंधी जानकारी।","Printed OCR, cabinet, refills and the UP directory run offline."],
  trip:["confirmed-trip.webp","Citizen readback · नागरिक को नतीजा","The actual app re-quoted the basket","दुकान की पुष्टि के बाद ₹56।","Separate citizen readback through the normal quote API."],
  cabinet:["illness.webp","Illness topics · बीमारी की जानकारी","Search 28 bilingual topics","डॉक्टर से बात के लिए नोट तैयार करें।","Official patient guides and the existing prescription stay within reach."],
  refill:["records.webp","Private records · निजी पर्चे","A saved prescription starts a search","पुराने पर्चे से दवा फिर खोजें।","Guest discovery and signed-in personal records have separate access."],
  restock:["district.webp","District reports · ज़िले की रिपोर्ट","One response from three shops","दो दुकानों की स्थिति अज्ञात है।","District, tehsil, facility filters and a downloadable CSV."],
  voice:["finder.webp","Citizen finder · नागरिक ऐप","Speak, edit, confirm, listen","बोलें, शब्द जाँचें, फिर सुनें।","Browser microphone on HTTPS or localhost."]
};
let showingNative=false;
function nativePanel(id){
  const [image,label,title,hi,note]=appScreens[id],wide=["trip","restock"].includes(id);
  return '<div class="nativeView '+(wide?'wide':'')+'"><div class="nativeMedia"><img src="screens/'+image+'" alt="'+esc(label)+'"></div><div class="nativeCopy"><div class="cap">DAWAGHAR · APP CAPTURE</div><div class="mid">'+esc(title)+'</div><p>'+esc(hi)+'</p><div class="fine">'+esc(note)+'</div></div></div>';
}
function draw(){
  const [id,section,title,sub,en,hi,theme]=pages[page];
  $("stage").className=theme+(id==="close"?" closing":"");$("section").textContent=section;
  $("title").textContent=state.lang==="hi"?sub:title;$("sub").textContent=state.lang==="hi"?title:sub;
  $("storyNote").innerHTML='<div class="storyNote">'+esc(state.lang==="hi"?hi:en)+'</div>';
  $("panel").innerHTML=showingNative&&appScreens[id]?nativePanel(id):panel(id);$("foot").textContent=hints[id];$("chapters").value=id;
  $("edition").textContent=id==="close"?"TEAM RAG   /   ADITYA SINGH CHANDEL  ·  ESHANT GUPTA":"TEAM RAG   /   AI KAUSHAL 2026";
  $("native").hidden=!appScreens[id];$("native").textContent=showingNative?"Case / केस पर लौटें":"App screen / ऐप देखें";
  $("language").textContent=state.lang==="hi"?"English first":"हिन्दी पहले";document.documentElement.lang=state.lang;
  $("back").disabled=page===0;$("next").disabled=page===pages.length-1;
}
function go(id){
  const index=pages.findIndex(p=>p[0]===id);if(index<0)return;
  window.caseMotion?.clear();page=index;pageEpoch++;showingNative=false;draw();notify("");
}
function printSheet(){
  document.getElementById("printout")?.remove();
  const d=document.createElement("article");d.id="printout";d.hidden=true;const s=priceSheet(),matched=s.total!==null;
  d.innerHTML='<h1>DawaGhar · दवाघर</h1><h2>Counter price sheet / दवा की दाम पर्ची</h2><p>8 December 2026 · PMBI snapshot / जन औषधि सूची। दुकान का स्टॉक जाँचें।</p><table><tr><th>Written brand / नाम</th><th>Exact public match / कोड</th><th>Quantity / मात्रा</th><th>Whole-pack cost / कीमत</th></tr><tr><td>'+esc(matched?"Calpol 500 standard tablet":"Unclear brand / अस्पष्ट ब्रांड")+'</td><td>'+(matched?"Paracetamol Tablets IP 500 mg · #23":"Unverified / अपुष्ट")+'</td><td>'+state.sheetUnits+'</td><td>'+(matched?s.packs+" × ₹6.56 = "+money(s.total):"Unpriced / कीमत उपलब्ध नहीं")+'</td></tr></table><p>Unresolved / अपुष्ट: one additional handwritten line, excluded.</p><p>'+(matched?"Fictional brand price "+money(s.brand)+". Comparable difference / अंतर "+money(s.brand-s.total)+".":"No comparable priced lines.")+'</p><p>PMBI · '+pmbi+'</p>';
  document.body.append(d);window.print();
}
function speak(text,lang){
  if(!("speechSynthesis" in window)){notify(txt("Device voice unavailable","यंत्र पर आवाज़ उपलब्ध नहीं"));return}
  window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=lang==="hi"?"hi-IN":"en-IN";
  const voice=speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith(lang));if(voice)u.voice=voice;
  u.onerror=()=>notify(txt("Voice unavailable. The text is on screen.","आवाज़ उपलब्ध नहीं। पाठ स्क्रीन पर है।"));speechSynthesis.speak(u);
}
async function perform(action){
  if(action.startsWith("flag-")){
    const key=action.slice(5);state.context=state.context.includes(key)?state.context.filter(x=>x!==key):[...state.context,key];return;
  }
  switch(action){
    case "read":{
      if(connected){
        const image=await fetch("case-prescription.png");const response=await fetch("/api/read-label",{method:"POST",body:await image.blob()});
        if(!response.ok)throw Error(txt("Read failed. Reopen the paper.","पढ़ने में समस्या। पर्चा दोबारा खोलें।"));
        state.read=(await response.json()).lines.map(l=>l.text);
      }else state.read=["Paracetamol 500 mg tablets Qty 15","Cetirizine 10 mg tablets Qty 10"];
      break;
    }
    case "approve":{
      state.read=state.read.map((_,i)=>$("rx"+i).value.trim());
      const expected=[/^paracetamol\s+500\s*mg\s+tablets?\s+qty\s*15$/i,/^cetirizine\s+10\s*mg\s+tablets?\s+qty\s*10$/i];
      state.approved=state.read.length===2&&state.read.every((line,i)=>expected[i].test(line));
      state.readWarning=!state.approved;break;
    }
    case "review":state.review=true;break;
    case "mask":{
      const data=connected?await api("/case/mask",{text:sampleText}):{text:sampleMask,entities:["PERSON","EMAIL_ADDRESS"]};
      state.masked=data.text;state.entities=data.entities;break;
    }
    case "scheme":state.scheme=true;break;
    case "ask":{
      if(connected){const r=await room();await api("/api/"+r.room+"/checks",{shop:0,product:1,units:10});await updateQuote()}
      state.asked=true;break;
    }
    case "yes":case "no":{
      if(!state.asked||state.reply)return;
      if(connected){const r=await room();await api("/case/reply",{room:r.room,operator:r.operator,available:action==="yes"});await updateQuote()}
      else state.one=action==="yes"?5600:7600;
      state.reply=action;break;
    }
    case "fare":state.fare=number("fare",0,200);break;
    case "verify":go("stock");break;
    case "hold":if(state.reply==="yes")state.hold="pending";break;
    case "accept":if(state.hold==="pending")state.hold="accepted";break;
    case "route":if(state.hold==="accepted")state.route=true;break;
    case "sheet":state.sheetUnits=number("units",1,999);state.brand=$("brand").value;break;
    case "print":state.sheetUnits=number("units",1,999);state.brand=$("brand").value;printSheet();break;
    case "liquid":state.liquidNeed=number("volume",1,2000);state.otherStrength=$("concentration").value;break;
    case "bill":{
      if(connected){
        const image=await fetch("case-bill.png");
        const response=await fetch("/case/bill-read",{method:"POST",body:await image.blob()});
        if(!response.ok)throw Error(txt("Could not read the sample bill","बिल पढ़ा नहीं गया"));
        const {text}=await response.json();
        const qty=text.match(/Quantity:\s*(\d+)/i),tax=text.match(/Tax rate:\s*(\d+)/i),paid=text.match(/INR\s*(\d+)[.,](\d{2})/i);
        if(!qty||!tax||!paid||!/Paracetamol\s+500\s*mg/i.test(text)||!/02\s+Apr\s+2026/i.test(text))throw Error(txt("Read uncertain. Check the original receipt.","बिल अस्पष्ट है। मूल बिल जाँचें।"));
        state.billUnits=Number(qty[1]);state.tax=Number(tax[1]);state.billPaid=Number(paid[1])*100+Number(paid[2]);
      }
      state.bill=true;break;
    }
    case "checkbill":{
      const paid=number("billPaid",1,100000),tax=number("tax",0,28),units=number("billUnits",1,200);
      state.billPaid=paid;state.tax=tax;state.billUnits=units;state.billStrength=$("billStrength").value;state.billDate=$("billDate").value;break;
    }
    case "batch":case "watch":{
      const batch=$("batch").value.trim().toUpperCase();
      if(!/^[A-Z0-9-]{2,24}$/.test(batch))throw Error(txt("Enter a batch code","बैच कोड दर्ज करें"));
      state.batch=batch;state.maker=$("maker").value;state.lotNotice=true;
      if(action==="watch"){state.watch=state.maker+" / "+batch;save("watch",state.watch)}
      break;
    }
    case "bulletin":state.bulletin=true;break;
    case "combo":state.combo=!state.combo;break;
    case "war":state.war=!state.war;break;
    case "cab":state.cab=true;break;
    case "refill":state.arrival=Number($("arrival").value);state.refill=true;break;
    case "restock":{
      const c=number("count",0,999),t=number("target",1,999),d=number("discount",0,100);state.count=c;state.target=t;state.discount=d;
      state.order={count:c,target:t,packs:Math.max(0,t-c),price:20*(100-d)};save("order",state.order);break;
    }
    case "district":state.district=true;break;
    case "desk":state.district=false;break;
    case "architecture":state.guide=true;break;
    case "voice":{
      let transcript="पेरासिटामूल 500 मिली ग्राम";
      if(connected){
        const clip=await fetch("hindi-query.wav");const r=await fetch("/api/voice/transcribe?language=hi",{method:"POST",body:await clip.blob()});
        if(!r.ok)throw Error(txt("Whisper is unavailable. Use text or prepare the model.","व्हिस्पर उपलब्ध नहीं। लिखें या मॉडल लगाएँ।"));
        transcript=(await r.json()).text;
      }
      state.transcript=transcript;state.voice=true;break;
    }
    case "playquery":state.transcript=$("transcript").value;if(!film)speak(state.transcript,"hi");break;
    case "dubbing":state.dubbing=true;break;
  }
}
async function clickAction(action){
  if(busy)return;busy=true;const epoch=pageEpoch;
  try{await perform(action);if(epoch===pageEpoch){draw();notify("")}}
  catch(error){notify(error.message);if(film)throw error}
  finally{busy=false}
}
$("panel").addEventListener("click",e=>{const b=e.target.closest("[data-do]");if(b)clickAction(b.dataset.do)});
$("chapters").innerHTML=pages.map(p=>'<option value="'+p[0]+'">'+esc(p[2])+" · "+esc(p[3])+'</option>').join("");
$("chapters").onchange=e=>go(e.target.value);
$("back").onclick=()=>go(pages[Math.max(0,page-1)][0]);
$("next").onclick=()=>go(pages[Math.min(page+1,pages.length-1)][0]);
$("language").onclick=()=>{state.lang=state.lang==="hi"?"en":"hi";draw()};
$("native").onclick=()=>{showingNative=!showingNative;draw()};
const diagramButton=document.createElement("button");diagramButton.textContent="Diagram / आरेख";$("controls").insertBefore(diagramButton,$("language"));
diagramButton.onclick=()=>window.caseMotion.play();
const syncDiagram=()=>{diagramButton.hidden=!["trip","scale","architecture"].includes(pages[page][0])};
new MutationObserver(syncDiagram).observe($("title"),{childList:true,subtree:true});
$("listen").onclick=()=>speak([pages[page][state.lang==="hi"?3:2],pages[page][state.lang==="hi"?5:4]].join(". "),state.lang);
$("restart").onclick=()=>{if(busy)return;state=fresh();session=null;go("opening")};
// The director uses the same actions and inputs as the interactive case.
window.caseDemo={go,clickAction,captions,native(on){showingNative=on;draw()},get current(){return pages[page][0]},get busy(){return busy}};
go(location.hash.slice(1)||"opening");draw();
