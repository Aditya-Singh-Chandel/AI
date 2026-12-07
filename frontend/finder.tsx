import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { KendraDirectory } from "./directory";

type Product = {code: string | null; name: string; pack?: string; reference?:string; maker?:string; composition?:string; mrp?:number; retired?:boolean};
type References = {matches:Product[]; similar:Product[]; name_only:Product[]};
const emptyReferences:References={matches:[],similar:[],name_only:[]};
function prescriptionLines(text:string){
  return text.replace(/([^\n])(?=(?:G|Tab|Cap|Inj)\.\s+[A-Z])/g,"$1\n")
    .split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
}
function searchableLine(s:string){
  return s.replace(/^\s*(?:[-•]|\d+[.)]\s+)\s*/,"").replace(/^(?:g|tab|cap|inj)\.\s*/i,"")
    .replace(/\s+qty\.?\s*[:=]?\s*\d+\s*$/i,"").trim();
}
type Profile = {username: string | null; demo: boolean; medicines: (Product & {id: number})[]};
type Shop = {name: string; address: string; phone: string | null; sample?: boolean; price: number | null; observed: number | null; status: "available" | "sold_out" | "unconfirmed"};
type T = (en: string, hi: string) => string;
const guest: Profile = {username:null, demo:false, medicines:[]};
const aliases: Record<string,string> = {
  "पैरासिटामोल":"paracetamol", "पैरासिटामॉल":"paracetamol", "पेरासिटामोल":"paracetamol",
  "सेटिरिज़िन":"cetirizine", "मेटफॉर्मिन":"metformin", "एम्लोडिपिन":"amlodipine", "एटोरवास्टेटिन":"atorvastatin",
  "आइबुप्रोफेन":"ibuprofen", "अमोक्सिसिलिन":"amoxicillin", "पैंटोप्राज़ोल":"pantoprazole", "टैबलेट":"tablet", "गोली":"tablet",
  "मिलीग्राम":"mg", "एसआर":"sr", "कैप्सूल":"capsule", "सिरप":"syrup"
};
function words(value: string) {
  let normalized=value.normalize("NFC").toLowerCase().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966))
    .replace(/मि[.\s]*ग्रा\.?/g,"mg").replace(/cetrizine/g,"cetirizine").replace(/(\d)([a-z])/g,"$1 $2");
  for(const [hi,en] of Object.entries(aliases)) normalized=normalized.split(hi.normalize("NFC")).join(en);
  return normalized.match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? [];
}
class ApiError extends Error {constructor(public status: number){super("Request failed");}}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r=await fetch(path,{...init,cache:"no-store"});
  if(!r.ok) throw new ApiError(r.status);
  return r.json();
}
const post = (data:unknown):RequestInit => ({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});

function Modal({title,close,children,t}:{title:string;close:()=>void;children:React.ReactNode;t:T}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal();},[]);
  return <dialog ref={ref} className="finderDialog" onCancel={e=>{e.preventDefault();close();}}><div className="dialogHeading"><h2>{title}</h2><button type="button" onClick={close} aria-label={t("Close","बंद करें")}>×</button></div>{children}</dialog>;
}

function SignIn({t,done,close}:{t:T;done:(profile:Profile)=>void;close:()=>void}) {
  const [register,setRegister]=useState(false), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError("");
    const values=Object.fromEntries(new FormData(e.currentTarget));
    try {done(await api<Profile>("/citizen-api/"+(register?"register":"login"),post(values)));}
    catch(e){setError(e instanceof ApiError && e.status===401?t("Check your user ID and password.","यूज़र आईडी और पासवर्ड जाँचें।"):e instanceof ApiError && e.status===409?t("Choose another user ID.","दूसरी यूज़र आईडी चुनें।"):t("Could not connect. Try again.","कनेक्शन नहीं हुआ। फिर प्रयास करें।"));}
    finally{setBusy(false);}
  }
  return <Modal title={register?t("Create your account","खाता बनाएँ"):t("Sign in","साइन इन करें")} close={()=>{if(!busy)close();}} t={t}>
    <p>{t("Keep your medicine list for your next visit.","अगली बार के लिए अपनी दवाओं की सूची सहेजें।")}</p>
    <form onSubmit={submit}><label>{t("User ID","यूज़र आईडी")}<input name="username" autoComplete="username" required minLength={3} maxLength={48} pattern={"[A-Za-z0-9_.\\-]{3,48}"} autoCapitalize="none"/></label>
    <label>{t("Password","पासवर्ड")}<input name="password" autoComplete={register?"new-password":"current-password"} type="password" minLength={8} maxLength={128} required/></label>
    {register && <small>{t("Use letters, digits, dots, dashes or underscores for your ID. Use at least eight characters for your password.","आईडी में अंग्रेज़ी अक्षर, अंक, बिंदु, डैश या अंडरस्कोर रखें। पासवर्ड कम से कम आठ अक्षर का हो।")}</small>}
    {error && <p role="alert">{error}</p>}<button className="solid" disabled={busy}>{register?t("Create account","खाता बनाएँ"):t("Sign in","साइन इन करें")}</button></form>
    <button className="textBtn" disabled={busy} onClick={()=>{setRegister(!register);setError("");}}>{register?t("Use an existing account","मौजूदा खाते से साइन इन करें"):t("Create a personal account","अपना खाता बनाएँ")}</button>
  </Modal>;
}

function PhotoSearch({t,close,use}:{t:T;close:()=>void;use:(lines:string[])=>void}) {
  const [file,setFile]=useState<File|null>(null), [cloud,setCloud]=useState(false), [busy,setBusy]=useState(false);
  const [flags,setFlags]=useState({gemini_configured:false,windows_ocr_host:false}), [draft,setDraft]=useState(""), [message,setMessage]=useState("");
  useEffect(()=>{api<typeof flags>("/api/capabilities").then(setFlags).catch(()=>{});},[]);
  const [preview,setPreview]=useState(""), [top,setTop]=useState(0), [bottom,setBottom]=useState(100);
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);setPreview(url);setTop(0);setBottom(100);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  const lines=prescriptionLines(draft);
  async function read(){
    if(!file)return;
    setBusy(true);setMessage("");
    try{
      let body:Blob=file;
      if(file.size>5000000){
        const bitmap=await createImageBitmap(file);
        const canvas=document.createElement("canvas");
        const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
        body=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error()),"image/jpeg",.92));
      }
      const data=await api<{text:string}>("/api/read-label?"+new URLSearchParams({cloud:String(cloud),top:String(top),bottom:String(bottom)}),{method:"POST",body});
      setDraft(prescriptionLines(data.text).join("\n"));
    }catch(e){setMessage(e instanceof ApiError && e.status===413?t("Choose an image under 5 MB.","5 MB से छोटी तस्वीर चुनें।"):t("Could not read the image. Type the name from the pack below.","तस्वीर नहीं पढ़ी जा सकी। नीचे पैक पर लिखा नाम भरें।"));}
    finally{setBusy(false);}
  }
  return <Modal title={t("Read a prescription or label","पर्चा या लेबल पढ़ें")} close={close} t={t}>
    <p>{t("Choose a clear photo of the medicine name and strength. Keep personal details outside the photo.","दवा के नाम और शक्ति की साफ़ तस्वीर चुनें। निजी जानकारी तस्वीर से बाहर रखें।")}</p>
    <label>{t("Label photo","लेबल की तस्वीर")}<input type="file" accept="image/*" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setCloud(false);setDraft("");setMessage("");}}/></label>
    {preview&&<details><summary>{t("Preview and crop photo","तस्वीर देखें और हिस्सा चुनें")}</summary>
      <div className="rxPreview"><img src={preview} alt={t("Your prescription","आपका पर्चा")}/><div style={{top:top+"%",bottom:(100-bottom)+"%"}}/></div>
      <label>{t("Crop from top","ऊपर से काटें")}<input disabled={busy} type="range" min="0" max={bottom-1} value={top} onChange={e=>setTop(Number(e.target.value))}/></label>
      <label>{t("Lower edge","निचला किनारा")}<input disabled={busy} type="range" min={top+1} max="100" value={bottom} onChange={e=>setBottom(Number(e.target.value))}/></label></details>}
    {flags.gemini_configured && <label className="consent"><input type="checkbox" checked={cloud} disabled={busy||!file} onChange={e=>setCloud(e.target.checked)}/>{t("Send this photo to Google Gemini to read it","इस तस्वीर को पढ़ने के लिए Google Gemini को भेजें")}</label>}
    <button onClick={read} disabled={busy||!file||(!flags.windows_ocr_host&&!cloud)}>{busy?t("Reading…","पढ़ा जा रहा है…"):t("Read label","लेबल पढ़ें")}</button>
    {message && <p role="status">{message}</p>}<label>{t("Check each line against your photo. Keep one medicine per line.","तस्वीर से हर पंक्ति मिलाएँ। एक पंक्ति में एक दवा रखें।")}<textarea rows={4} maxLength={1500} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
    <button className="solid" disabled={busy||!lines.length||lines.some(s=>s.length>240)} onClick={()=>use(lines)}>{t("Search reviewed medicines","जाँची हुई दवाएँ खोजें")}{lines.length>0&&" ("+lines.length+")"}</button>
    <a className="fullRx" href="/?scan=1">{t("Review a multi-line prescription","कई दवाओं वाला पर्चा जाँचें")}</a>
  </Modal>;
}

function Availability({product,t,lines}:{product:Product;t:T;lines:string[]}){
  const [pin,setPin]=useState(""), [checkedPin,setCheckedPin]=useState(""), [shops,setShops]=useState<Shop[]|null>(null);
  const [busy,setBusy]=useState(false), [failed,setFailed]=useState(false);
  const version=useRef(0);
  async function check(e: FormEvent){
    e.preventDefault();const seq=++version.current;setCheckedPin(pin);setBusy(true);setFailed(false);setShops(null);
    try {const list=await api<Shop[]>("/citizen-api/nearby?"+new URLSearchParams({pin,code:product.code??"",reference:product.reference??""}));if(version.current===seq)setShops(list);}
    catch{if(version.current===seq)setFailed(true);}finally{if(version.current===seq)setBusy(false);}
  }
  return <div className="availability"><form onSubmit={check}><label>{t("Where do you need it?","दवा कहाँ चाहिए?")}<input aria-label={t("Area PIN code","क्षेत्र का पिन कोड")} placeholder={t("6-digit PIN code","6 अंकों का पिन कोड")} required pattern="[1-9][0-9]{5}" maxLength={6} inputMode="numeric" value={pin} onChange={e=>{version.current++;setPin(e.target.value);setCheckedPin("");setShops(null);setBusy(false);setFailed(false);}}/></label><button className="solid" disabled={busy}>{t("Check pharmacies","दुकानें देखें")}</button></form>
    <div aria-live="polite">{failed&&<p>{t("Could not check stock. Please try again.","स्टॉक की जाँच नहीं हुई। फिर प्रयास करें।")}</p>}
    {shops && (shops.length ? shops.map(s=><article key={s.phone+s.address}><strong>{s.name}</strong><p>{s.address}{s.sample && " · "+t("Sample pharmacy","काल्पनिक दुकान")}</p>
      <p>{s.status==="available"?t("Reported available","उपलब्ध बताया गया")+" · ₹"+((s.price??0)/100).toLocaleString("en-IN")+t(" per pack"," प्रति पैक"):s.status==="sold_out"?t("Reported sold out","स्टॉक समाप्त बताया गया"):t("Call to confirm stock and price","स्टॉक और कीमत की पुष्टि के लिए फ़ोन करें")}</p>
      {s.observed && <small>{t("Shop report","दुकान की रिपोर्ट")} · {new Date(s.observed*1000).toLocaleString()}</small>} {s.phone && <a href={"tel:"+s.phone}>{t("Call","फ़ोन करें")}</a>}</article>):
      <p>{t("No current partner stock report for this PIN.","इस पिन में सहभागी दुकान से स्टॉक की ताज़ा रिपोर्ट नहीं मिली।")}</p>)}</div>
    {checkedPin&&<KendraDirectory key={checkedPin} pin={checkedPin} t={t} lines={lines}/>}
  </div>;
}

function Finder(){
  const [hi,setHi]=useState(localStorage.lang==="hi"), t:T=(en,hn)=>hi?hn:en;
  const [products,setProducts]=useState<Product[]>([]),[loadError,setLoadError]=useState(false);
  const [query,setQuery]=useState(""), [limit,setLimit]=useState(8), [selected,setSelected]=useState<Product|null>(null);
  const [profile,setProfile]=useState<Profile>(guest),[modal,setModal]=useState<"auth"|"photo"|null>(null), [notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const search=useRef<HTMLInputElement>(null), pendingSave=useRef<Product|null>(null);
  useEffect(()=>{
    api<{products:Product[]}>("/citizen-api/packs").then(x=>setProducts(x.products)).catch(()=>setLoadError(true));
    api<Profile>("/citizen-api/me").then(setProfile).catch(()=>setNotice(t("Sign-in service unavailable.","साइन इन सेवा उपलब्ध नहीं है।")));
  },[]);
  useEffect(()=>{document.documentElement.lang=hi?"hi":"en";localStorage.lang=hi?"hi":"en";},[hi]);
  const [rxLines,setRxLines]=useState<string[]>([]), [activeLine,setActiveLine]=useState(-1);
  const [refs,setRefs]=useState<{key:string;data:References;failed?:boolean}|null>(null);
  const normalized=searchableLine(query).replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966))
    .replace(/[\p{L}\p{M}]+/gu,w=>aliases[w.normalize("NFC")]??w);
  useEffect(()=>{
    if(!normalized||selected)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>api<References>("/citizen-api/references?"+new URLSearchParams({q:normalized}),{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setRefs({key:normalized,data});})
      .catch(()=>{if(!controller.signal.aborted)setRefs({key:normalized,data:emptyReferences,failed:true});}),180);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[normalized,selected]);
  const found=refs?.key===normalized?refs.data:emptyReferences;
  const askLines=rxLines.length&&activeLine>=0?rxLines:selected?[selected.name]:[];
  const index=useMemo(()=>[...profile.medicines.filter(p=>!p.code),...products].map(p=>({p,terms:words(p.name)})),[products,profile.medicines]);
  const hits=useMemo(()=>{
    const terms=words(normalized);
    if(!terms.length)return [];
    return index.filter(({p,terms:fields})=>p.code===query.trim()||terms.every(w=>fields.some(field=>/^\d/.test(w)?field===w:field.startsWith(w))))
      .sort((a,b)=>Number(b.p.code===query.trim())-Number(a.p.code===query.trim())||a.terms.length-b.terms.length).map(r=>r.p);
  },[index,normalized,query]);
  const [matchNote,setMatchNote]=useState<"strength"|"spelling"|null>(null);
  const choose=(p:Product,note:"strength"|"spelling"|null=null)=>{setMatchNote(note);setSelected(p);setNotice("");};
  const update=(s:string)=>{setSelected(null);setQuery(s);setLimit(8);setNotice("");};
  function openLines(items:string[]){
    setRxLines(items);setActiveLine(0);update(items[0]);setModal(null);search.current?.focus();
  }
  function referenceRows(rows:Product[],note:"strength"|"spelling"|null=null){
    return rows.map(p=><button className="medicineRow" key={p.reference} onClick={()=>choose(p,note)}><span><strong>{p.name}</strong>
      <small>{p.composition||t("US RxTerms reference","अमेरिकी RxTerms संदर्भ")}{p.pack?" · "+p.pack:""}</small></span><span aria-hidden="true">→</span></button>);
  }
  async function save(p:Product){
    setBusy(true);
    try{setProfile(await api<Profile>("/citizen-api/medicines",post(p)));setNotice(t("Saved to your medicines.","आपकी सूची में सहेजा गया।"));}
    catch(e){if(e instanceof ApiError&&e.status===401){setProfile(guest);pendingSave.current=p;setModal("auth");}else setNotice(t("Could not save. Try again.","सहेजा नहीं जा सका। फिर प्रयास करें।"));}
    finally{setBusy(false);}
  }
  async function remove(id:number){
    setBusy(true);try{setProfile(await api<Profile>("/citizen-api/medicines/"+id,{method:"DELETE"}));}
    catch{setNotice(t("Could not update your list.","आपकी सूची अपडेट नहीं हुई।"));}finally{setBusy(false);}
  }
  async function logout(){setBusy(true);try{await api("/citizen-api/logout",post({}));setProfile(guest);update("");}catch{setNotice(t("Could not sign out. Try again.","साइन आउट नहीं हुआ। फिर प्रयास करें।"));}finally{setBusy(false);}}
  const saved=selected&&profile.medicines.some(p=>p.code===selected.code&&(p.code!==null||p.name.toLowerCase()===selected.name.toLowerCase()));
  return <><header className="finderBar"><a href="/" className="brand"><span className="cross">✚</span>DawaGhar</a><nav>
    <button onClick={()=>{setHi(!hi);setNotice("");}}>{hi?"English":"हिन्दी"}</button>
    {profile.username?<button disabled={busy} onClick={logout}>{t("Sign out","साइन आउट")}</button>:<button className="signInBtn" onClick={()=>setModal("auth")}>{t("Sign in","साइन इन")}</button>}</nav></header>
    <main className="finderMain"><section className="searchCard"><h1>{t("Which medicine do you need?","आपको कौन सी दवा चाहिए?")}</h1>
      <p>{t("Enter the name and strength on your pack or prescription.","अपने पैक या पर्चे पर लिखा नाम और शक्ति दर्ज करें।")}</p>
      <div className="medicineInput"><span className="searchIcon" aria-hidden="true"/><input ref={search} type="search" id="medicineQuery" aria-label={t("Search medicines","दवा खोजें")} maxLength={240} autoComplete="off" placeholder={t("Search medicine name","दवा का नाम खोजें")} value={query} onPaste={e=>{const items=prescriptionLines(e.clipboardData.getData("text"));if(items.length>1 && items.every(s=>s.length<=240) && items.join("\n").length<=1500){e.preventDefault();openLines(items);}}} onChange={e=>{setActiveLine(-1);update(e.target.value);}}/></div>
      <button className="photoButton" onClick={()=>setModal("photo")}>{t("Read a prescription photo","पर्चे की तस्वीर पढ़ें")}</button>
    </section>
    {rxLines.length>0&&<section className="finderPanel rxQueue"><h2>{t("Your prescription","आपका पर्चा")}</h2><p>{t("Select a line to look it up.","खोजने के लिए एक पंक्ति चुनें।")}</p><div>{rxLines.map((line,i)=><button key={i} aria-pressed={activeLine===i} onClick={()=>{setActiveLine(i);update(line);}}>{line}</button>)}</div>
      {rxLines.length>1&&<details><summary>{t("Find a centre for this prescription","पूरे पर्चे के लिए केंद्र खोजें")}</summary><p>{t("Take all reviewed lines on one enquiry slip. Call the centre about each item before you travel.","सभी जाँची पंक्तियों की एक पूछताछ पर्ची लें। जाने से पहले केंद्र से हर दवा के बारे में पूछें।")}</p><Availability product={{code:null,name:""}} t={t} lines={rxLines}/></details>}
      <button className="textBtn" onClick={()=>{setRxLines([]);setActiveLine(-1);update("");}}>{t("Clear prescription","पर्चा हटाएँ")}</button></section>}
    {selected ? <section className="finderPanel" aria-label={t("Selected medicine","चुनी दवा")}><button className="textBtn" onClick={()=>{setSelected(null);search.current?.focus();}}>{t("← Back to search","← खोज पर वापस जाएँ")}</button>
      <h2>{selected.name}</h2><p>{selected.code?t("Jan Aushadhi catalogue","जन औषधि सूची")+" · #"+selected.code+(selected.pack?" · "+selected.pack:""):selected.reference?(selected.reference.startsWith("in:")?t("India brand index · 2022","भारत ब्रांड सूची · 2022"):t("US RxTerms","अमेरिकी RxTerms")):t("Name entered by you. Verify the exact pack with a pharmacist.","आपका दर्ज किया नाम। सही पैक की पुष्टि फार्मासिस्ट से करें।")}</p>
      {matchNote&&<p className="emptyNotice">{matchNote==="strength"?t("Only the name matched. Ask the pharmacist to verify the strength and form against your original.","केवल नाम मिला है। मूल पर्चे से शक्ति और रूप की पुष्टि फार्मासिस्ट से कराएँ।"):t("This listing has a similar spelling. Verify the name on your original before purchase.","इसकी वर्तनी मिलती-जुलती है। खरीदने से पहले मूल पर नाम जाँचें।")}</p>}
      {selected.mrp!==undefined&&<p><strong>₹{(selected.mrp/100).toLocaleString("en-IN")} / {selected.pack}</strong> · <a href="https://janaushadhi.gov.in/product-portfolio/product-mrp-list" target="_blank" rel="noreferrer">{t("Published PMBI MRP","पीएमबीआई प्रकाशित एमआरपी")}</a> · 08 Dec 2026</p>}
      {selected.reference&&<><p>{[selected.composition,selected.pack,selected.maker].filter(Boolean).join(" · ")}</p>
        {selected.retired&&<p>{t("Marked discontinued in the source listing.","स्रोत की सूची में बंद बताया गया है।")}</p>}
        <a href={selected.reference.startsWith("in:")?"https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india":"https://mor.nlm.nih.gov/RxNav/search?searchBy=RXCUI&searchTerm="+selected.reference.slice(3)} target="_blank" rel="noreferrer">{t("View source","स्रोत देखें")} ↗</a></>}
      {activeLine>=0&&<p>{t("Prescription line","पर्चे की पंक्ति")} · {rxLines[activeLine]}</p>}
      <button disabled={busy||!!saved} onClick={()=>{if(profile.username)void save(selected);else{pendingSave.current=selected;setModal("auth");}}}>{saved?t("Saved to my medicines","मेरी सूची में सहेजा गया"):t("Save to my medicines","मेरी सूची में सहेजें")}</button>
      <Availability key={(selected.code??"custom")+selected.name+profile.demo} product={selected} t={t} lines={askLines}/></section>:
    query.trim() && <section className="finderPanel"><h2>{t("Search results","खोज परिणाम")}</h2>
      {!products.length&&!loadError?<p>{t("Loading catalogue…","सूची लोड हो रही है…")}</p>:<>
      {refs?.key!==normalized&&normalized&&<p role="status">{t("Searching medicine names…","दवाओं के नाम खोज रहे हैं…")}</p>}
      {refs?.key===normalized&&refs.failed&&<p role="status">{t("The brand index could not be loaded. Try again.","ब्रांड सूची लोड नहीं हुई। फिर प्रयास करें।")}</p>}
      {loadError&&<p>{t("Public pack prices could not be loaded.","सरकारी पैक की कीमतें लोड नहीं हुईं।")}</p>}
      {found.matches.length>0&&<><h3>{t("Medicine name matches","मिलते दवा नाम")}</h3>{referenceRows(found.matches)}</>}
      {found.name_only.length>0&&<><h3>{t("Name found · verify strength","नाम मिला · शक्ति जाँचें")}</h3><p>{t("These listings match the name. The strength or unit you entered could not be confirmed. Check the original with your pharmacist.","इनमें नाम मिलता है। दर्ज शक्ति या इकाई की पुष्टि नहीं हुई। मूल पर्चा फार्मासिस्ट से जाँचें।")}</p>{referenceRows(found.name_only,"strength")}</>}
      {found.similar.length>0&&<><h3>{t("Similar spellings","मिलती-जुलती वर्तनी")}</h3><p>{t("Check the spelling on your pack before selecting a listing.","चुनने से पहले अपने पैक पर नाम की वर्तनी जाँचें।")}</p>{referenceRows(found.similar,"spelling")}</>}
      {hits.length>0&&<h3>{t("Public packs and saved names","सरकारी पैक और सहेजे नाम")}</h3>}
      {!hits.length&&refs?.key===normalized&&!refs.failed&&!found.matches.length&&!found.similar.length&&!found.name_only.length&&<p>{t("No reference found. You can still contact a local pharmacy with the name as written.","संदर्भ नहीं मिला। लिखे हुए नाम से भी स्थानीय दुकान से पूछ सकते हैं।")}</p>}
      {hits.slice(0,limit).map(p=><button className="medicineRow" key={p.code??p.name} onClick={()=>choose(p)}><span><strong>{p.name}</strong><small>{p.code ? t("Pack","पैक")+" · "+p.pack+"　#"+p.code : t("My saved name","मेरी सहेजी दवा")}</small></span><span aria-hidden="true">→</span></button>)}
      {hits.length>limit&&<button className="textBtn" onClick={()=>setLimit(limit+12)}>{t("Show more results","और परिणाम देखें")}</button>}
      <button className="customEntry" onClick={()=>choose({code:null,name:query.trim()})}>{t("Ask a pharmacy about","दुकान से इस नाम के बारे में पूछें")} · {query.trim()}</button></>}</section>}
    {notice&&<p role="status" className="finderNote">{notice}</p>}
    {profile.username&&<section className="finderPanel" id="myMedicines"><h2>{t("My medicines","मेरी दवाएँ")}</h2><p>{profile.demo?t("Your private list for this visit.","इस बार की आपकी निजी सूची।"):profile.username}</p>
      {profile.medicines.length?profile.medicines.map(m=><div className="savedRow" key={m.id}><button className="textBtn" onClick={()=>{choose(products.find(p=>p.code===m.code)??m);search.current?.scrollIntoView({block:"center"});}}>{m.name}</button><button disabled={busy} aria-label={t("Remove ","हटाएँ ")+m.name} onClick={()=>remove(m.id)}>×</button></div>):<p>{t("Search above and save a medicine to keep it here.","ऊपर दवा खोजें और यहाँ सहेजें।")}</p>}</section>}
    <section className="finderLinks"><a href="/?public=1"><strong>{t("Public programmes","सरकारी योजनाएँ")}</strong><span>{t("Jan Aushadhi and public facilities","जन औषधि और सरकारी केंद्र")}</span></a><button onClick={()=>profile.username?document.getElementById("myMedicines")?.scrollIntoView({block:"center"}):setModal("auth")}><strong>{t("My medicines","मेरी दवाएँ")}</strong><span>{t("Open your saved list","अपनी सहेजी सूची खोलें")}</span></button></section>
    </main><footer className="finderFoot"><span>DawaGhar</span><a href="/?example=1">{t("Try a sample prescription","नमूना पर्चा आज़माएँ")}</a><a href="/partners.html">{t("Pharmacy network","सहभागी दुकानें")}</a></footer>
    {modal==="auth"&&<SignIn t={t} close={()=>{if(!busy){pendingSave.current=null;setModal(null);}}} done={p=>{setProfile(p);setModal(null);const item=pendingSave.current;pendingSave.current=null;if(item)void save(item);}}/>}
    {modal==="photo"&&<PhotoSearch t={t} close={()=>setModal(null)} use={openLines}/>}
  </>;
}
createRoot(document.getElementById("finderRoot")!).render(<Finder/>);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
