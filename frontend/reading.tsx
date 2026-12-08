import {useEffect,useRef,useState} from "react";
import {Speak} from "./voice";
import {identity,json,post,type Product,type T} from "./common";
import {Pick,TicketStatus} from "./planner";
export function Schedule({lines,t}:{lines:string[];t:T}){
  const legend:Record<string,[string,string]>={OD:["Can mean once daily or right eye. Ask which was intended.","दिन में एक बार या दायीं आँख हो सकता है। अर्थ की पुष्टि करें।"],BD:["Twice a day","दिन में दो बार"],TDS:["Three times a day","दिन में तीन बार"],HS:["May mean bedtime or half-strength. Confirm.","सोते समय या आधी शक्ति हो सकती है। पुष्टि करें।"],SOS:["If needed. Ask when this applies.","ज़रूरत पड़ने पर। कब लेना है, पूछें।"],AC:["Before a meal","भोजन से पहले"],PC:["After a meal","भोजन के बाद"],SR:["Sustained release. Ask before breaking, crushing or chewing.","धीमे असर वाली दवा। तोड़ने, पीसने या चबाने से पहले पूछें।"]};
  const keys=Array.from(new Set(lines.join(" ").toUpperCase().match(/\b(?:OD|BD|TDS|HS|SOS|AC|PC|SR)\b/g)||[]));
  if(!keys.length)return null;
  return <details><summary>{t("Read the printed abbreviations","लिखे संक्षेपों के अर्थ देखें")}</summary>{keys.map(k=><p key={k}><b>{k}</b> · {t(...legend[k])}</p>)}<small>{t("Confirm the meaning on your own prescription with the pharmacist.","अपने पर्चे पर लिखे अर्थ की फार्मासिस्ट से पुष्टि करें।")}</small></details>;
}
export function ShareCrop({file,top,bottom,t,use}:{file:File;top:number;bottom:number;t:T;use:(p:Product)=>void}){
  const [pin,setPin]=useState(""),[shops,setShops]=useState<{id:number;name:string}[]>([]),[shop,setShop]=useState(""),[message,setMessage]=useState(""),[ticket,setTicket]=useState(""),[busy,setBusy]=useState(false);
  return <details><summary>{t("Ask a participating pharmacist to read this crop","चुना हिस्सा पढ़ने के लिए सहभागी फार्मासिस्ट से पूछें")}</summary><label>{t("Area PIN","क्षेत्र का पिन")}<input value={pin} maxLength={6} inputMode="numeric" onChange={e=>{setPin(e.target.value);setShop("");setShops([]);}}/></label>
    <button disabled={!/^[1-9]\d{5}$/.test(pin)||busy} onClick={async()=>{setBusy(true);try{const list=await json<typeof shops>("/citizen-api/nearby?pin="+pin);setShops(list);setMessage(list.length?"":t("No participating pharmacist found here.","यहाँ सहभागी फार्मासिस्ट नहीं मिला।"));}catch{setMessage(t("Lookup failed.","खोज विफल।"));}finally{setBusy(false);}}}>{t("Find a pharmacist","फार्मासिस्ट खोजें")}</button>
    {!!shops.length&&<><select aria-label={t("Choose pharmacy","दुकान चुनें")} value={shop} onChange={e=>setShop(e.target.value)}><option value="">{t("Choose pharmacy","दुकान चुनें")}</option>{shops.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select><button disabled={!shop||busy||!!ticket} onClick={async()=>{setBusy(true);try{const r=await json<{ticket:string}>("/citizen-api/pharmacist-review/"+shop+"?top="+top+"&bottom="+bottom,{method:"POST",body:file});setTicket(r.ticket);}catch{setMessage(t("Send failed. Use a smaller photo and retry.","भेजा नहीं गया। छोटी तस्वीर से दोबारा प्रयास करें।"));}finally{setBusy(false);}}}>{t("Share selected crop for 15 minutes","चुना हिस्सा 15 मिनट के लिए साझा करें")}</button></>}{message&&<p>{message}</p>}{ticket&&<TicketStatus token={ticket} t={t} onUse={use}/>}</details>;
}
type StripResult={key:string;status:"same_pack"|"same_presentation"|"different"|"unverified";pharmacist_review:boolean};
export function StripChecker({expected,products,t}:{expected:Product[];products:Product[];t:T}){
  const [file,setFile]=useState<File|null>(null),[text,setText]=useState(""),[chosen,setChosen]=useState<Product>();
  const [rows,setRows]=useState<StripResult[]>([]),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[cloud,setCloud]=useState(false);
  const [readings,setReadings]=useState<string[]>([]);const sequence=useRef(0);
  useEffect(()=>{const ctrl=new AbortController();json<{gemini_configured:boolean}>("/api/capabilities",{signal:ctrl.signal}).then(x=>setCloud(x.gemini_configured)).catch(()=>{});return()=>{ctrl.abort();sequence.current++;};},[]);
  function clear(){sequence.current++;setBusy(false);setChosen(undefined);setRows([]);setMessage("");}
  async function scan(provider:boolean){
    if(!file)return;clear();setText("");setReadings([]);const id=sequence.current;setBusy(true);
    try{const r=await json<{text:string}>("/api/read-label?enhance=true&cloud="+provider,{method:"POST",body:file});
      if(id!==sequence.current)return;
      const lines=r.text.split("\n").map(x=>x.trim()).filter(Boolean);setReadings(lines);setText(lines[0]||"");
      setMessage(lines.length?t("Check the printed pack, then select its exact presentation.","स्ट्रिप पर लिखे विवरण जाँचकर सही पैक चुनें।"):t("No readable label. Type the pack name.","लेबल नहीं पढ़ा गया। पैक का नाम लिखें।"));
    }catch{if(id===sequence.current)setMessage(t("Type the exact strip name to continue.","आगे बढ़ने के लिए स्ट्रिप पर लिखा सही नाम भरें।"));}
    finally{if(id===sequence.current)setBusy(false);}
  }
  async function compare(){
    if(!chosen)return;const id=++sequence.current;setBusy(true);setMessage("");
    try{const r=await post<StripResult[]>("/citizen-api/compare-strip?observed="+encodeURIComponent(identity(chosen)),expected.map(p=>({key:identity(p),units:1})));if(id===sequence.current)setRows(r);}
    catch{if(id===sequence.current)setMessage(t("Could not compare. Try again.","तुलना नहीं हुई। फिर कोशिश करें।"));}
    finally{if(id===sequence.current)setBusy(false);}
  }
  const labels={same_pack:t("Same catalogue pack","वही सूचीबद्ध पैक"),same_presentation:t("Listed ingredients, strength, form and release match","सूची में घटक, शक्ति, रूप और रिलीज़ समान"),different:t("Different presentation","अलग प्रस्तुति"),unverified:t("Unable to verify","पुष्टि नहीं हुई")};
  return <details className="stripCheck"><summary>{t("Check a strip against these medicines","इन दवाओं से स्ट्रिप मिलाएँ")}</summary>
    <label>{t("Strip photo at pickup","दवा लेते समय स्ट्रिप की तस्वीर")}<input type="file" accept="image/*" onChange={e=>{clear();setReadings([]);setFile(e.target.files?.[0]||null);setText("");}}/></label>
    <div className="buttonRow"><button disabled={!file||busy} onClick={()=>scan(false)}>{t("Read strip locally","स्ट्रिप को स्थानीय रूप से पढ़ें")}</button>
      {cloud&&<button disabled={!file||busy} onClick={()=>scan(true)}>{t("Send strip photo to Gemini","स्ट्रिप की फ़ोटो जेमिनी को भेजें")}</button>}</div>
    {readings.length>1&&<label>{t("Choose the printed medicine line","छपी हुई दवा की पंक्ति चुनें")}<select value={readings.includes(text)?text:""} onChange={e=>{clear();setText(e.target.value);}}><option value=""/>{readings.map((s,i)=><option key={i}>{s}</option>)}</select></label>}
    <Pick products={products} value={text} chosen={chosen} t={t} change={v=>{clear();setText(v);}} choose={p=>{clear();setChosen(p);}}/>
    <button disabled={!chosen||busy} onClick={compare}>{t("Compare with every confirmed line","हर पुष्ट पंक्ति से मिलाएँ")}</button>
    <div role="status">{busy?t("Checking the strip…","स्ट्रिप की जाँच हो रही है…"):message}
      {rows.map(r=><p key={r.key} className={"stripState "+r.status}><b>{expected.find(p=>identity(p)===r.key)?.name}</b> · {labels[r.status]}{r.pharmacist_review&&" · "+t("Pharmacist review required","फार्मासिस्ट जाँच आवश्यक")}</p>)}
      {rows.length>0&&<><p>{t("Show the pack and prescription to the pharmacist before a change.","दवा बदलने से पहले पैक और पर्चा फार्मासिस्ट को दिखाएँ।")}</p><Speak t={t} text={rows.map(r=>(expected.find(p=>identity(p)===r.key)?.name||"")+" · "+labels[r.status]).join(". ")}/></>}
    </div></details>;
}
