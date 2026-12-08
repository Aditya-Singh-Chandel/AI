import {useState} from "react";
import {money,type T} from "./common";
import {saveText} from "./save-text";
import type {Point} from "./proximity";

export type CatalogueGeneric={code:string;name:string;pack:string;size:number|null;price:number;packs:number;amount:number};
type Offer={key:string;presentation:string;shop:number;price:number;packs:number;amount:number;observed:number};
type Generic={key:string;catalogue:CatalogueGeneric|null;confirmed:Offer|null;as_written:Offer|null;pharmacist_review:boolean;unit_count:number;unit_option:CatalogueGeneric|null};
type Journey={distance_m:number|null;distance_method:string;legs_m:(number|null)[];medicines:number};
type Route=Journey&{stops:number[];allocation:(number|null)[]};
type Counter=Journey&{code:string;address:string;pin:string;phone:string|null;point:Point|null};
export type PickupTrips={options:Route[];covered:number[];unroutable_stores:number[];unroutable_lines:number[];exhaustive:boolean;generic_lines:Generic[];catalogue_lines:number[];counters:Counter[];rate:number;road_factor:number;origin_source:string};
type Shop={name:string;sample?:boolean;address:string;point:Point;lines:{presentation:string;amount:number|null;price:number|null;packs:number|null}[]};
type PickupResult={items:{name:string;key:string}[];stores:Shop[];origin:Point|null;trips:PickupTrips};

const shopName=(s:Shop,t:T)=>s.sample?t(s.name,"उदाहरण दुकान "+s.name.slice(-1)):s.name;
const km=(meters:number,t:T)=>(meters/1000).toLocaleString(t("en-IN","hi-IN"),{minimumFractionDigits:meters>0&&meters<100?2:0,maximumFractionDigits:2})+" "+t("km","किमी");
const travel=(route:Journey,rate:number|null)=>route.distance_m===null||rate===null?null:Math.floor((route.distance_m*rate+500)/1000);
function distanceText(j:Journey,t:T,factor:number){
  switch(j.distance_method){
    case "road":return t("Road distance","सड़क की दूरी");
    case "estimate":return t("Estimated distance","अनुमानित दूरी")+" ("+factor+" × "+t("straight-line distance","सीधी दूरी")+")";
    case "mixed":return t("Road distance with some estimated legs","सड़क की दूरी और कुछ अनुमानित चरण");
    case "same_point":return t("Same mapped location","नक्शे पर एक ही स्थान");
    case "unreachable":return t("No driving route found. Call before setting out.","सड़क मार्ग नहीं मिला। निकलने से पहले फ़ोन करें।");
    default:return t("Location missing. Travel cost is unknown.","स्थान उपलब्ध नहीं है। यात्रा खर्च अज्ञात है।");
  }
}
function equation(j:Journey,rate:number|null,t:T){
  const f=travel(j,rate);
  return t("Medicines","दवाएँ")+" "+money(j.medicines)+(f===null?" · "+t("Travel cost pending","यात्रा खर्च अज्ञात"):
    " + "+t("return travel","आना-जाना")+" "+money(f)+" = "+money(j.medicines+f));
}
function Costs({route,rate,t}:{route:Journey;rate:number|null;t:T}){
  const f=travel(route,rate);
  return <dl className="pickupCosts"><div><dt>{t("Medicines","दवाएँ")}</dt><dd>{money(route.medicines)}</dd></div>
    <div><dt>{t("Return travel","आना-जाना")}</dt><dd>{f===null?"—":money(f)}</dd></div>
    <div><dt>{t("Estimated total","अनुमानित कुल")}</dt><dd>{f===null?"—":money(route.medicines+f)}</dd></div></dl>;
}
function directions(origin:Point|null,point:Point){
  return "https://www.google.com/maps/dir/?"+new URLSearchParams({api:"1",destination:point.join(","),travelmode:"driving",...(origin?{origin:origin.join(",")}:{})});
}
export function GenericPrice({line,stores,t,sample,changeUnits}:{line:Generic;stores:Shop[];t:T;sample:boolean;changeUnits:(n:number)=>void}){
  const {confirmed,catalogue,as_written,unit_option}=line;
  const alternativeUnits=unit_option&&(!catalogue||unit_option.amount<catalogue.amount);
  if(line.pharmacist_review&&line.key!==catalogue?.code)return <p className="reviewWarning">{t("A pharmacist must review this medicine before a brand change.","इस दवा का ब्रांड बदलने से पहले फार्मासिस्ट की जाँच ज़रूरी है।")}</p>;
  if(!confirmed&&!catalogue&&!alternativeUnits)return <p>{t("No fully matching Jan Aushadhi pack is priced for this quantity.","इस मात्रा के लिए पूरी तरह मिलते जन औषधि पैक की कीमत उपलब्ध नहीं है।")}</p>;
  return <div className="genericPrice">
    {confirmed&&<><strong>{sample?t("Lowest sample Jan Aushadhi price","उदाहरण में सबसे कम जन औषधि कीमत"):t("Cheapest confirmed Jan Aushadhi generic","पुष्ट स्टॉक में सबसे सस्ती जन औषधि दवा")} · {money(confirmed.amount)}</strong>
      <p>{confirmed.presentation} · {confirmed.packs} × {money(confirmed.price)} · {shopName(stores[confirmed.shop],t)}</p>
      {!sample&&<small>{t("Stock reported","स्टॉक की रिपोर्ट")} · {new Date(confirmed.observed*1000).toLocaleString(t("en-IN","hi-IN"))}</small>}
      {as_written&&as_written.key!==confirmed.key&&as_written.amount>confirmed.amount&&<p>{t("Medicine saving against the lowest reported price for the original pack","मूल दवा की सबसे कम बताई कीमत से दवा पर बचत")} · {money(as_written.amount-confirmed.amount)}</p>}</>}
    {catalogue&&<p><strong>{t("Lowest published Jan Aushadhi cost","जन औषधि की न्यूनतम प्रकाशित कीमत")} · {money(catalogue.amount)}</strong><br/>{catalogue.name} · #{catalogue.code} · {catalogue.packs} × {money(catalogue.price)} / {catalogue.pack}</p>}
    {alternativeUnits&&<><p>{t("Another pack size can cover the same unit count","दूसरे आकार का पैक इसी इकाई संख्या को पूरा कर सकता है")} · {unit_option.packs} × {money(unit_option.price)} = {money(unit_option.amount)}</p>
      <button onClick={()=>changeUnits(line.unit_count)}>{t("Compare by units","इकाई के हिसाब से तुलना करें")} ({line.unit_count})</button></>}
  </div>;
}
export function PickupOptions({result,t,sample,unresolved,substitutes,enableGenerics,compareUnits}:{result:PickupResult;t:T;sample:boolean;unresolved:string[];substitutes:boolean;enableGenerics:()=>void;compareUnits:(i:number,n:number)=>void}){
  const {trips,stores,items}=result;
  const [input,setInput]=useState(String(trips.rate/100));
  const valid=/^\d+(?:\.\d{1,2})?$/.test(input)&&Number(input)<=1000;
  const rate=valid?Math.round(Number(input)*100):null;
  const total=(r:Journey)=>{const f=travel(r,rate);return f===null?Infinity:r.medicines+f;};
  const options=[...trips.options].sort((a,b)=>total(a)-total(b)||a.stops.length-b.stops.length||a.medicines-b.medicines||(a.distance_m??Infinity)-(b.distance_m??Infinity));
  const counters=[...trips.counters].sort((a,b)=>total(a)-total(b)||(a.distance_m??Infinity)-(b.distance_m??Infinity));
  const origin=trips.origin_source==="gps"?t("your GPS location","आपका जीपीएस स्थान"):trips.origin_source==="pin"?t("PIN centre","पिन का केंद्र"):t("your starting point","आपका शुरुआती स्थान");
  const missing=(covered:number[])=>[...items.filter((_,i)=>!covered.includes(i)).map(x=>x.name),...unresolved];
  const packLines=(stop:number,r:Route)=>stores[stop].lines.flatMap((line,i)=>r.allocation[i]===stop?[line.presentation+" · "+line.packs+" × "+money(line.price!)+" = "+money(line.amount!)]:[]);
  const routeText=(r:Journey)=>[r.distance_m!==null?km(r.distance_m,t)+" "+t("round trip","आना-जाना"):"",distanceText(r,t,trips.road_factor)].filter(Boolean).join(" · ");
  const omitted=(names:string[])=>names.length?t("Outside this total","इस कुल खर्च से बाहर")+" · "+names.join(", "):"";
  function routeCard(r:Route,index:number){
    const title=r.stops.map(s=>shopName(stores[s],t)).join(" → ");
    const stops=[origin,...r.stops.map(s=>shopName(stores[s],t)),origin];
    const legs=r.legs_m.map((n,i)=>stops[i]+" → "+stops[i+1]+(n===null?"":" · "+km(n,t)));
    const save=()=>saveText("DawaGhar-trip.txt",["DawaGhar · "+t("Pharmacy trip","दवा की यात्रा"),sample?t("Fictional example","काल्पनिक उदाहरण"):t("Partner-reported stock and pack prices","दुकानों की बताई मात्रा और पैक की कीमतें"),new Date().toLocaleString(t("en-IN","hi-IN")),omitted(missing(trips.covered)),
      ...r.stops.flatMap(s=>[shopName(stores[s],t),stores[s].address,...packLines(s,r)]),...legs,routeText(r),rate!==null?money(rate)+" / km":"",equation(r,rate,t)].filter(Boolean));
    return <div className="pickupRoute" key={r.stops.join("-")}>
      <h4>{title}</h4><Costs route={r} rate={rate} t={t}/><p>{routeText(r)}</p>
      <details><summary>{t("Stops and medicines","दुकानें और दवाएँ")}</summary>{r.stops.map((s,i)=><div key={s}><strong>{legs[i]}</strong>
        {packLines(s,r).map((line,k)=><p key={k}>{line}</p>)}{!sample&&stores[s].point&&r.distance_method!=="unreachable"&&<a href={directions(i?stores[r.stops[i-1]].point:result.origin,stores[s].point)} target="_blank" rel="noreferrer">{t("Directions to this stop","इस दुकान का रास्ता")} ↗</a>}</div>)}<strong>{legs[legs.length-1]}</strong></details>
      {index===0&&<button disabled={!valid} onClick={save}>{t("Save this trip","यह यात्रा सहेजें")}</button>}</div>;
  }
  function counterCard(c:Counter){
    return <div className="pickupRoute" key={c.code}><h4>{t("Jan Aushadhi Kendra","जन औषधि केंद्र")} · {c.code}</h4><p>{c.address} · {c.pin}</p>
      <Costs route={c} rate={rate} t={t}/><p>{routeText(c)}</p><div className="buttonRow">
      {c.phone&&<a className="action" href={"tel:"+c.phone}>{t("Call to check stock","स्टॉक पूछने के लिए फ़ोन करें")}</a>}
      {c.point&&c.distance_method!=="unreachable"&&<a className="action" href={directions(result.origin,c.point)} target="_blank" rel="noreferrer">{t("Directions to centre","केंद्र का रास्ता")} ↗</a>}</div></div>;
  }
  return <section className="pickupOptions" aria-label={t("Medicine and travel comparison","दवा और आने-जाने की तुलना")}><h3>{t("Medicines and round-trip cost","दवा और आने-जाने का खर्च")}</h3>
    {(options.length>0||counters.length>0)&&<div className="pickupFare"><label>{t("Your travel cost (₹ per km)","आपका यात्रा खर्च (₹ प्रति किमी)")}<input type="number" min="0" max="1000" step="0.01" inputMode="decimal" value={input} onChange={e=>setInput(e.target.value)} aria-invalid={!valid}/></label>
      <small>{t("Round trip from","आने-जाने का शुरुआती स्थान")} {origin}. {trips.origin_source==="pin"&&t("Use GPS for your own starting point. ","अपने स्थान से दूरी के लिए जीपीएस चुनें। ")}{t("₹5/km is a planning estimate. Enter 0 for a fare-free trip.","₹5/किमी एक अनुमान है। बिना किराये की यात्रा के लिए 0 भरें।")}</small>
      {!valid&&<small role="alert">{t("Enter ₹0 to ₹1,000 per km, with up to two decimal places.","प्रति किमी ₹0 से ₹1,000 तक भरें, अधिकतम दो दशमलव अंक।")}</small>}</div>}
    {options.length>0&&<><h4>{!valid?t("Priced pharmacy trips","दुकानों के मूल्य वाले विकल्प"):options[0].distance_m===null?t("Pharmacy options with reported prices","दुकानों की बताई कीमतों के विकल्प"):trips.exhaustive?t("Lowest estimated trip cost","सबसे कम अनुमानित यात्रा खर्च"):t("Lowest estimated cost among trips compared","तुलना की गई यात्राओं में सबसे कम अनुमानित खर्च")}</h4>
      {missing(trips.covered).length>0&&<p className="sampleNote">{omitted(missing(trips.covered))}</p>}
      {!!trips.unroutable_lines?.length&&<p>{t("Stock reported, but no driving route was found for","स्टॉक की रिपोर्ट है, पर इन दवाओं के लिए सड़क मार्ग नहीं मिला")} {trips.unroutable_lines.map(i=>items[i].name).join(", ")}.</p>}
      {routeCard(options[0],0)}{options.length>1&&<details><summary>{t("Compare other pharmacy trips","अन्य दुकानों की यात्रा से तुलना करें")} ({options.length-1})</summary>{options.slice(1).map((r,i)=>routeCard(r,i+1))}</details>}</>}
    {!substitutes&&trips.generic_lines.some(g=>!g.pharmacist_review&&(g.confirmed&&g.confirmed.key!==g.key||g.catalogue&&g.catalogue.code!==g.key))&&
      <button onClick={enableGenerics}>{t("Include exact generic matches in my trip","मेरी यात्रा में सटीक जेनेरिक विकल्प जोड़ें")}</button>}
    {trips.generic_lines.map((g,i)=>!g.pharmacist_review&&g.unit_option&&(!g.catalogue||g.unit_option.amount<g.catalogue.amount)&&
      <p key={g.key}>{items[i].name} · {t("Other pack sizes can cover","दूसरे पैक आकार में मिल सकती हैं")} {g.unit_count} {t("units from","इकाइयाँ, शुरुआती कीमत")} {money(g.unit_option.amount)}.{" "}
        <button onClick={()=>compareUnits(i,g.unit_count)}>{t("Compare these pack sizes","इन पैक आकारों की तुलना करें")}</button></p>)}
    {counters.length>0&&<div className="catalogueTrips"><h4>{t("Jan Aushadhi centre estimates","जन औषधि केंद्र के अनुमानित खर्च")}</h4>
      <p>{t("Published pack prices. Call the centre to confirm stock before travelling.","पैक की प्रकाशित कीमतें हैं। जाने से पहले केंद्र को फ़ोन करके स्टॉक की पुष्टि करें।")}</p>
      {missing(trips.catalogue_lines).length>0&&<p className="sampleNote">{omitted(missing(trips.catalogue_lines))}</p>}
      <details><summary>{t("Medicines included at catalogue MRP","प्रकाशित एमआरपी में शामिल दवाएँ")} ({trips.catalogue_lines.length})</summary>
        {trips.catalogue_lines.map(i=>{const p=trips.generic_lines[i].catalogue!;return <p key={i}>{items[i].name} → {p.name} · #{p.code} · {p.packs} × {money(p.price)} = {money(p.amount)}</p>;})}</details>
      {counterCard(counters[0])}{counters.length>1&&<details><summary>{t("Compare other nearby centres","अन्य नज़दीकी केंद्रों से तुलना करें")} ({counters.length-1})</summary>{counters.slice(1).map(counterCard)}</details>}</div>}
    {!options.length&&!counters.length&&<p>{t("A trip total needs a priced pack and a nearby location. Check the individual medicine and pharmacy details below.","यात्रा खर्च के लिए कीमत वाला पैक और दुकान का स्थान चाहिए। नीचे हर दवा और दुकान की जानकारी देखें।")}</p>}
    {(options.some(r=>r.distance_method==="road"||r.distance_method==="mixed")||counters.some(r=>r.distance_method==="road"||r.distance_method==="mixed"))&&<small>{t("Driving routes","सड़क मार्ग")} · OSRM · <a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">© OpenStreetMap contributors</a></small>}
  </section>;
}
