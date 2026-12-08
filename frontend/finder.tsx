import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AskShop,Planner } from "./planner";
import {Account, SavedMedicines, finishSignOut, logoutKey, pendingSignOut, type Profile} from "./account";
import {Refills} from "./refills";
import {Illness} from "./illness";
import {SiteNavigation, SiteFooter, Steps} from "./navigation";
import { Records } from "./records";
import { Knowledge } from "./knowledge";
import { Programmes,DirectoryPage } from "./programmes";
import { ShareCrop,Schedule } from "./reading";
import {MedicineOptions} from "./medicine-options";
import { Voice,Speak } from "./voice";
import { identity,medicineKey,post,readPlan,savePlan,splitSearch,stripDirections,visitKey,visitMedicines,type Product } from "./common";
import { KendraDirectory } from "./directory";
import { normalizePackText, packMatcher, packWords } from "./pack-search";

type References = {matches:Product[]; similar:Product[]; name_only:Product[]};
const emptyReferences:References={matches:[],similar:[],name_only:[]};
function prescriptionLines(text:string){
  return text.replace(/[^\S\r\n]+(?=(?:g|tab|cap|inj)\.\s+\p{L})/giu,"\n")
    .split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
}
function searchableLine(s:string){
  return s.replace(/^\s*(?:[-*•]|\d+[.)]\s+)\s*/,"").replace(/^(?:g|tab|cap|inj)\.\s*/i,"")
    .replace(/\s+qty\.?\s*[:=]?\s*\p{Nd}+(?:\s*[\p{L}\p{M}]+)?\s*$/iu,"").trim();
}
type Shop = {id:number;pin:string;above_published_mrp?:boolean;km?:number|null;name: string; address: string; phone: string | null; sample?: boolean; price: number | null; observed: number | null; status: "available" | "sold_out" | "declined" | "unconfirmed"};
type T = (en: string, hi: string) => string;

function lookupQuery(line:string) {
  return normalizePackText(stripDirections(searchableLine(line)));
}
class ApiError extends Error {constructor(public status: number, detail?:string){super(detail||"Request failed");}}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r=await fetch(path,{...init,cache:"no-store"});
  if(!r.ok){const error=await r.json().catch(()=>null);throw new ApiError(r.status,typeof error?.detail==="string"?error.detail:undefined);}
  return r.json();
}

function Modal({title,close,children,t}:{title:string;close:()=>void;children:React.ReactNode;t:T}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal();},[]);
  return <dialog ref={ref} className="finderDialog" onCancel={e=>{e.preventDefault();close();}}><div className="dialogHeading"><h2>{title}</h2><button type="button" onClick={close} aria-label={t("Close","बंद करें")}>×</button></div>{children}</dialog>;
}

type ReadingConfidence = "high"|"medium"|"low"|"unrated";
type Reading = {text:string;confidence:ReadingConfidence;schedule?:string[]};
type ReadResult = {text:string;lines?:Reading[]};
function readPasted(text:string){
  return api<ReadResult>("/api/prescription-lines",{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:text});
}
function readingLabel(level:ReadingConfidence,t:T){
  const labels={high:t("High","अधिक"),medium:t("Medium","मध्यम"),low:t("Low","कम"),unrated:t("Unavailable","उपलब्ध नहीं")};
  return t("Reading confidence","पढ़ने का भरोसा")+" · "+labels[level];
}

function PhotoSearch({t,close,use,onVerified}:{t:T;close:()=>void;use:(lines:string[],ratings?:Reading[])=>void;onVerified:(p:Product)=>void}) {
  const [file,setFile]=useState<File|null>(null), [busy,setBusy]=useState(false);
  const [flags,setFlags]=useState({gemini_configured:false,local_ocr_available:false}), [draft,setDraft]=useState(""), [message,setMessage]=useState("");
  useEffect(()=>{api<typeof flags>("/api/capabilities").then(setFlags).catch(()=>{});},[]);
  const [preview,setPreview]=useState(""), [top,setTop]=useState(0), [bottom,setBottom]=useState(100);
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);setPreview(url);setTop(0);setBottom(100);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  const lines=prescriptionLines(draft);
  const [ratings,setRatings]=useState<Reading[]>([]);
  const [enhance,setEnhance]=useState(true);
  function showReading(data:ReadResult){
    setDraft(prescriptionLines(data.text).join("\n"));
    setRatings(data.lines?.flatMap(r=>prescriptionLines(r.text).map(text=>({...r,text})))??prescriptionLines(data.text).map(text=>({text,confidence:"unrated"})));
  }
  async function pasteDocument(text:string){
    setBusy(true);setMessage("");setDraft("");setRatings([]);
    try{showReading(await readPasted(text));}
    catch{setMessage(t("Could not extract medicines. Enter the printed medicine names, one per line.","दवाएँ नहीं मिल सकीं। हर पंक्ति में दवा का छपा नाम लिखें।"));}
    finally{setBusy(false);}
  }
  async function read(useCloud=false){
    if(!file)return;
    setBusy(true);setMessage("");setDraft("");setRatings([]);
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
      showReading(await api<ReadResult>("/api/read-label?"+new URLSearchParams({cloud:String(useCloud),top:String(top),bottom:String(bottom),enhance:String(enhance)}),{method:"POST",body}));
     }catch(e){
      const status=e instanceof ApiError?e.status:0;
      setMessage(status===429?t("Reader limit reached. Try local OCR or retry later.","रीडर की सीमा पूरी हुई। स्थानीय OCR आज़माएँ या बाद में प्रयास करें।"):
        e instanceof ApiError&&e.message==="Check the Gemini key, model and access"?t("Gemini rejected this configuration. Try the local reader and ask the operator to check the API key and model.","Gemini ने कॉन्फ़िगरेशन अस्वीकार किया। स्थानीय रीडर चुनें और संचालक से API कुंजी व मॉडल जाँचने को कहें।"):
        status===422&&e instanceof ApiError&&e.message==="No readable medicine lines"?t("No medicine name was recognized. Crop a medicine line, or enter the name from the original.","दवा का नाम पहचाना नहीं गया। दवा की पंक्ति चुनें या मूल पर्चे से नाम भरें।"):
        status===504?t("Gemini timed out. Try a smaller crop or local OCR.","Gemini का समय समाप्त हुआ। छोटा हिस्सा या स्थानीय OCR आज़माएँ।"):
        status===503?t("Reader unavailable. Check the connection or try the other reader.","रीडर उपलब्ध नहीं है। कनेक्शन जाँचें या दूसरा रीडर आज़माएँ।"):
        status===413?t("Choose an image under 5 MB.","5 MB से छोटी तस्वीर चुनें।"):
        t("No usable reading. Crop one line, enable contrast, or type the text below.","पढ़ने योग्य पाठ नहीं मिला। एक पंक्ति चुनें, कंट्रास्ट बढ़ाएँ या नीचे टाइप करें।"));
    }
    finally{setBusy(false);}
  }
  return <Modal title={t("Read a prescription or label","पर्चा या लेबल पढ़ें")} close={close} t={t}>
    <p>{t("Choose a clear photo of the medicine name and strength. Keep personal details outside the photo.","दवा के नाम और शक्ति की साफ़ तस्वीर चुनें। निजी जानकारी तस्वीर से बाहर रखें।")}</p>
    <label>{t("Label photo","लेबल की तस्वीर")}<input type="file" accept="image/*" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setDraft("");setRatings([]);setMessage("");}}/></label>
    {preview&&<details><summary>{t("Preview and crop photo","तस्वीर देखें और हिस्सा चुनें")}</summary>
      <div className="rxPreview"><img src={preview} alt={t("Your prescription","आपका पर्चा")}/><div style={{top:top+"%",bottom:(100-bottom)+"%"}}/></div>
      <label>{t("Crop from top","ऊपर से काटें")}<input disabled={busy} type="range" min="0" max={bottom-1} value={top} onChange={e=>setTop(Number(e.target.value))}/></label>
      <label>{t("Lower edge","निचला किनारा")}<input disabled={busy} type="range" min={top+1} max="100" value={bottom} onChange={e=>setBottom(Number(e.target.value))}/></label></details>}
    {flags.gemini_configured && <button disabled={busy||!file} onClick={()=>read(true)}>{t("Send this photo to Gemini","यह तस्वीर Gemini को भेजें")}</button>}
    <label className="consent"><input type="checkbox" checked={enhance} disabled={busy} onChange={e=>setEnhance(e.target.checked)}/>{t("Enhance contrast","कंट्रास्ट बढ़ाएँ")}</label>
    <button onClick={()=>read(false)} disabled={busy||!file||!flags.local_ocr_available}>{busy?t("Reading…","पढ़ा जा रहा है…"):t("Read label","लेबल पढ़ें")}</button>
    {file&&!flags.local_ocr_available&&<p>{flags.gemini_configured?t("Use the Gemini button to read the photo, or paste the text below.","तस्वीर पढ़ने के लिए ऊपर Gemini चुनें या नीचे टेक्स्ट पेस्ट करें।"):t("The photo reader is unavailable here. Paste or type the prescription below.","यहाँ तस्वीर पढ़ने की सुविधा उपलब्ध नहीं है। नीचे पर्चा टाइप या पेस्ट करें।")}</p>}
    {file&&<ShareCrop key={preview} file={file} top={top} bottom={bottom} t={t} use={onVerified}/>}
    {message && <p role="status">{message}</p>}<label>{t("Check each line against your photo. Keep one medicine per line.","तस्वीर से हर पंक्ति मिलाएँ। एक पंक्ति में एक दवा रखें।")}<textarea rows={4} maxLength={1500} disabled={busy} value={draft} onPaste={e=>{const text=e.clipboardData.getData("text");if(/[\r\n;]/.test(text)){e.preventDefault();void pasteDocument(text);}}} onChange={e=>setDraft(e.target.value)}/></label>
    {ratings.some(r=>r.confidence!=="unrated"&&lines.includes(r.text))&&<p>{t("Gemini estimates how clearly it could read each line. Compare even high-confidence readings with the photo.","Gemini बताता है कि वह हर पंक्ति कितनी साफ़ पढ़ सका। अधिक भरोसे वाली पंक्ति भी तस्वीर से मिलाएँ।")}</p>}
    {ratings.filter(r=>lines.includes(r.text)).map((r,i)=><p key={i}><strong>{r.text}</strong> · {readingLabel(r.confidence,t)}</p>)}
    <button className="solid" disabled={busy||!lines.length||lines.some(s=>s.length>240)} onClick={()=>use(lines,ratings)}>{t("Search reviewed medicines","जाँची हुई दवाएँ खोजें")}{lines.length>0&&" ("+lines.length+")"}</button>
  </Modal>;
}

function Availability({product,t,lines,choose,compareGeneric}:{product:Product;t:T;lines:string[];choose?:(p:Product)=>void;compareGeneric?:(units:number|null,pin:string)=>void}){
  const [origin,setOrigin]=useState<{latitude:string;longitude:string}|null>(null),[locationMessage,setLocationMessage]=useState("");
  const [pin,setPin]=useState(""), [checkedPin,setCheckedPin]=useState(""), [shops,setShops]=useState<Shop[]|null>(null);
  const [busy,setBusy]=useState(false), [failed,setFailed]=useState(false);
  const version=useRef(0);
  async function check(e?: FormEvent){
    e?.preventDefault();const seq=++version.current;setCheckedPin(pin);setBusy(true);setFailed(false);if(e)setShops(null);
    try {const list=await api<Shop[]>("/citizen-api/nearby?"+new URLSearchParams({pin,nearby_pins:"true",code:product.code??"",reference:product.reference??"",...origin}));if(version.current===seq)setShops(list);}
    catch{if(version.current===seq)setFailed(true);}finally{if(version.current===seq)setBusy(false);}
  }
  const comparable=Boolean(identity(product))&&!product.retired&&!product.reference?.startsWith("rx:");
  return <>{comparable&&<MedicineOptions p={product} t={t} pin={checkedPin} choose={choose} compareGeneric={compareGeneric?units=>compareGeneric(units,checkedPin):undefined}/>}<div className="availability"><form onSubmit={check}><label>{t("Where do you need it?","दवा कहाँ चाहिए?")}<input aria-label={t("Area PIN code","क्षेत्र का पिन कोड")} placeholder={t("6-digit PIN code","6 अंकों का पिन कोड")} required pattern="[1-9][0-9]{5}" maxLength={6} inputMode="numeric" value={pin} onChange={e=>{version.current++;setPin(e.target.value);setOrigin(null);setLocationMessage("");setCheckedPin("");setShops(null);setBusy(false);setFailed(false);}}/></label><button className="solid" disabled={busy}>{busy?t("Checking pharmacies…","दुकानें जाँच रहे हैं…"):t("Check pharmacies","दुकानें देखें")}</button></form>
    <div aria-live="polite">{failed&&<p>{t("Could not check stock. Please try again.","स्टॉक की जाँच नहीं हुई। फिर प्रयास करें।")}</p>}
    {shops && (shops.length ? shops.map(s=><article key={s.id}><strong>{s.name}</strong><p>{s.address} · {s.pin}{s.km!=null&&" · "+s.km+" km"}{s.sample && " · "+t("Sample pharmacy","काल्पनिक दुकान")}</p>
      <p>{s.status==="available"?t("Reported available","उपलब्ध बताया गया")+(s.price==null?" · "+t("ask for price","कीमत पूछें"):" · ₹"+(s.price/100).toLocaleString("en-IN")+t(" per pack"," प्रति पैक")):s.status==="sold_out"?t("Reported sold out","स्टॉक समाप्त बताया गया"):s.status==="declined"?t("Pharmacy cannot supply this pack","दुकान यह पैक नहीं दे सकती"):t("Call to confirm stock and price","स्टॉक और कीमत की पुष्टि के लिए फ़ोन करें")}</p>
      {s.above_published_mrp&&<p>{t("Reported price exceeds the published PMBI MRP. Check the printed pack.","बताई कीमत प्रकाशित पीएमबीआई एमआरपी से अधिक है। पैक पर छपी कीमत जाँचें।")}</p>}
      {s.observed && <small>{t("Shop report","दुकान की रिपोर्ट")} · {new Date(s.observed*1000).toLocaleString()}</small>} {s.phone && <a href={"tel:"+s.phone}>{t("Call","फ़ोन करें")}</a>}
      {comparable&&<AskShop shop={s} line={{key:identity(product),status:s.status==="available"?"confirmed":s.status}} units={1} whole={true} t={t} onAnswered={()=>void check()}/>}</article>):
      <p>{t("No current partner stock report for this PIN.","इस पिन में सहभागी दुकान से स्टॉक की ताज़ा रिपोर्ट नहीं मिली।")}</p>)}
      {shops&&!shops.some(s=>s.status==="available")&&identity(product)&&!product.reference?.startsWith("rx:")&&!product.retired&&
        <button onClick={()=>{savePlan([{text:product.name,product,quantity:"1",whole:true}]);location.assign("/plan?source=sample&pin="+checkedPin);}}>
          {t("Compare example pharmacies for this PIN","इस पिन की उदाहरण दुकानों की तुलना करें")}</button>}</div>
    {checkedPin&&<KendraDirectory key={checkedPin} pin={checkedPin} t={t} lines={lines}/>}
  </div><div className="locationTools"><button type="button" onClick={()=>navigator.geolocation?.getCurrentPosition(p=>{setOrigin({latitude:String(p.coords.latitude),longitude:String(p.coords.longitude)});setLocationMessage(t("GPS ready. Check pharmacies again.","जीपीएस जुड़ा। दुकानें फिर जाँचें।"));},()=>setLocationMessage(t("Using PIN location.","पिन का स्थान इस्तेमाल होगा।")))}>{t("Use GPS","जीपीएस इस्तेमाल करें")}</button><small>{locationMessage}</small></div></>;
}

function Finder(){
  const [hi,setHi]=useState(localStorage.lang==="hi"), t:T=(en,hn)=>hi?hn:en;
  const [page,setPage]=useState(location.pathname);
  const [products,setProducts]=useState<Product[]>([]),[loadError,setLoadError]=useState(false),[catalogueAttempt,setCatalogueAttempt]=useState(0);
  const needsPacks=["/","/index.html","/plan","/medicines"].includes(page);
  const [query,setQuery]=useState(""), [limit,setLimit]=useState(8), [selected,setSelected]=useState<Product|null>(null);
  const [medicines,setMedicines]=useState<Product[]>(visitMedicines);
  const [account,setAccount]=useState<Profile|null>(null);
  const [recordDraft,setRecordDraft]=useState<Product[]>([]);
  const previousOwner=useRef<string|null>(null);
  const accountName=account?.username;
  const [accountError,setAccountError]=useState(false),[retryAccount,setRetryAccount]=useState(0);
  useEffect(()=>{
    let active=true,seq=0;
    function refresh(){
      const index=++seq;
      const scope=pendingSignOut();
      if(scope){setAccount(null);setAccountError(false);setRecordDraft([]);previousOwner.current=null;}
      const finish=scope?finishSignOut(scope):Promise.resolve();
      finish.then(()=>{if(active&&index===seq&&!pendingSignOut())return api<Profile>("/citizen-api/me");}).then(p=>{
        if(p&&active&&index===seq&&!pendingSignOut()){
          if(previousOwner.current&&previousOwner.current!==p.username)setRecordDraft([]);
          previousOwner.current=p.username;setAccount(p);setAccountError(false);
        }
      })
        .catch(()=>{if(active&&index===seq){setAccount(null);setAccountError(true);}});
    }
    refresh();
    const channel="BroadcastChannel" in window?new BroadcastChannel("dawaghar-citizen-session"):null;
    if(channel)channel.onmessage=refresh;
    const changedStorage=(e:StorageEvent)=>{if(e.key===logoutKey)refresh();};
    const visible=()=>{if(!document.hidden)refresh();};
    document.addEventListener("visibilitychange",visible);
    window.addEventListener("storage",changedStorage);
    window.addEventListener("dawaghar-session",refresh);window.addEventListener("focus",refresh);window.addEventListener("pageshow",refresh);
    return ()=>{active=false;channel?.close();document.removeEventListener("visibilitychange",visible);window.removeEventListener("storage",changedStorage);window.removeEventListener("dawaghar-session",refresh);window.removeEventListener("focus",refresh);window.removeEventListener("pageshow",refresh);};
  },[retryAccount]);
  function refreshAccount(){setAccount(null);setRetryAccount(n=>n+1);}
  function applyMedicineChange(updated:Profile){
    setAccount(current=>current?.session_scope&&current.session_scope===updated.session_scope&&!pendingSignOut()?updated:current);
  }
  const [modal,setModal]=useState<"photo"|null>(null);
  const search=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    try{sessionStorage.setItem(visitKey,JSON.stringify(medicines));}catch{ /* Keep the list in memory when storage is unavailable. */ }
  },[medicines]);
  useEffect(()=>{
    if(!needsPacks)return;
    const ctrl=new AbortController();
    setLoadError(false);
    api<{products:Product[]}>("/citizen-api/packs",{signal:ctrl.signal}).then(x=>{if(!ctrl.signal.aborted)setProducts(x.products);})
      .catch(()=>{if(!ctrl.signal.aborted)setLoadError(true);});
    return ()=>ctrl.abort();
  },[needsPacks,catalogueAttempt]);
  useEffect(()=>{document.documentElement.lang=hi?"hi":"en";localStorage.lang=hi?"hi":"en";},[hi]);
  const [rxLines,setRxLines]=useState<string[]>([]), [activeLine,setActiveLine]=useState(-1);
  const [readings,setReadings]=useState<(ReadingConfidence|undefined)[]>([]);
  const [schedules,setSchedules]=useState<string[][]>([]);
  const [pasteMessage,setPasteMessage]=useState("");
  const pasteVersion=useRef(0);
  const resultsHeading=useRef<HTMLHeadingElement>(null);
  const [refs,setRefs]=useState<{key:string;data:References;failed?:boolean}|null>(null);
  const normalized=lookupQuery(query);
  const [review,setReview]=useState(new Map<string,References>());
  useEffect(()=>{
    const controller=new AbortController();
    setReview(new Map());
    async function lookupLines(){
      for(const key of new Set(rxLines.map(lookupQuery).filter(Boolean))){
        if(controller.signal.aborted)return;
        try {
          const result=await api<References>("/citizen-api/references?"+new URLSearchParams({q:key}),{signal:controller.signal});
          if(!controller.signal.aborted)setReview(prev=>new Map(prev).set(key,result));
        }catch{ /* Selecting the line retries through the ordinary search. */ }
      }
    }
    void lookupLines();
    return ()=>controller.abort();
  },[rxLines]);
  const reviewed=review.get(normalized);
  useEffect(()=>{
    if(!normalized||selected||reviewed)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>api<References>("/citizen-api/references?"+new URLSearchParams({q:normalized}),{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setRefs({key:normalized,data});})
      .catch(()=>{if(!controller.signal.aborted)setRefs({key:normalized,data:emptyReferences,failed:true});}),180);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[normalized,selected,reviewed]);
  const found=reviewed??(refs?.key===normalized?refs.data:emptyReferences);
  const lookupReady=!!reviewed||refs?.key===normalized;
  function lineStatus(line:string){
    const result=review.get(lookupQuery(line));
    if(!result)return "";
    if(result.matches.length)return t("Catalogue match","सूची में मिला");
    if(result.name_only.length)return t("Verify strength","शक्ति जाँचें");
    if(result.similar.length)return t("Check spelling","वर्तनी जाँचें");
    return t("Ask a pharmacist","फ़ार्मासिस्ट से पूछें");
  }
  const askLines=rxLines.length&&activeLine>=0?rxLines:selected?[selected.name]:[];
  const index=useMemo(()=>[...medicines.filter(p=>!p.code&&!p.reference),...products],[products,medicines]);
  const hits=useMemo(()=>{
    if(!normalized)return [];
    return index.filter(packMatcher(normalized))
      .sort((a,b)=>packWords(a.name).length-packWords(b.name).length);
  },[index,normalized]);
  const [matchNote,setMatchNote]=useState<"strength"|"spelling"|null>(null);
  const choose=(p:Product,note:"strength"|"spelling"|null=null)=>{setMatchNote(note);setSaveStatus(null);setSelected(p);};
  const update=(s:string)=>{setSelected(null);setQuery(s);setLimit(8);};
  function openLines(items:string[],ratings:Reading[]=[]){
    if(!items.length)return;
    setReadings(items.map(line=>ratings.find(r=>r.text===line&&r.confidence==="low")?.confidence??ratings.find(r=>r.text===line)?.confidence));
    setSchedules(items.map(line=>ratings.find(r=>r.text===line)?.schedule??[]));
    setRxLines(items);setActiveLine(0);update(items[0]);setModal(null);search.current?.focus();
  }
  async function pasteMedicines(text:string){
    const version=++pasteVersion.current;
    setPasteMessage(t("Checking medicine lines…","दवा की पंक्तियाँ जाँची जा रही हैं…"));
    try{
      const data=await readPasted(text);
      if(version!==pasteVersion.current)return;
      setPasteMessage("");openLines(prescriptionLines(data.text),data.lines);
    }catch{
      if(version===pasteVersion.current)setPasteMessage(t("No medicine list could be read. Enter a medicine name or crop the prescription photo.","दवा सूची पढ़ी नहीं जा सकी। दवा का नाम भरें या पर्चे की तस्वीर का हिस्सा चुनें।"));
    }
  }
  function referenceRows(rows:Product[],note:"strength"|"spelling"|null=null){
    return rows.map(p=><button className="medicineRow" key={p.reference} onClick={()=>choose(p,note)}><span><strong>{p.name}</strong>
      <small>{p.composition||t("US RxTerms reference","अमेरिकी RxTerms संदर्भ")}{p.pack?" · "+p.pack:""}</small></span><span aria-hidden="true">→</span></button>);
  }
  const saved=selected && (account?.username?account.medicines:medicines).some(p=>medicineKey(p)===medicineKey(selected));
  const rating=readings[activeLine];
  const lookupSucceeded=lookupReady&&(!!reviewed||!refs?.failed);
  const exactPack=hits.some(p=>p.code&&(p.code===query.trim()||p.name.toLowerCase()===normalized.toLowerCase()));
  const exactTitle=found.matches.some(p=>p.name.toLowerCase()===normalized.toLowerCase());
  const weakMatch=lookupSucceeded&&!loadError&&!found.matches.length&&!found.similar.length&&!hits.some(p=>p.code);
  const missingStrength=!!rating&&!/\d\s*(?:mg|mcg|[µμ]g|g|ml|iu|units?)(?![a-z])|\d\s*%/i.test(normalized);
  const needsCorrection=rating==="low"||query.includes("?")||weakMatch||missingStrength;
  function correctName(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const field=e.currentTarget.elements.namedItem("corrected") as HTMLInputElement;
    const name=field.value.trim();
    if(!name)return;
    if(activeLine>=0){
      setRxLines(items=>items.map((line,i)=>i===activeLine?name:line));
      setReadings(items=>items.map((level,i)=>i===activeLine?undefined:level));
      setSchedules(items=>items.map((codes,i)=>i===activeLine?[]:codes));
    }
    update(name);field.value="";
  }
  const [saveStatus,setSaveStatus]=useState<"failed"|{scope:string;key:string}|null>(null);
  async function saveSelected(p:Product){
    try{
      if(accountName){
        const updated=await post<Profile>("/citizen-api/medicines",p,{"X-Record-Account":accountName});
        applyMedicineChange(updated);
        if(updated.session_scope)setSaveStatus({scope:updated.session_scope,key:medicineKey(p)});
        return;
      }
      const next=medicines.some(m=>medicineKey(p)===medicineKey(m))?medicines:[...medicines,p];
      try{sessionStorage.setItem(visitKey,JSON.stringify(next));}catch{ /* Keep it in memory if storage is disabled. */ }
      setMedicines(next);
    }catch{setSaveStatus("failed");}
  }
  function plan(p?:Product,genericUnits?:number|null,pin=""){
    const quantity=String(genericUnits||1),whole=!genericUnits;
    if(rxLines.length&&(!p||activeLine>=0)){
      const prior=readPlan();
      savePlan(rxLines.map((text,i)=>{
        const line=prior[i]?.text===text?prior[i]:{text};
        if(!p||activeLine!==i||line.product&&identity(line.product)===identity(p))return line;
        return {text,product:p,quantity,whole};
      }));
    }
    else if(p){const prior=readPlan().filter(l=>l.text.trim());if(!prior.some(l=>l.product&&identity(l.product)===identity(p)))prior.push({text:p.name,product:p,quantity,whole});savePlan(prior);}
    const query=new URLSearchParams();if(genericUnits!==undefined)query.set("generics","1");if(pin)query.set("pin",pin);
    location.assign("/plan"+(query.size?"?"+query:""));
  }
  const [guideMedicine,setGuideMedicine]=useState("");
  useEffect(()=>{
    const back=()=>setPage(location.pathname);
    window.addEventListener("popstate",back);
    return ()=>window.removeEventListener("popstate",back);
  },[]);
  function openSection(path:string){
    history.pushState(null,"",path);setPage(path);window.scrollTo(0,0);
  }
  const home=page==="/"||page==="/index.html";
  useEffect(()=>{
    if(page==="/medicines"&&location.hash==="#signin")location.replace("/account?next=/medicines");
    const titles:Record<string,string>={"/plan":t("Compare pharmacies","दुकानों की तुलना"),"/records":t("Prescriptions","पर्चे"),
      "/refills":t("Refills","रीफ़िल"),"/medicines":t("My medicines","मेरी दवाएँ"),"/account":t("Account","खाता"),
      "/guide":t("Medicine guide","दवा की जानकारी"),"/illness":t("Illness search","बीमारी खोजें"),"/directory":t("Public pharmacies","सरकारी दवा केंद्र"),"/programmes":t("Government schemes","सरकारी योजनाएँ")};
    document.title=(titles[page]||t("Find your medicine","अपनी दवा खोजें"))+" · DawaGhar";
  },[page,hi]);
  function fromCabinet(p:Product){
    const confirmed=identity(p)&&!p.reference?.startsWith("rx:")&&!p.retired;
    savePlan([confirmed?{text:p.name,product:p,quantity:"1",whole:true}:{text:p.name}]);location.assign("/plan");
  }
  const accountPending=<section className="finderPanel" role="status">{accountError?<>{pendingSignOut()?t("Sign-out is waiting for a connection.","साइन आउट के लिए कनेक्शन की प्रतीक्षा है।"):t("Could not open your account.","खाता नहीं खुला।")} <button onClick={()=>setRetryAccount(n=>n+1)}>{t("Try again","फिर कोशिश करें")}</button></>:pendingSignOut()?t("Signing out…","साइन आउट हो रहा है…"):t("Opening your account…","खाता खुल रहा है…")}</section>;
  return <><SiteNavigation path={home?"/":page} t={t} hi={hi} toggle={()=>setHi(!hi)} signedIn={!!accountName}/>
    <main className="finderMain" id="main-content">{!home?<>{page==="/guide"?<Knowledge t={t} initial={guideMedicine}/>:
      page==="/illness"?<Illness t={t}/>:page==="/records"?(account?<Records t={t} profile={account} onAuthChange={refreshAccount} initialMedicines={recordDraft}/>:accountPending):
      page==="/plan"?<>{loadError&&<p role="alert">{t("Could not load public packs.","सरकारी पैक लोड नहीं हुए।")} <button onClick={()=>setCatalogueAttempt(v=>v+1)}>{t("Reload catalogue","सूची फिर खोलें")}</button></p>}<Planner t={t} products={products} hi={hi}/></>:
      page==="/account"?(account?<Account t={t} profile={account} change={refreshAccount}/>:accountPending):
      page==="/refills"?(account?<Refills key={account.session_scope||"guest"} t={t} profile={account} change={refreshAccount} find={fromCabinet}/>:accountPending):
      page==="/medicines"?(account?<SavedMedicines key={account.session_scope||"guest"} t={t} profile={account} change={applyMedicineChange} products={products} guest={medicines} setGuest={setMedicines} find={fromCabinet}/>:accountPending):
      page==="/directory"?<DirectoryPage t={t}/>:<Programmes t={t}/>}</>:<>
    <Steps current={selected||rxLines.length?2:1} t={t}/>
    <section className={"searchCard"+(query||rxLines.length?" compact":"")}><div className="searchContent"><h1>{t("Which medicine do you need?","आपको कौन सी दवा चाहिए?")}</h1>
      <p>{t("Search the name and strength on your pack, or read a prescription. Then compare prices and availability near your PIN.","पैक पर लिखा नाम और शक्ति खोजें या पर्चे की तस्वीर पढ़ें। फिर अपने पिन के पास कीमत और स्टॉक की तुलना करें।")}</p>
      <form className="medicineInput" onSubmit={e=>{e.preventDefault();const multi=splitSearch(query);if(multi.length>1){openLines(multi);return;}setSelected(null);requestAnimationFrame(()=>resultsHeading.current?.focus());}}><span className="searchIcon" aria-hidden="true"/><input ref={search} type="search" id="medicineQuery" aria-label={t("Search medicines","दवा खोजें")} maxLength={240} autoComplete="off" placeholder={t("Search medicine name","दवा का नाम खोजें")} value={query} onPaste={e=>{const text=e.clipboardData.getData("text");if(/[\r\n;]/.test(text)){e.preventDefault();void pasteMedicines(text);return;}const items=splitSearch(text);if(items.length>1 && items.every(s=>s.length<=240) && items.join("\n").length<=1500){e.preventDefault();openLines(items);}}} onChange={e=>{pasteVersion.current++;setPasteMessage("");setActiveLine(-1);update(e.target.value);}}/><button className="solid" disabled={!query.trim()}>{t("Search","खोजें")}</button></form>
      {pasteMessage&&<p role="status">{pasteMessage}</p>}
      <div className="inputOptions"><Voice t={t} onText={s=>{const items=splitSearch(s);if(items.length>1)openLines(items);else{setActiveLine(-1);update(s);}}}/>
      <button className="photoButton" onClick={()=>setModal("photo")}>{t("Read a prescription photo","पर्चे की तस्वीर पढ़ें")}</button>
      </div></div><div className="finderPhoto" aria-hidden="true"/></section>
    {rxLines.length>0&&<section className="finderPanel rxQueue"><h2>{t("Your prescription","आपका पर्चा")}</h2><p>{t("Select a line to look it up.","खोजने के लिए एक पंक्ति चुनें।")}</p><div>{rxLines.map((line,i)=><button key={i} aria-pressed={activeLine===i} onClick={()=>{setActiveLine(i);update(line);}}><strong>{line}</strong><small>{readings[i]?readingLabel(readings[i]!,t):lineStatus(line)}</small></button>)}</div>
      <Schedule lines={[...rxLines,...schedules.flat()]} t={t}/><button className="solid" onClick={()=>plan()}>{t("Compare shops for these medicines","इन दवाओं के लिए दुकानें देखें")}</button>
      <button onClick={()=>{setRecordDraft(rxLines.map(name=>({name,code:null})));openSection("/records");}}>{t("Save reviewed prescription","जाँचा हुआ पर्चा सहेजें")}</button>
      {rxLines.length>1&&<details><summary>{t("Find a centre for this prescription","पूरे पर्चे के लिए केंद्र खोजें")}</summary><p>{t("Take all reviewed lines on one enquiry slip. Call the centre about each item before you travel.","सभी जाँची पंक्तियों की एक पूछताछ पर्ची लें। जाने से पहले केंद्र से हर दवा के बारे में पूछें।")}</p><Availability product={{code:null,name:""}} t={t} lines={rxLines}/></details>}
      <button className="textBtn" onClick={()=>{setRxLines([]);setActiveLine(-1);update("");}}>{t("Clear prescription","पर्चा हटाएँ")}</button></section>}
    {selected ? <section className="finderPanel" aria-label={t("Selected medicine","चुनी दवा")}><button className="textBtn" onClick={()=>{setSelected(null);search.current?.focus();}}>{t("← Back to search","← खोज पर वापस जाएँ")}</button>
      <h2>{selected.name}</h2><p>{selected.code?t("Jan Aushadhi catalogue","जन औषधि सूची")+" · #"+selected.code+(selected.pack?" · "+selected.pack:""):selected.reference?(selected.reference.startsWith("in:")?t("India brand index · 2022","भारत ब्रांड सूची · 2022"):t("US RxTerms","अमेरिकी RxTerms")):t("Name entered by you. Verify the exact pack with a pharmacist.","आपका दर्ज किया नाम। सही पैक की पुष्टि फार्मासिस्ट से करें।")}</p>
      {matchNote&&<p className="emptyNotice">{matchNote==="strength"?t("Only the name matched. Ask the pharmacist to verify the strength and form against your original.","केवल नाम मिला है। मूल पर्चे से शक्ति और रूप की पुष्टि फार्मासिस्ट से कराएँ।"):t("This listing has a similar spelling. Verify the name on your original before purchase.","इसकी वर्तनी मिलती-जुलती है। खरीदने से पहले मूल पर नाम जाँचें।")}</p>}
      {selected.code&&selected.mrp!==undefined&&(selected.mrp===null||selected.mrp===0?<p>{t("PMBI price pending. Ask the pharmacy for its pack price.","पीएमबीआई एमआरपी लंबित है। दुकान से पैक की कीमत पूछें।")}</p>:<p><strong>₹{(selected.mrp/100).toLocaleString("en-IN")} / {selected.pack}</strong> · <a href="https://www.pmbi.co.in/ProductList.aspx" target="_blank" rel="noreferrer">{t("Published PMBI MRP","पीएमबीआई प्रकाशित एमआरपी")}</a> · 08 Dec 2026</p>)}
      {selected.reference&&<><p>{[selected.composition,selected.pack,selected.maker].filter(Boolean).join(" · ")}</p>
        {selected.retired&&<p>{t("Marked discontinued in the source listing.","स्रोत की सूची में बंद बताया गया है।")}</p>}
        <a href={selected.composition_source||(selected.reference.startsWith("in:")?"https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india":"https://mor.nlm.nih.gov/RxNav/search?searchBy=RXCUI&searchTerm="+selected.reference.slice(3))} target="_blank" rel="noreferrer">{t("View source","स्रोत देखें")} ↗</a></>}
      {activeLine>=0&&<p>{t("Prescription line","पर्चे की पंक्ति")} · {rxLines[activeLine]}</p>}
      {identity(selected)&&!selected.retired&&!selected.reference?.startsWith("rx:")&&<div className="nextAction"><button className="solid" onClick={()=>plan(selected)}>{t("Find pharmacies for this medicine","इस दवा के लिए दुकानें खोजें")} →</button><small>{t("Next, choose your quantity and PIN.","आगे अपनी मात्रा और पिन चुनें।")}</small></div>}
      <button onClick={()=>{setGuideMedicine(selected.code||selected.reference||selected.name);openSection("/guide");}}>{t("Look up uses and ingredient differences","उपयोग और घटकों का अंतर देखें")}</button>
      <button disabled={!!saved} onClick={()=>saveSelected(selected)}>{saved?t("Saved to my medicines","मेरी सूची में सहेजा गया"):t("Save to my medicines","मेरी सूची में सहेजें")}</button>
      {saveStatus==="failed"?<p role="status">{t("Could not save. Please retry.","सहेजा नहीं गया। फिर प्रयास करें।")}</p>:
        saveStatus&&saveStatus.scope===account?.session_scope&&saveStatus.key===medicineKey(selected)&&
        <p role="status">{t("Saved to your account.","आपके खाते में सहेजा गया।")}</p>}
      <Speak text={selected.name+" "+(selected.composition||"")} t={t}/>
      <Availability key={medicineKey(selected)} product={selected} t={t} lines={askLines} choose={choose} compareGeneric={(units,pin)=>plan(selected,units,pin)}/></section>:
    query.trim() && <section className="finderPanel"><h2 ref={resultsHeading} tabIndex={-1}>{t("Search results","खोज परिणाम")}</h2>
      {!products.length&&!loadError?<p>{t("Loading catalogue…","सूची लोड हो रही है…")}</p>:<>
      {!lookupReady&&normalized&&<p role="status">{t("Searching medicine names…","दवाओं के नाम खोज रहे हैं…")}</p>}
      {!reviewed&&refs?.key===normalized&&refs.failed&&<p role="status">{t("The brand index could not be loaded. Try again.","ब्रांड सूची लोड नहीं हुई। फिर प्रयास करें।")}</p>}
      {loadError&&<p>{t("Public pack prices could not be loaded.","सरकारी पैक की कीमतें लोड नहीं हुईं।")}</p>}
      {rating&&<p>{readingLabel(rating,t)}</p>}
      {needsCorrection?<div className="confidenceHelp">
        <h3>{t("Low confidence","कम भरोसा")}</h3>
        {missingStrength&&<p>{t("The reader did not identify a strength with a unit. Check the original line.","तस्वीर से शक्ति और उसकी इकाई नहीं मिली। मूल पंक्ति जाँचें।")}</p>}
        {found.name_only.length>0&&<p>{t("The name is listed, but the entered strength could not be verified.","नाम सूची में मिला, लेकिन दर्ज की गई शक्ति की पुष्टि नहीं हुई।")}</p>}
        <p>{t("Type the medicine name from the pack. If you cannot read it, show the prescription to a nearby pharmacist, then enter the name they confirm.","पैक से दवा का नाम टाइप करें। नाम पढ़ना मुश्किल है तो पास के फ़ार्मासिस्ट को पर्चा दिखाएँ और पुष्टि किया हुआ नाम दर्ज करें।")}</p>
        <form key={query} onSubmit={correctName}><label>{t("Confirmed medicine name and strength","पुष्टि किया हुआ नाम और शक्ति")}<input name="corrected" required maxLength={240} autoComplete="off"/></label><button className="solid">{t("Search this name","यह नाम खोजें")}</button></form>
        <details><summary>{t("Find a nearby pharmacist","पास का फ़ार्मासिस्ट खोजें")}</summary><Availability product={{code:null,name:""}} t={t} lines={[]}/></details>
      </div>:<>
      {lookupSucceeded&&<p role="status"><strong>{t("Catalogue match confidence","सूची से मिलान का भरोसा")} · {exactPack||exactTitle?t("High","अधिक"):t("Partial","आंशिक")}</strong><br/>{exactPack||exactTitle?t("Exact catalogue name or pack code.","सूची का नाम या पैक कोड हूबहू मिला।"):found.name_only.length?t("Name found. Check the strength on your prescription.","नाम मिला। पर्चे पर शक्ति जाँचें।"):t("Check the full name, strength and form against the listing.","सूची से पूरा नाम, शक्ति और रूप मिलाएँ।")}</p>}
      {found.matches.length>0&&<><h3>{t("Medicine name matches","मिलते दवा नाम")}</h3>{referenceRows(found.matches)}</>}
      {found.name_only.length>0&&<><h3>{t("Name found · verify strength","नाम मिला · शक्ति जाँचें")}</h3><p>{t("These listings match the name. The strength or unit you entered could not be confirmed. Check the original with your pharmacist.","इनमें नाम मिलता है। दर्ज शक्ति या इकाई की पुष्टि नहीं हुई। मूल पर्चा फार्मासिस्ट से जाँचें।")}</p>{referenceRows(found.name_only,"strength")}</>}
      {found.similar.length>0&&<><h3>{t("Similar spellings","मिलती-जुलती वर्तनी")}</h3><p>{t("Check the spelling on your pack before selecting a listing.","चुनने से पहले अपने पैक पर नाम की वर्तनी जाँचें।")}</p>{referenceRows(found.similar,"spelling")}</>}
      {hits.length>0&&<h3>{t("Public packs and saved names","सरकारी पैक और सहेजे नाम")}</h3>}
      {!hits.length&&lookupReady&&(reviewed||!refs?.failed)&&!found.matches.length&&!found.similar.length&&!found.name_only.length&&<p>{t("No reference found. You can still contact a local pharmacy with the name as written.","संदर्भ नहीं मिला। लिखे हुए नाम से भी स्थानीय दुकान से पूछ सकते हैं।")}</p>}
      {hits.slice(0,limit).map(p=><button className="medicineRow" key={p.code??p.name} onClick={()=>choose(p)}><span><strong>{p.name}</strong><small>{p.code ? t("Pack","पैक")+" · "+p.pack+"　#"+p.code : t("My saved name","मेरी सहेजी दवा")}</small></span><span aria-hidden="true">→</span></button>)}
      {hits.length>limit&&<button className="textBtn" onClick={()=>setLimit(limit+12)}>{t("Show more results","और परिणाम देखें")}</button>}
      <button className="customEntry" onClick={()=>choose({code:null,name:query.trim()})}>{t("Ask a pharmacy about","दुकान से इस नाम के बारे में पूछें")} · {query.trim()}</button></>}</>}</section>}
    {!query.trim()&&!rxLines.length&&<div className="homeResources">
      <section className="sampleInvite"><div><h2>{t("Try a pharmacy comparison","दुकानों की तुलना आज़माएँ")}</h2><p>{t("Explore two medicines at example pharmacies. Use your own UP PIN.","उदाहरण की दुकानों पर दो दवाएँ देखें। उत्तर प्रदेश का अपना पिन डालें।")}</p></div>
        <a className="action" href="/plan?example=1">{t("Try sample stock","उदाहरण का स्टॉक देखें")} →</a></section>
      <div className="quickTasks">
        <a href="/directory"><strong>{t("Find a public pharmacy","सरकारी दवा केंद्र खोजें")}</strong><span>{t("Addresses and phone numbers by PIN","पिन से पता और फ़ोन नंबर")} →</span></a>
        <a href="/illness"><strong>{t("Search by illness","बीमारी से खोजें")}</strong><span>{t("Read a patient guide","मरीज़ की मार्गदर्शिका पढ़ें")} →</span></a>
        <a href="/refills"><strong>{t("Check my refills","अपना रीफ़िल देखें")}</strong><span>{t("See how long my medicines will last","देखें मेरी दवाएँ कब तक चलेंगी")} →</span></a>
      </div></div>}
    </>}</main><SiteFooter t={t}/>
    {modal==="photo"&&<PhotoSearch t={t} close={()=>setModal(null)} use={openLines} onVerified={p=>{openLines([p.name]);choose(p);}}/>}
  </>;
}
createRoot(document.getElementById("finderRoot")!).render(<Finder/>);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
