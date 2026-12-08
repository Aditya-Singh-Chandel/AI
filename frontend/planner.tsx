import {useEffect,useRef,useState} from "react";
import {TripComparison,type Quote} from "./trip";
import {KendraDirectory} from "./directory";
import type {Point} from "./proximity";
import {identity,json,money,post,readPlan,savePlan,stripDirections,type DraftLine,type Product,type T} from "./common";
import {normalizePackText,packMatcher} from "./pack-search";
import {StripChecker} from "./reading";
import {MedicineOptions} from "./medicine-options";
import {GenericPrice,PickupOptions,type PickupTrips} from "./pickup-options";
import {Speak} from "./voice";
import {Steps} from "./navigation";

type Offer={key:string;presentation:string;status:"confirmed"|"reported"|"declined"|"unknown"|"insufficient"|"stale";price:number|null;amount:number|null;observed:number|null;packs:number|null;pack:number|null;reported_packs:number|null};
type Shop={id:number;name:string;address:string;phone:string|null;sample?:boolean;point:Point;km:number|null;lines:Offer[]};
type PublicOption={pm_pack:{code:string;name:string;pack:string;mrp:number}|null;edl_exact:boolean;edl_ingredient:boolean;pharmacist_review:boolean};
type Result=Omit<Quote,"stores"|"frontier">&{stores:(Omit<Quote["stores"][number],"lines">&Omit<Shop,"lines">&{lines:(Quote["stores"][number]["lines"][number]&Offer)[]})[];origin:Point|null;trips:PickupTrips;items:{key:string;name:string}[];public_options?:PublicOption[];frontier:(Quote["frontier"][number]&{legs_km:number[]})[]};
export function Pick({value,chosen,products,t,change,choose}:{value:string;chosen?:Product;products:Product[];t:T;change:(v:string)=>void;choose:(p:Product)=>void}){
  type References={matches:Product[];similar:Product[];name_only:Product[]};
  const [brands,setBrands]=useState<References|null>(null),[error,setError]=useState(false),[loading,setLoading]=useState(false);
  const q=normalizePackText(stripDirections(value).replace(/^(?:g|tab|cap|inj)\.\s*/i,"").trim());
  useEffect(()=>{const ctrl=new AbortController();setBrands(null);setError(false);setLoading(false);
    if(chosen||q.length<2)return;
    setLoading(true);
    const timer=setTimeout(()=>json<References>("/citizen-api/references?"+new URLSearchParams({q}),{signal:ctrl.signal})
      .then(data=>{if(!ctrl.signal.aborted)setBrands(data);})
      .catch(()=>{if(!ctrl.signal.aborted)setError(true);}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false);}),180);
    return()=>{clearTimeout(timer);ctrl.abort();};},[q,chosen]);
  const packs=q&&!chosen?products.filter(packMatcher(q)).slice(0,20):[];
  const active=(p:Product)=>p.reference?.startsWith("in:")&&!p.retired;
  const groups=[
    {label:t("Catalogue matches","सूची में मिलान"),items:[...packs,...(brands?.matches.filter(active)??[])]},
    {label:t("Name only · verify strength","केवल नाम मिला · शक्ति जाँचें"),items:brands?.name_only.filter(active)??[]},
    {label:t("Similar spelling · verify name","मिलती वर्तनी · नाम जाँचें"),items:brands?.similar.filter(active)??[]}
  ];
  const choices=groups.flatMap(g=>g.items);
  return <><label>{t("Medicine as written","लिखा हुआ दवा का नाम")}<input maxLength={240} value={value} onChange={e=>change(e.target.value)}/></label>
    {chosen?<p><strong>{chosen.name}</strong> · {chosen.pack} · {identity(chosen)} {chosen.mrp!=null&&chosen.mrp>0&&" · PMBI MRP "+money(chosen.mrp)} <button type="button" onClick={()=>change(value)}>{t("Change","बदलें")}</button></p>:<>
      <label>{t("Confirm exact pack, strength and release","सही पैक, शक्ति और रिलीज़ की पुष्टि करें")}<select value="" onChange={e=>{const p=choices.find(x=>identity(x)===e.target.value);if(p)choose(p);}}><option value="">{t("Choose a presentation","दवा का सही रूप चुनें")}</option>{groups.filter(g=>g.items.length).map(g=><optgroup key={g.label} label={g.label}>{g.items.map(p=><option key={identity(p)} value={identity(p)}>{p.name} · {p.composition||p.pack} · {identity(p)}</option>)}</optgroup>)}</select></label>
      {q&&!loading&&!choices.length&&<small>{error?t("Brand search unavailable. Retry or ask a pharmacist.","ब्रांड खोज उपलब्ध नहीं है। फिर प्रयास करें या फार्मासिस्ट से पूछें।"):t("No match yet. Check the spelling on the original.","मिलान नहीं मिला। मूल नाम की वर्तनी जाँचें।")}</small>}</>}</>;
}
const statusText=(status:string,t:T)=>({confirmed:t("Reported available","उपलब्ध बताया गया"),reported:t("Pharmacist confirmed this quantity · ask for the price","फार्मासिस्ट ने मात्रा की पुष्टि की · कीमत पूछें"),declined:t("Pharmacy cannot supply this quantity","दुकान यह मात्रा नहीं दे सकती"),unknown:t("Awaiting a stock report","स्टॉक रिपोर्ट की प्रतीक्षा है"),insufficient:t("Insufficient stock","स्टॉक कम"),stale:t("Old stock report","पुरानी स्टॉक रिपोर्ट")}[status]||status);
const hasStock=(s:string)=>s==="confirmed"||s==="reported";
type Ticket={state:string;expires:number;hold_code?:string;medicine?:Product};
let ticketStreams=0;
export function TicketStatus({token,t,onUse,onAnswered}:{token:string;t:T;onUse?:(p:Product)=>void;onAnswered?:()=>void}){
  const [result,setResult]=useState<Ticket|null>(null),[error,setError]=useState(false);
  const notify=useRef(onAnswered);
  useEffect(()=>{notify.current=onAnswered;},[onAnswered]);
  useEffect(()=>{
    let active=true, pollTimer:ReturnType<typeof setTimeout>, expiryTimer:ReturnType<typeof setTimeout>;
    const connection=new AbortController();
    setResult(null);setError(false);
    function expire(){
      active=false;connection.abort();clearTimeout(pollTimer);setResult(null);setError(true);
    }
    function receive(ticket:Ticket){
      if(!active)return false;
      const remaining=ticket.expires*1000-Date.now();
      if(ticket.state==="expired"||remaining<=0){expire();return false;}
      setResult(ticket);setError(false);clearTimeout(expiryTimer);expiryTimer=setTimeout(expire,remaining);
      if(ticket.state==="available"||ticket.state==="sold_out")notify.current?.();
      return ticket.state==="pending";
    }
    async function updates(){
      if(ticketStreams>=2){pollTimer=setTimeout(poll,12000);return;}
      ticketStreams++;
      try{
        const r=await fetch("/citizen-api/ticket/events",{headers:{"X-Ticket":token},cache:"no-store",signal:connection.signal});
        if(r.status===404){expire();return;}
        if(!r.ok||!r.body||!r.headers.get("content-type")?.includes("text/event-stream"))throw Error();
        const reader=r.body.getReader(),decoder=new TextDecoder();let buffer="";
        while(active){
          const {value,done}=await reader.read();if(done)break;
          buffer+=decoder.decode(value,{stream:true});let end=buffer.indexOf("\n\n");
          while(end>=0){
            const data=buffer.slice(0,end).split("\n").find(row=>row.startsWith("data:"));
            buffer=buffer.slice(end+2);
            if(data&&!receive(JSON.parse(data.slice(5)))){await reader.cancel();return;}
            end=buffer.indexOf("\n\n");
          }
        }
      }catch{/* Resume from the private ticket snapshot after a disconnected stream. */}
      finally{ticketStreams--;}
      if(active)pollTimer=setTimeout(poll,4000);
    }
    async function poll(){
      try{
        const response=await fetch("/citizen-api/ticket",{headers:{"X-Ticket":token},cache:"no-store",signal:connection.signal});
        if(!active)return;
        if(response.status===404){expire();return;}
        if(!response.ok)throw Error();
        const ticket:Ticket=await response.json();
        if(!active)return;
        if(receive(ticket))void updates();
      }catch{if(active){setError(true);pollTimer=setTimeout(poll,15000);}}
    }
    void poll();
    return()=>{active=false;connection.abort();clearTimeout(pollTimer);clearTimeout(expiryTimer);};
  },[token]);
  const labels:Record<string,string>={pending:t("Waiting for the pharmacist","फार्मासिस्ट के जवाब की प्रतीक्षा"),clarify:t("Check the original with the prescriber","मूल पर्चा डॉक्टर से जाँचें"),reviewed:t("Pharmacist reviewed","फार्मासिस्ट ने जाँचा"),available:t("Pharmacy replied available","दुकान ने उपलब्ध बताया"),sold_out:t("Pharmacy cannot supply the requested quantity","दुकान माँगी गई मात्रा नहीं दे सकती"),held:t("Set aside by the pharmacy","दुकान ने अलग रख दिया")};
  if(error)return <p role="status">{t("Reply unavailable or expired.","उत्तर उपलब्ध नहीं है या समय समाप्त है।")}</p>;
  return <p role="status">{labels[result?.state||"pending"]} {result?.hold_code&&<b>{result.hold_code} · {t("until","तक")} {new Date(result.expires*1000).toLocaleTimeString()}</b>} {result?.medicine&&<button onClick={()=>onUse?.(result.medicine!)}>{t("Use reviewed presentation","जाँची गई दवा चुनें")} · {result.medicine.name}</button>}</p>;
}

type NearbyReply={tickets:{ticket:string;name:string;shop:number;km:number}[];fresh:number;cooldown:number;participants:number;location_known:boolean};
function NearbyEnquiry({item,pin,origin,t,onAnswered}:{item:{key:string;units:number;whole_packs:boolean};pin:string;origin:Point|null;t:T;onAnswered:()=>void}){
  const key="dg.nearby."+JSON.stringify([pin,origin,item]);
  const [saved,setSaved]=useState<{result:NearbyReply;until:number}|null>(()=>{
    try{const stored=JSON.parse(sessionStorage.getItem(key)||"null");return stored&&stored.until>Date.now()?stored:null;}catch{return null;}
  });
  const result=saved?.result;
  useEffect(()=>{
    if(!saved?.result.tickets.length)return;
    const timer=setTimeout(()=>{setSaved(null);try{sessionStorage.removeItem(key);}catch{}},Math.max(0,saved.until-Date.now()));
    return()=>clearTimeout(timer);
  },[key,saved]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(false);
  async function check(){
    setBusy(true);setError(false);
    try{const data=await post<NearbyReply>("/citizen-api/check-nearby",{...item,pin,...(origin?{latitude:origin[0],longitude:origin[1]}:{})});
      const next={result:data,until:Date.now()+7200000};setSaved(next);
      if(data.tickets.length)try{sessionStorage.setItem(key,JSON.stringify(next));}catch{}
    }catch{setError(true);}finally{setBusy(false);}
  }
  return <div className="nearbyEnquiry"><button disabled={busy||!!result?.tickets.length} onClick={check}>{busy?t("Contacting pharmacies…","दुकानों से पूछ रहे हैं…"):t("Verify live stock nearby","पास की दुकानों से स्टॉक पूछें")}</button>
    <small>{t("Ask up to five participating pharmacies within 3 km about this quantity.","3 किमी के अंदर अधिकतम पाँच सहभागी दुकानों से इस मात्रा के बारे में पूछें।")}</small>
    {error&&<p role="alert">{t("Could not send the enquiry. Retry or call a pharmacy.","पूछताछ नहीं भेजी गई। फिर कोशिश करें या दुकान को फ़ोन करें।")}</p>}
    {result&&<div role="status">{!result.location_known?t("Use GPS or a listed UP PIN to locate nearby shops.","पास की दुकानें ढूँढने के लिए जीपीएस या सूचीबद्ध यूपी पिन दें।"):
      !result.participants?t("No participating pharmacy within 3 km. Use the public counter contacts.","3 किमी में कोई सहभागी दुकान नहीं है। सरकारी केंद्र के संपर्क देखें।"):
      result.tickets.length?t("Requests sent","अनुरोध भेजे गए")+" · "+result.tickets.length:
      result.cooldown?t("Nearby pharmacies were recently asked. The same request can be sent again after two hours.","पास की दुकानों से हाल ही में पूछा गया है। दो घंटे बाद फिर पूछ सकते हैं।"):
      t("The nearby pharmacies already have current reports.","पास की दुकानों की ताज़ा रिपोर्ट पहले से उपलब्ध है।")}
      {result.tickets.map(row=><div key={row.ticket}><b>{row.name}</b> · {row.km} km<TicketStatus token={row.ticket} t={t} onAnswered={onAnswered}/></div>)}</div>}
  </div>;
}
export function AskShop({shop,line,units,whole,t,onAnswered}:{shop:{id:number};line:{key:string;status:string};units:number;whole:boolean;t:T;onAnswered?:()=>void}){
  const [ticket,setTicket]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  async function send(hold:boolean){setBusy(true);try{const r=await post<{ticket:string}>("/citizen-api/check",{shop:shop.id,key:line.key,units,whole_packs:whole,hold});setTicket(r.ticket);}
    catch{setMessage(t("A recent request may already be pending. Call the shop or try again later.","हाल में अनुरोध भेजा गया हो सकता है। दुकान को फ़ोन करें या बाद में प्रयास करें।"));}finally{setBusy(false);}}
  return ticket?<TicketStatus token={ticket} t={t} onAnswered={onAnswered}/>:<><button disabled={busy} onClick={()=>send(line.status==="confirmed")}>{line.status==="confirmed"?t("Ask for a 90-minute pickup hold","90 मिनट के लिए अलग रखने को कहें"):t("Ask pharmacy to check stock","दुकान से स्टॉक पूछें")}</button>{message&&<small>{message}</small>}</>;
}
export function Planner({products,t,hi}:{products:Product[];t:T;hi:boolean}){
  const params=new URLSearchParams(location.search);
  const example=params.get("example")==="1";
  const [source,setSource]=useState<"partners"|"sample">(()=>example||params.get("source")==="sample"?"sample":"partners");
  const [lines,setLines]=useState<DraftLine[]>(()=>{if(example)return [];const saved=readPlan();return saved.length?saved:[{text:""}];});
  const seeded=useRef(false), resultHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(example&&!seeded.current&&products.length){
      seeded.current=true;
      setLines(["23","240"].flatMap(code=>{const p=products.find(item=>item.code===code);
        return p?[{text:p.name,product:p,quantity:"1",whole:true}]:[];}));
    }
  },[example,products]);
  const [pin,setPin]=useState(()=>{const value=params.get("pin")||(example?"":sessionStorage.getItem("dg.pickupPin"))||"";return /^[1-9][0-9]{5}$/.test(value)?value:(example?"226001":"");});
  const [gps,setGps]=useState<Point|null>(null),[subs,setSubs]=useState(params.get("generics")==="1");
  const [result,setResult]=useState<Result|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  const version=useRef(0);
  const selected=lines.filter(l=>l.product&&Number.isInteger(Number(l.quantity))&&Number(l.quantity)>0&&Number(l.quantity)<=99999);
  const unresolved=lines.filter(l=>l.text.trim()&&!selected.includes(l));
  const sample=source==="sample";
  function clear(){version.current++;setResult(null);setMessage("");setBusy(false);}
  function edit(next:DraftLine[]){clear();setLines(next);if(!example)savePlan(next);}
  function patch(i:number,p:Partial<DraftLine>){edit(lines.map((l,j)=>j===i?{...l,...p}:l));}
  const basketInput={pin,substitutes:subs,...(gps?{latitude:gps[0],longitude:gps[1]}:{}),
    items:selected.map(l=>({key:identity(l.product!),units:Number(l.quantity),whole_packs:!!l.whole}))};
  async function refreshReply(){
    const seq=++version.current;
    try{const r=await post<Result>("/citizen-api/basket/refresh",basketInput);if(seq===version.current)setResult(r);}
    catch{if(seq===version.current)setMessage(t("Compare pharmacies again to refresh the trip after the reply.","जवाब के बाद यात्रा अपडेट करने के लिए दुकानों की तुलना फिर करें।"));}
  }
  async function compare(stockSource=source,includeGenerics=subs,items=basketInput.items){
    clear();const seq=version.current;
    if(selected.length===0){setMessage(t("Confirm a presentation and quantity first.","पहले दवा का सही रूप और मात्रा दर्ज करें।"));return;}
    if(selected.length>40){setMessage(t("Check up to 40 presentations at once.","एक बार में 40 तक दवाएँ जाँचें।"));return;}
    const keys=selected.map(l=>identity(l.product!));
    if(new Set(keys).size!==keys.length){setMessage(t("Combine duplicate presentations into one quantity.","एक जैसी दवा की मात्रा एक पंक्ति में जोड़ें।"));return;}
    setBusy(true);
    try{
      const r=await post<Result>(stockSource==="sample"?"/citizen-api/sample-basket":"/citizen-api/basket",{...basketInput,items,substitutes:includeGenerics});
      if(seq!==version.current)return;
      setResult(r);
      if(!example)try{sessionStorage.setItem("dg.pickupPin",pin);}catch{}
      requestAnimationFrame(()=>{resultHeading.current?.focus({preventScroll:true});resultHeading.current?.scrollIntoView({block:"start"});});
    }catch (error){
      if(seq===version.current)setMessage(error instanceof Error&&error.message==="Sample pharmacies require a listed UP PIN"?
        t("This PIN is outside the sample UP directory. Enter a listed UP PIN or switch to live stock.","यह पिन यूपी की उदाहरण सूची में नहीं है। सूची का पिन भरें या असली स्टॉक चुनें।"):
        t("Could not check pharmacies. Check the PIN and quantities and retry.","दुकानों की जाँच नहीं हुई। पिन और मात्रा जाँचकर फिर प्रयास करें।"));
    }finally{if(seq===version.current)setBusy(false);}
  }
  function compareUnits(i:number,units:number){
    patch(lines.indexOf(selected[i]),{quantity:String(units),whole:false});
    setSubs(true);
    void compare(source,true,basketInput.items.map((item,j)=>j===i?{...item,units,whole_packs:false}:item));
  }
  function setMode(mode:"partners"|"sample"){clear();setSource(mode);}
  function locate(){if(!navigator.geolocation){setMessage(t("Use your PIN below.","नीचे पिन भरें।"));return;}
    const seq=version.current;
    navigator.geolocation.getCurrentPosition(p=>{if(seq!==version.current)return;clear();setGps([p.coords.latitude,p.coords.longitude]);},
      ()=>{if(seq===version.current)setMessage(t("Location unavailable. Your PIN can still be used.","स्थान नहीं मिला। पिन इस्तेमाल करें।"));},{timeout:8000});}
  const covered=result?.items.filter((_,i)=>result.stores.some(s=>hasStock(s.lines[i].status))).length??0;
  const name=(s:Shop)=>s.sample?t(s.name,"उदाहरण दुकान "+s.name.slice(-1)):s.name;
  return <><Steps current={result?3:2} t={t}/>
    <section className="finderPanel planPanel"><h1>{t("Compare my pharmacy trip","दुकानों और खर्च की तुलना")}</h1>
      <p>{t("Confirm the exact pack and how much you need. A one-pack comparison checks the price of one sealed pack.","सही पैक और ज़रूरी मात्रा की पुष्टि करें। एक पैक चुनने पर एक बंद पैक की कीमत दिखेगी।")}</p>
      {example&&!lines.length&&!seeded.current&&<p role="status">{t("Loading the two example packs…","दो उदाहरण पैक खुल रहे हैं…")}</p>}
      {lines.map((l,i)=><article className="basketLine" key={i}><h3>{t("Medicine","दवा")} {i+1}</h3>
        <Pick value={l.text} chosen={l.product} products={products} t={t} change={text=>patch(i,{text,product:undefined})}
          choose={product=>patch(i,{product,...(!l.quantity&&product.code&&!product.units_per_pack?{whole:true}:{})})}/>
        <div className="lineControls"><label>{t("Quantity needed","आवश्यक मात्रा")}<input aria-label={t("Quantity needed","आवश्यक मात्रा")} type="number" min="1" max="99999" value={l.quantity||""} onChange={e=>patch(i,{quantity:e.target.value})}/></label>
        <label>{t("Count as","इकाई")}<select value={l.whole?"pack":"unit"} onChange={e=>patch(i,{whole:e.target.value==="pack"})}><option value="unit">{t("Tablets / capsules","गोलियाँ / कैप्सूल")}</option><option value="pack">{t("Whole packs / bottles","पूरे पैक / बोतलें")}</option></select></label>
        <button onClick={()=>edit(lines.filter((_,j)=>j!==i))}>{t("Remove","हटाएँ")}</button></div></article>)}
      <button disabled={lines.length>=40} onClick={()=>edit([...lines,{text:""}])}>{t("Add another medicine","एक और दवा जोड़ें")}</button>
      <form className="locationForm" onSubmit={e=>{e.preventDefault();void compare();}}><h2>{t("Where do you need your medicines?","दवाएँ कहाँ चाहिए?")}</h2>
        <div className="lineControls"><label>{t("Area PIN code","क्षेत्र का पिन कोड")}<input required pattern="[1-9][0-9]{5}" placeholder="226001" inputMode="numeric" maxLength={6} value={pin} onChange={e=>{clear();setGps(null);setPin(e.target.value);}}/></label>
        <button type="button" onClick={locate}>{gps?t("Location added","स्थान जोड़ा गया"):t("Use GPS for distances","दूरी के लिए जीपीएस इस्तेमाल करें")}</button></div>
        <fieldset className="sourceSwitch"><legend>{t("Stock source","स्टॉक का स्रोत")}</legend>
          <label><input type="radio" name="stockSource" checked={!sample} onChange={()=>setMode("partners")}/>{t("Live pharmacy reports","दुकानों की असली रिपोर्ट")}</label>
          <label><input type="radio" name="stockSource" checked={sample} onChange={()=>setMode("sample")}/>{t("Sample pharmacies","उदाहरण की दुकानें")}</label></fieldset>
        {sample&&<p className="sampleNote">{t("Practice with fictional shops, prices and stock for this UP PIN.","इस पिन की काल्पनिक दुकानों, कीमतों और स्टॉक से तुलना आज़माएँ।")}</p>}
        <label className="consent"><input type="checkbox" checked={subs} onChange={e=>{clear();setSubs(e.target.checked);}}/>{t("Include matching Jan Aushadhi packs and other brands for pharmacist review","फार्मासिस्ट की जाँच के लिए समान जन औषधि पैक और दूसरे ब्रांड शामिल करें")}</label>
        {unresolved.length>0&&<p>{t("Still needs confirmation","अभी पुष्टि बाकी है")} · {unresolved.map(l=>l.text).join(", ")}</p>}
        <button className="solid" disabled={busy||!selected.length}>{busy?t("Checking pharmacies…","दुकानें जाँच रहे हैं…"):t("Compare pharmacies","दुकानों की तुलना करें")}</button>
      </form><p role="status">{message}</p></section>
    {result&&<section className="finderPanel resultsPanel" aria-label={t("Pharmacy results","दुकानों के परिणाम")}>
      {sample&&<p className="sampleNote">{t("Sample results · Fictional shops and prices. Use live reports to plan a real visit.","उदाहरण के परिणाम · काल्पनिक दुकानें और कीमतें। असली यात्रा के लिए दुकानों की असली रिपोर्ट चुनें।")}</p>}
      <h2 ref={resultHeading} tabIndex={-1}>{t("Where each medicine is available","हर दवा कहाँ उपलब्ध है")}</h2>
      <p className="quoteSummary">{!sample&&!covered?(result.stores.length?t("No pharmacy has confirmed the requested quantities yet","किसी दुकान ने अभी माँगी गई मात्रा की पुष्टि नहीं की है"):t("Live stock is unknown in this area","इस क्षेत्र में असली स्टॉक की जानकारी नहीं मिली")):<>{covered} / {result.items.length} {sample?t("medicines covered in this example","दवाएँ इस उदाहरण में मिलीं"):t("medicines with reported stock","दवाओं का स्टॉक बताया गया")}</>} · {t("PIN","पिन")} {pin}</p>
      {result.trips&&<PickupOptions result={result} t={t} sample={sample} unresolved={unresolved.map(l=>l.text)} substitutes={subs} compareUnits={compareUnits} enableGenerics={()=>{setSubs(true);void compare(source,true);}}/>}
      {!sample&&!result.stores.length&&<p>{t("No participating pharmacy is reporting here. Call a listed Jan Aushadhi centre below about your exact pack.","यहाँ कोई सहभागी दुकान रिपोर्ट नहीं कर रही है। अपने सही पैक के लिए नीचे दिए जन औषधि केंद्र पर फ़ोन करें।")}</p>}
      {!!unresolved.length&&<p>{t("Still needs confirmation","अभी पुष्टि बाकी है")} · {unresolved.map(l=>l.text).join(", ")}</p>}
      {result.items.map((item,i)=><article key={item.key}><h3>{item.name}</h3>
        {result.trips?.generic_lines[i]&&<GenericPrice line={result.trips.generic_lines[i]} stores={result.stores} t={t} sample={sample}
          changeUnits={n=>compareUnits(i,n)}/>}
        {!sample&&result.public_options?.[i]&&<PublicSupply option={result.public_options[i]} t={t}/>}
        {!sample&&(!result.stores.length||result.stores.some(s=>["unknown","stale"].includes(s.lines[i].status)))&&
          <NearbyEnquiry key={JSON.stringify([pin,gps,basketInput.items[i]])} item={basketInput.items[i]} pin={pin} origin={gps} t={t} onAnswered={refreshReply}/>}
        {!result.stores.some(s=>hasStock(s.lines[i].status))&&<><p>{sample?t("No sample shop covers this quantity.","इस मात्रा के लिए उदाहरण में स्टॉक नहीं है।"):t("No fresh report covers this quantity. Call a listed pharmacy before travelling.","इस मात्रा की ताज़ा पुष्टि नहीं मिली। जाने से पहले दुकान को फ़ोन करें।")}</p>
          </>}
        {!sample&&<ReviewOptions p={selected[i].product!} pin={pin} t={t}/>}
        {(()=>{const ranked=[...result.stores].sort((a,b)=>Number(hasStock(b.lines[i].status))-Number(hasStock(a.lines[i].status))||(a.lines[i].amount??Infinity)-(b.lines[i].amount??Infinity)||(a.km??Infinity)-(b.km??Infinity));
          const confirmed=ranked.filter(s=>hasStock(s.lines[i].status)).length;
          const shown=Math.min(3,confirmed||ranked.length);
          const offers=ranked.map(s=>{const line=s.lines[i];return <div className="shopOffer" key={s.id}>
            <div className="offerTop"><strong>{name(s)}</strong>{line.amount!=null&&<b>{money(line.amount)}</b>}</div>
            <p>{s.km!=null&&s.km+" "+t("km in a straight line","किमी सीधी दूरी")+" · "}{line.status==="insufficient"&&line.reported_packs===0?t("Pharmacy reported sold out","दुकान ने स्टॉक समाप्त बताया"):statusText(line.status,t)} {line.amount!=null&&" · "+line.packs+" × "+money(line.price!)}</p>
            {line.key!==item.key&&<p>{t("Matching pack for pharmacist review","फार्मासिस्ट से जाँच हेतु पैक")} · {line.presentation}</p>}
            <small>{s.address} {!sample&&line.observed&&" · "+new Date(line.observed*1000).toLocaleString()}</small>
            {!sample&&<div className="buttonRow">{s.phone&&<a className="action" href={"tel:"+s.phone}>{t("Call pharmacy","दुकान को फ़ोन करें")}</a>}
              <a className="action" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(s.point.join(","))} target="_blank" rel="noreferrer">{t("Open map","नक्शा खोलें")} ↗</a>
              {result.origin&&(!result.trips?.unroutable_stores?.includes(result.stores.indexOf(s))?<a className="action" href={"https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route="+encodeURIComponent(result.origin.join(",")+";"+s.point.join(","))} target="_blank" rel="noreferrer">{t("Road directions","सड़क मार्ग देखें")} ↗</a>:<small>{t("No driving route found.","सड़क मार्ग नहीं मिला।")}</small>)}
              <AskShop shop={s} line={line} t={t} units={Number(selected[i].quantity)} whole={!!selected[i].whole} onAnswered={refreshReply}/></div>}</div>;});
          return <>{offers.slice(0,shown)}{offers.length>shown&&<details><summary>{t("Other pharmacy reports","अन्य दुकानों की रिपोर्ट")} ({offers.length-shown})</summary>{offers.slice(shown)}</details>}</>;
        })()}</article>)}
      {result.frontier.length>0&&<details className="trip" open><summary>{t("Compare fixed fares or set a budget","तय किराये की तुलना करें या बजट बनाएँ")}</summary><TripComparison quote={result} hi={hi} settings={{extra:0,budget:null}} partial={!!unresolved.length}/></details>}
      <Speak t={t} text={(sample?t("Sample pharmacies. ","उदाहरण दुकानें। "):"")+result.items.map((r,i)=>r.name+" · "+(result.stores.filter(s=>hasStock(s.lines[i].status)).map(s=>name(s)+" "+(s.lines[i].amount==null?t("ask for price","कीमत पूछें"):money(s.lines[i].amount!))).join(", ")||t("unconfirmed","पुष्टि बाकी"))).join(". ")}/>
      {(!covered||sample)&&<button onClick={()=>{const mode=sample?"partners":"sample";setSource(mode);void compare(mode);}}>{sample?t("Check live stock for this list","इस सूची का असली स्टॉक जाँचें"):t("See sample shops for this PIN","इस पिन की उदाहरण दुकानें देखें")}</button>}
      {!sample&&<KendraDirectory pin={pin} t={t} origin={result.origin} lines={lines.map(l=>l.text)} partners={result.stores.map(s=>({point:s.point,label:s.name,status:s.lines.some(l=>hasStock(l.status))?"confirmed":"stale"}))}/>}
      {!!selected.length&&<StripChecker expected={selected.map(l=>l.product!)} products={products} t={t}/>}
    </section>}</>;
}

function ReviewOptions({p,pin,t}:{p:Product;pin:string;t:T}){
  const [open,setOpen]=useState(false);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t("Check ingredient matches and schemes","घटकों से विकल्प और योजनाएँ देखें")}</summary>
    {open&&<MedicineOptions p={p} pin={pin} t={t}/>}</details>;
}

function PublicSupply({option:o,t}:{option:PublicOption;t:T}){
  if(!o.pm_pack&&!o.edl_ingredient&&!o.pharmacist_review)return null;
  return <div className="publicSupply">
    {o.pharmacist_review&&<p className="reviewWarning"><strong>{t("Pharmacist review required","फार्मासिस्ट की जाँच ज़रूरी है")}</strong> · {t("Show your prescription before changing this medicine or brand.","यह दवा या ब्रांड बदलने से पहले अपना पर्चा दिखाएँ।")}</p>}
    {o.pm_pack&&<p>{t("Jan Aushadhi published MRP","जन औषधि प्रकाशित एमआरपी")} · <strong>{o.pm_pack.name}</strong> · {money(o.pm_pack.mrp)} / {o.pm_pack.pack} · #{o.pm_pack.code}</p>}
    {o.edl_ingredient&&<p>{o.edl_exact?t("This presentation is on the UP essential list. Ask the public counter about free supply.","यह रूप यूपी आवश्यक सूची में है। सरकारी काउंटर पर निःशुल्क स्टॉक पूछें।"):t("An ingredient is on the UP essential list. Confirm the prescribed combination with the public counter.","एक घटक यूपी आवश्यक सूची में है। सरकारी काउंटर से पर्चे के संयोजन की पुष्टि करें।")}</p>}
  </div>;
}
