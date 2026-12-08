import {useEffect,useRef,useState} from "react";
import {TripComparison,type Quote} from "./trip";
import {KendraDirectory} from "./directory";
import type {Point} from "./proximity";
import {identity,json,money,post,readPlan,savePlan,stripDirections,type DraftLine,type Product,type T} from "./common";
import {normalizePackText,packMatcher} from "./pack-search";
import {StripChecker} from "./reading";
import {Speak} from "./voice";

type Offer={key:string;presentation:string;status:"confirmed"|"unknown"|"insufficient"|"stale";price:number|null;amount:number|null;observed:number|null;packs:number|null;pack:number|null};
type Shop={id:number;name:string;address:string;phone:string;point:Point;km:number|null;lines:Offer[]};
type Result=Omit<Quote,"stores"|"frontier">&{stores:(Omit<Quote["stores"][number],"lines">&Omit<Shop,"lines">&{lines:(Quote["stores"][number]["lines"][number]&Offer)[]})[];origin:Point|null;optimizer_limit:number;items:{key:string;name:string}[];frontier:(Quote["frontier"][number]&{legs_km:number[]})[]};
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
    {chosen?<p><strong>{chosen.name}</strong> · {chosen.pack} · {identity(chosen)} {chosen.mrp!=null&&" · PMBI MRP "+money(chosen.mrp)} <button type="button" onClick={()=>change(value)}>{t("Change","बदलें")}</button></p>:<>
      <label>{t("Confirm exact pack, strength and release","सही पैक, शक्ति और रिलीज़ की पुष्टि करें")}<select value="" onChange={e=>{const p=choices.find(x=>identity(x)===e.target.value);if(p)choose(p);}}><option value="">{t("Choose a presentation","दवा का सही रूप चुनें")}</option>{groups.filter(g=>g.items.length).map(g=><optgroup key={g.label} label={g.label}>{g.items.map(p=><option key={identity(p)} value={identity(p)}>{p.name} · {p.composition||p.pack} · {identity(p)}</option>)}</optgroup>)}</select></label>
      {q&&!loading&&!choices.length&&<small>{error?t("Brand search unavailable. Retry or ask a pharmacist.","ब्रांड खोज उपलब्ध नहीं है। फिर प्रयास करें या फार्मासिस्ट से पूछें।"):t("No match yet. Check the spelling on the original.","मिलान नहीं मिला। मूल नाम की वर्तनी जाँचें।")}</small>}</>}</>;
}
const statusText=(status:string,t:T)=>({confirmed:t("Reported available","उपलब्ध बताया गया"),unknown:t("Call to confirm","फ़ोन कर पुष्टि करें"),insufficient:t("Insufficient stock","स्टॉक कम"),stale:t("Old stock report","पुरानी स्टॉक रिपोर्ट")}[status]||status);
type Ticket={state:string;expires:number;hold_code?:string;medicine?:Product};
export function TicketStatus({token,t,onUse}:{token:string;t:T;onUse?:(p:Product)=>void}){
  const [result,setResult]=useState<Ticket|null>(null),[error,setError]=useState(false);
  useEffect(()=>{
    let active=true, pollTimer:ReturnType<typeof setTimeout>, expiryTimer:ReturnType<typeof setTimeout>;
    setResult(null);setError(false);
    function expire(){
      active=false;clearTimeout(pollTimer);setResult(null);setError(true);
    }
    async function poll(){
      try{
        const response=await fetch("/citizen-api/ticket",{headers:{"X-Ticket":token},cache:"no-store"});
        if(!active)return;
        if(response.status===404){expire();return;}
        if(!response.ok)throw Error();
        const ticket:Ticket=await response.json();
        if(!active)return;
        const remaining=ticket.expires*1000-Date.now();
        if(remaining<=0){expire();return;}
        setResult(ticket);setError(false);clearTimeout(expiryTimer);
        expiryTimer=setTimeout(expire,remaining);
        if(ticket.state==="pending")pollTimer=setTimeout(poll,12000);
      }catch{if(active){setError(true);pollTimer=setTimeout(poll,15000);}}
    }
    void poll();
    return()=>{active=false;clearTimeout(pollTimer);clearTimeout(expiryTimer);};
  },[token]);
  const labels:Record<string,string>={pending:t("Waiting for the pharmacist","फार्मासिस्ट के जवाब की प्रतीक्षा"),clarify:t("Check the original with the prescriber","मूल पर्चा डॉक्टर से जाँचें"),reviewed:t("Pharmacist reviewed","फार्मासिस्ट ने जाँचा"),available:t("Pharmacy replied available","दुकान ने उपलब्ध बताया"),sold_out:t("Pharmacy replied sold out","दुकान ने स्टॉक खत्म बताया"),held:t("Set aside by the pharmacy","दुकान ने अलग रख दिया")};
  if(error)return <p role="status">{t("Reply unavailable or expired.","उत्तर उपलब्ध नहीं है या समय समाप्त है।")}</p>;
  return <p role="status">{labels[result?.state||"pending"]} {result?.hold_code&&<b>{result.hold_code} · {t("until","तक")} {new Date(result.expires*1000).toLocaleTimeString()}</b>} {result?.medicine&&<button onClick={()=>onUse?.(result.medicine!)}>{t("Use reviewed presentation","जाँची गई दवा चुनें")} · {result.medicine.name}</button>}</p>;
}
function AskShop({shop,line,units,whole,t}:{shop:Shop;line:Offer;units:number;whole:boolean;t:T}){
  const [ticket,setTicket]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  async function send(hold:boolean){setBusy(true);try{const r=await post<{ticket:string}>("/citizen-api/check",{shop:shop.id,key:line.key,units,whole_packs:whole,hold});setTicket(r.ticket);}
    catch{setMessage(t("A recent request may already be pending. Call the shop or try again later.","हाल में अनुरोध भेजा गया हो सकता है। दुकान को फ़ोन करें या बाद में प्रयास करें।"));}finally{setBusy(false);}}
  return ticket?<TicketStatus token={ticket} t={t}/>:<><button disabled={busy} onClick={()=>send(line.status==="confirmed")}>{line.status==="confirmed"?t("Ask for a 90-minute pickup hold","90 मिनट के लिए अलग रखने को कहें"):t("Ask pharmacy to check stock","दुकान से स्टॉक पूछें")}</button>{message&&<small>{message}</small>}</>;
}
export function Planner({products,t,hi}:{products:Product[];t:T;hi:boolean}){
  const [lines,setLines]=useState<DraftLine[]>(()=>{const saved=readPlan();return saved.length?saved:[{text:""}];});
  const [pin,setPin]=useState(""),[gps,setGps]=useState<Point|null>(null),[subs,setSubs]=useState(false);
  const [result,setResult]=useState<Result|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  const version=useRef(0);
  const selected=lines.filter(l=>l.product&&Number.isInteger(Number(l.quantity))&&Number(l.quantity)>0&&Number(l.quantity)<=99999);
  const unresolved=lines.filter(l=>!selected.includes(l));
  function clear(){version.current++;setResult(null);setMessage("");setBusy(false);}
  function edit(next:DraftLine[]){clear();setLines(next);savePlan(next);}
  function patch(i:number,p:Partial<DraftLine>){edit(lines.map((l,j)=>j===i?{...l,...p}:l));}
  async function quote(e:React.FormEvent){
    e.preventDefault();clear();const seq=version.current;
    if(selected.length===0){setMessage(t("Confirm a presentation and quantity first.","पहले दवा का सही रूप और मात्रा दर्ज करें।"));return;}
    if(selected.length>40){setMessage(t("Check up to 40 presentations at once.","एक बार में 40 तक दवाएँ जाँचें।"));return;}
    const keys=selected.map(l=>identity(l.product!));if(new Set(keys).size!==keys.length){setMessage(t("Combine duplicate presentations into one quantity.","एक जैसी दवा की मात्रा एक पंक्ति में जोड़ें।"));return;}
    setBusy(true);
    try{const r=await post<Result>("/citizen-api/basket",{pin,substitutes:subs,...(gps?{latitude:gps[0],longitude:gps[1]}:{}),items:selected.map(l=>({key:identity(l.product!),units:Number(l.quantity),whole_packs:!!l.whole}))});if(seq===version.current)setResult(r);}
    catch{if(seq===version.current)setMessage(t("Could not check pharmacies. Check the PIN and quantities, then retry.","दुकानों की जाँच नहीं हुई। पिन और मात्राएँ जाँचकर फिर प्रयास करें।"));}finally{if(seq===version.current)setBusy(false);}
  }
  function locate(){if(!navigator.geolocation){setMessage(t("Use your PIN below.","नीचे पिन भरें।"));return;}navigator.geolocation.getCurrentPosition(p=>{clear();setGps([p.coords.latitude,p.coords.longitude]);},()=>setMessage(t("Location unavailable. Your PIN can still be used.","स्थान नहीं मिला। पिन इस्तेमाल करें।")),{timeout:8000});}
  return <><section className="finderPanel"><h1>{t("Compare my pharmacy trip","दुकानों और खर्च की तुलना")}</h1>
    {lines.map((l,i)=><article key={i}><Pick value={l.text} chosen={l.product} products={products} t={t} change={text=>patch(i,{text,product:undefined})} choose={product=>patch(i,{product})}/>
      <div className="lineControls"><label>{t("Quantity needed","आवश्यक मात्रा")}<input aria-label={t("Quantity needed","आवश्यक मात्रा")} type="number" min="1" max="99999" value={l.quantity||""} onChange={e=>patch(i,{quantity:e.target.value})}/></label>
      <label>{t("Count as","इकाई")}<select value={l.whole?"pack":"unit"} onChange={e=>patch(i,{whole:e.target.value==="pack"})}><option value="unit">{t("Tablets / capsules","गोलियाँ / कैप्सूल")}</option><option value="pack">{t("Whole packs / bottles","पूरे पैक / बोतलें")}</option></select></label>
      <button onClick={()=>edit(lines.filter((_,j)=>j!==i))}>{t("Remove","हटाएँ")}</button></div></article>)}
    {!!selected.length&&<StripChecker expected={selected.map(l=>l.product!)} products={products} t={t}/>}
    <button disabled={lines.length>=40} onClick={()=>edit([...lines,{text:""}])}>{t("Add another medicine","एक और दवा जोड़ें")}</button>
    <form onSubmit={quote}><label>{t("Area PIN code","क्षेत्र का पिन कोड")}<input required pattern="[1-9][0-9]{5}" inputMode="numeric" maxLength={6} value={pin} onChange={e=>{clear();setPin(e.target.value);}}/></label>
    <button type="button" onClick={locate}>{gps?t("Location added","स्थान जोड़ा गया"):t("Use GPS for distances","दूरी के लिए जीपीएस इस्तेमाल करें")}</button>
    <label className="consent"><input type="checkbox" checked={subs} onChange={e=>{clear();setSubs(e.target.checked);}}/>{t("Compare matching Jan Aushadhi presentations for pharmacist review","फार्मासिस्ट से जाँच हेतु समान जन औषधि विकल्पों की तुलना करें")}</label>
    <button className="solid" disabled={busy||!selected.length}>{busy?t("Checking…","जाँच जारी…"):t("Compare pharmacies","दुकानों की तुलना करें")}</button></form><p role="status">{message}</p></section>
    {result&&<section className="finderPanel"><h2>{t("Where each medicine is available","हर दवा कहाँ उपलब्ध है")}</h2>
      {!!unresolved.length&&<p>{t("Still needs confirmation","अभी पुष्टि बाकी है")} · {unresolved.map(l=>l.text||"—").join(", ")}</p>}
      {result.items.map((item,i)=><article key={item.key}><h3>{item.name}</h3>
        {!result.stores.some(s=>s.lines[i].status==="confirmed")&&<p>{t("No fresh report covers this quantity. Call a listed pharmacy before travelling.","इस मात्रा की ताज़ा पुष्टि नहीं मिली। जाने से पहले दुकान को फ़ोन करें।")}</p>}
        {(()=>{const ranked=[...result.stores].sort((a,b)=>(a.lines[i].amount??Infinity)-(b.lines[i].amount??Infinity)||(a.km??Infinity)-(b.km??Infinity));
          const confirmed=ranked.filter(s=>s.lines[i].status==="confirmed").length;
          const shown=Math.min(3,confirmed||ranked.length);
          const offers=ranked.map(s=>{const line=s.lines[i];return <div className="shopOffer" key={s.id}><b>{s.name}</b> · {s.km!=null&&s.km+" km · "}{statusText(line.status,t)} {line.amount!=null&&" · "+money(line.amount)+" ("+line.packs+" × "+money(line.price!)+")"}
          {line.key!==item.key&&<p>{t("Matching pack for pharmacist review","फार्मासिस्ट से जाँच हेतु पैक")} · {line.presentation}</p>}<small>{s.address} {line.observed&&" · "+new Date(line.observed*1000).toLocaleString()}</small> <a href={"tel:"+s.phone}>{t("Call","फ़ोन")}</a> <AskShop shop={s} line={line} t={t} units={Number(selected[i].quantity)} whole={!!selected[i].whole}/></div>;});
          return <>{offers.slice(0,shown)}{offers.length>shown&&<details><summary>{t("Other pharmacy reports","अन्य दुकानों की रिपोर्ट")} ({offers.length-shown})</summary>{offers.slice(shown)}</details>}</>;
        })()}</article>)}
      {result.items.length<=result.optimizer_limit?<TripComparison quote={result} hi={hi} settings={{extra:0,budget:null}} partial={!!unresolved.length}/>:<p>{t("Per-item results shown. Compare up to eight distinct items for a combined trip.","हर दवा के परिणाम ऊपर हैं। संयुक्त यात्रा के लिए आठ तक अलग दवाएँ चुनें।")}</p>}
      {result.frontier.map((p,i)=>p.legs_km.length>0&&<p key={i}>{p.stops.map(s=>result.stores[s].name).join(" → ")} · {p.legs_km.join(" + ")} km · {t("straight-line distances between stops","दुकानों के बीच सीधी दूरी")}</p>)}
      <Speak t={t} text={result.items.map((r,i)=>r.name+" · "+(result.stores.filter(s=>s.lines[i].status==="confirmed").map(s=>s.name+" "+money(s.lines[i].amount!)).join(", ")||t("unconfirmed","पुष्टि बाकी"))).join(". ")}/>
      <KendraDirectory pin={pin} t={t} origin={result.origin} lines={lines.map(l=>l.text)} partners={result.stores.map(s=>({point:s.point,label:s.name,status:s.lines.some(l=>l.status==="confirmed")?"confirmed":"stale"}))}/></section>}</>;
}
