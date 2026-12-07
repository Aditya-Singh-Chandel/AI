import { saveText } from "./save-text";
import { KendraDirectory } from "./directory";
import { PackBudget } from "./pack-budget";
import { useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";

type Medicine = { id: number; name: string; hi: string; strength: string };
type Line = { product: number; units: string; supplied: string };
type Handoff = { travelSettings?: {first?: number; extra: number; budget: number | null}; room?: string; pin?: string; lines?: {product: number; units: number}[]; partial?: boolean };
type Stop = { name: string; phone: string | null; address: string | null; lines: {product: number; packs: number; pack: number; amount: number}[] };
type Plan = { stops: Stop[]; amount: number; travel: number; counter_charge: number; total: number };
type ReferenceCost = {amount:number; lines:{code:string;name:string;packs:number;size:number;mrp:number;cost:number}[]};
type Comparison = { as_of: number; pharmacy: Plan | null; combined: Plan | null; reference?:{date:string;all:ReferenceCost|null;remaining:ReferenceCost|null} };
const money = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN");
const paise = (rupees: string) => Math.round(Number(rupees) * 100);

function CounterPlanner({ catalog, initial }: {catalog: Medicine[]; initial: Handoff}) {
  const [hi, setHi] = useState(localStorage.lang === "hi");
  const t = (en: string, hindi: string) => hi ? hindi : en;
  const [pin, setPin] = useState(initial.pin ?? "");
  const [lines, setLines] = useState<Line[]>((initial.lines?.length ? initial.lines : [{product: 0, units: 1}])
    .map(line => ({product: line.product, units: String(line.units), supplied: "0"})));
  const [result, setResult] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"units" | "network" | null>(null);
  const [budget, setBudget] = useState(String(initial.travelSettings?.budget ?? ""));
  const version = useRef(0);
  const resultBox = useRef<HTMLElement>(null);
  const name = (id: number) => {
    const m = catalog.find(m => m.id === id)!;
    return (hi ? m.hi : m.name) + " " + m.strength;
  };
  const invalidate = () => { version.current++; setBusy(false); setResult(null); setError(null); };
  const change = (i: number, fields: Partial<Line>) => setLines(lines.map((line, n) => n === i ? {...line, ...fields} : line));
  async function calculate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    invalidate();
    const seq = version.current;
    if (!lines.some(l => Number(l.supplied) > 0)) { setError("units"); return; }
    const form = new FormData(e.currentTarget);
    const charge = (field: string) => paise(String(form.get(field)));
    setBusy(true);
    try {
      const response = await fetch("/api/counter-plan", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
        ...(initial.room ? {room: initial.room} : {pin}), lines: lines.map(l => ({product:l.product, units:Number(l.units), supplied:Number(l.supplied)})),
        first_fare:charge("first"), extra_fare:charge("extra"), counter_charge:charge("charge"), counter_fare:charge("counterFare")
      })});
      if (!response.ok) throw Error();
      const data: Comparison = await response.json();
      if (seq === version.current) {
        setResult(data);
        requestAnimationFrame(() => resultBox.current?.scrollIntoView({block:"start", behavior:"smooth"}));
      }
    } catch { if (seq === version.current) setError("network"); }
    finally { if (seq === version.current) setBusy(false); }
  }
  function priceField(key: string, label: string, initialValue: number | string = "") {
    return <label>{label}<input name={key} type="number" min="0" max="100000" step=".01" required defaultValue={initialValue} /></label>;
  }
  function saveRoute(title: string, plan: Plan, counter: boolean) {
    if (!result) return;
    const date = new Date(result.as_of * 1000).toLocaleString(hi ? "hi-IN" : "en-IN", {timeZone:"Asia/Kolkata"});
    const list = ["DawaGhar · " + title, date + " IST",
      initial.room ? t("Demo stock and prices", "डेमो स्टॉक और कीमतें") : t("Participating pharmacies", "सहभागी दुकानें") + " · " + pin,
      t("Confirm before leaving.", "निकलने से पहले पुष्टि करें।")];
    if (initial.partial) list.push(t("Reviewed lines only.", "केवल जाँची हुई पंक्तियाँ।"));
    if (counter) {
      list.push("", t("Public counter · quantities you confirmed", "सरकारी केंद्र · आपके द्वारा पुष्ट मात्रा"));
      for (const line of lines.filter(l => Number(l.supplied) > 0)) list.push(name(line.product) + " × " + line.supplied);
      list.push(t("Counter bill", "केंद्र का बिल") + " · " + money(plan.counter_charge));
    }
    for (const shop of plan.stops) {
      list.push("", shop.name);
      if (shop.address) list.push(shop.address);
      if (shop.phone) list.push(shop.phone);
      for (const line of shop.lines) list.push(name(line.product) + " · " + line.packs + " × " + line.pack + " · " + money(line.amount));
    }
    list.push("", t("Pharmacy packs", "दुकान के पैक") + " · " + money(plan.amount),
      t("Travel", "किराया") + " · " + money(plan.travel), t("Total", "कुल") + " · " + money(plan.total));
    if (budget !== "") list.push(t("Cash available", "उपलब्ध नकद") + " · " + money(paise(budget)));
    saveText("DawaGhar-pickup.txt", list);
  }
  function route(title: string, plan: Plan | null, counter: boolean) {
    return <article className="routeCard"><h3>{title}</h3>{plan ? <>
      <p className="routeAmount">{money(plan.total)}</p>
      <p>{t("Pharmacy packs", "दुकान के पैक")} {money(plan.amount)} · {t("Fare", "किराया")} {money(plan.travel)}{counter && <> · {t("Counter bill", "केंद्र का बिल")} {money(plan.counter_charge)}</>}</p>
      {budget !== "" && <p><b>{money(Math.abs(paise(budget) - plan.total))} {paise(budget) < plan.total ? t("over budget", "बजट से अधिक") : t("left in budget", "बजट में शेष")}</b></p>}
      {counter && <section><b>{t("Collect at the public counter", "सरकारी केंद्र से लें")}</b>{lines.filter(l => Number(l.supplied)>0).map(l => <p key={l.product}>{name(l.product)} · {l.supplied} {t("tablets", "गोलियाँ")}</p>)}</section>}
      {plan.stops.map((s, i) => <section key={i}><b>{s.name}</b>{s.address && <p>{s.address}</p>}
        {s.lines.map(l => <p key={l.product}>{name(l.product)} · {l.packs} × {l.pack} {t("tablets", "गोलियाँ")} · {money(l.amount)}</p>)}
        {s.phone && <a href={"tel:"+s.phone}>{t("Call pharmacy", "दुकान को फ़ोन करें")}</a>}</section>)}
      <button type="button" onClick={()=>saveRoute(title,plan,counter)}>{t("Save pickup slip", "खरीद पर्ची सहेजें")}</button>
    </> : <p>{t("No complete pharmacy pickup is confirmed for these quantities.", "इन मात्राओं के लिए दुकान से पूरी खरीद की पुष्टि नहीं है।")}</p>}</article>;
  }
  return <><header><a className="brand" href="/"><span className="cross">✚</span>DawaGhar</a><button onClick={() => {
    localStorage.lang=hi?"en":"hi"; document.documentElement.lang=localStorage.lang; setHi(!hi);
  }}>{hi?"English":"हिन्दी"}</button></header>
  <main className="stack counterMain"><section className="counterIntro"><div className="eyebrow">{initial.room ? t("Lucknow · Demo inventory", "लखनऊ · डेमो स्टॉक") : t("Participating pharmacies · PIN search", "सहभागी दवा दुकानें · पिन कोड से खोज")}</div>
    <h1>{t("Public counter or pharmacy?", "सरकारी केंद्र या दवा की दुकान?")}</h1>
    <p>{t("If a public facility can supply part of your prescription, find out whether the extra visit pays for itself.", "अगर सरकारी केंद्र से पर्चे की कुछ दवाएँ मिलें, तो जानें कि वहाँ जाने से कुल खर्च घटेगा या नहीं।")}</p></section>
    {!initial.room&&<PackBudget t={t}/>}
    {initial.partial && <p className="summary">{t("Reviewed lines only. Some prescription text remains unresolved.", "केवल जाँची पंक्तियाँ। पर्चे का कुछ पाठ अभी अनसुलझा है।")}</p>}
    <form className="panel stack counterForm" onSubmit={calculate} onChange={invalidate}>
    <h2>{t("What can the counter supply today?", "आज केंद्र से कितनी दवा मिल सकती है?")}</h2>
    <p>{t("Ask about the exact tablet, strength, available quantity and total charge. Enter only what staff confirmed for this visit.", "कर्मचारी से गोली का पूरा नाम, शक्ति, उपलब्ध संख्या और कुल शुल्क पूछें। आज के लिए मिली पुष्टि ही भरें।")}</p>
    {!initial.room && <label>{t("Pharmacy PIN code", "दुकान का पिन कोड")}<input required inputMode="numeric" pattern="[1-9][0-9]{5}" value={pin} onChange={e=>setPin(e.target.value)} /></label>}
    {lines.map((line,i) => <div className="counterRow" key={i}><label>{t("Tablet", "गोली")}<select value={line.product} onChange={e=>change(i,{product:Number(e.target.value),supplied:"0"})}>
      {catalog.map(m=><option key={m.id} value={m.id} disabled={lines.some((l,n)=>n!==i && l.product===m.id)}>{name(m.id)}</option>)}</select></label>
      <label>{t("Prescribed count", "पर्चे पर संख्या")}<input type="number" min="1" max="999" required value={line.units} onChange={e=>change(i,{units:e.target.value})}/></label>
      <label>{t("Confirmed at counter", "केंद्र से पुष्ट संख्या")}<input type="number" min="0" max={Number(line.units)} required value={line.supplied} onChange={e=>change(i,{supplied:e.target.value})}/></label>
      {lines.length>1 && <button type="button" aria-label={t("Remove ", "हटाएँ ")+name(line.product)} onClick={()=>{invalidate();setLines(lines.filter((_,n)=>n!==i));}}>×</button>}</div>)}
    {lines.length<catalog.length && <button type="button" onClick={()=>{invalidate();setLines([...lines,{product:catalog.find(m=>!lines.some(l=>l.product===m.id))!.id,units:"1",supplied:"0"}]);}}>{t("Add a medicine", "एक दवा जोड़ें")}</button>}
    <details><summary>{t("Questions to ask at the counter", "केंद्र पर पूछने के सवाल")}</summary>{lines.map(l=><p key={l.product}>{t("Of the ", "मुझे ")}{l.units} {name(l.product)} {t("tablets on my prescription, how many can I collect today?", "की गोलियाँ चाहिए। आज इनमें से कितनी मिल सकती हैं?")}</p>)}<p>{t("What will I pay, and what should I bring for collection?", "कुल कितना देना होगा और दवा लेने के लिए क्या लाना होगा?")}</p><a href="https://lucknow.nic.in/state-government-department/" target="_blank" rel="noreferrer">{t("Lucknow district directory", "लखनऊ ज़िला निर्देशिका")} ↗</a></details>
    <h2>{t("Price both journeys", "दोनों यात्राओं का खर्च देखें")}</h2>
    <div className="tripinputs">{priceField("charge",t("Confirmed counter bill (₹)", "केंद्र का पुष्ट कुल बिल (₹)"))}
    {priceField("first",t("Return fare to one pharmacy (₹)", "एक दुकान तक आने-जाने का किराया (₹)"), initial.travelSettings?.first ?? 0)}
    {priceField("extra",t("Fare per additional pharmacy (₹)", "हर अतिरिक्त दुकान का किराया (₹)"), initial.travelSettings?.extra ?? 0)}
    {priceField("counterFare",t("Fare for counter visit (₹)", "केंद्र जाने का किराया (₹)"))}
    <label>{t("Cash available (₹, optional)", "उपलब्ध नकद (₹, वैकल्पिक)")}<input type="number" min="0" max="100000" step=".01" value={budget} onChange={e=>setBudget(e.target.value)}/></label></div>
    <p className="sub">{t("Enter the extra fare to include the counter in your trip. If it supplies everything, enter the return fare to the counter alone. Enter 0 for a confirmed free supply or a walking trip.", "केंद्र को यात्रा में जोड़ने का अतिरिक्त किराया भरें। सारी दवा वहीं मिले तो सिर्फ़ केंद्र तक आने-जाने का किराया भरें। मुफ़्त दवा की पुष्टि हो या पैदल जाना हो तो संबंधित खर्च में 0 भरें।")}</p>
    <button className="primary" disabled={busy}>{busy ? t("Checking…","जाँच जारी…") : t("Compare pickup plans","दोनों विकल्प देखें")}</button>
    {error && <p role="alert">{error==="units" ? t("Enter at least one tablet confirmed by the counter.", "केंद्र से पुष्ट कम से कम एक गोली भरें।") : t("Could not refresh the quote. Check the connection and retry.", "कीमत अपडेट नहीं हुई। कनेक्शन जाँचें और फिर प्रयास करें।")}</p>}</form>
    {result && <section className="panel stack" ref={resultBox} aria-live="polite"><h2>{t("Your pickup comparison", "आपकी खरीद की तुलना")}</h2>
      {result.pharmacy && result.combined && <p className="comparisonDelta">{result.combined.total===result.pharmacy.total ? t("Both routes cost the same.", "दोनों विकल्पों का कुल खर्च समान है।") :
        (result.combined.total<result.pharmacy.total ? t("Visiting the counter saves ", "केंद्र जाने से बचत ") : t("The counter visit costs an extra ", "केंद्र जाने का अतिरिक्त खर्च ")) + money(Math.abs(result.pharmacy.total-result.combined.total))}</p>}
      <div className="routeGrid">{route(t("Pharmacies only", "केवल दवा दुकानें"),result.pharmacy,false)}{route(t("With a counter pickup", "केंद्र से भी दवा लेने पर"),result.combined,true)}</div>
      {!initial.room && (!result.pharmacy||!result.combined) && <>
        {result.reference?.all&&<article className="store"><h3>{t("Budget using Jan Aushadhi pack prices","जन औषधि पैक की कीमत से बजट")}</h3>
          <p>{t("All prescribed tablets","पर्चे की सभी गोलियाँ")} · <b>{money(result.reference.all.amount)}</b></p>
          {result.reference.remaining&&<><p>{t("Packs still needed after the counter visit","केंद्र से लेने के बाद बाकी पैक")} · <b>{money(result.reference.remaining.amount)}</b></p>
          {result.reference.remaining.lines.map(l=><p key={l.code}>{l.name} · {l.packs} × {money(l.mrp)} ({l.size} {t("per pack","प्रति पैक")})</p>)}</>}
          <small>{t("Pack MRP only. Add fare and the counter bill. Confirm availability before travelling.","केवल पैक की एमआरपी। किराया और केंद्र का बिल अलग जोड़ें। जाने से पहले उपलब्धता पूछें।")} · {result.reference.date}</small></article>}
        <KendraDirectory pin={pin} t={t} lines={lines.map(l=>name(l.product)+" × "+l.units+" · "+t("still needed","बाकी")+" "+(Number(l.units)-Number(l.supplied)))}/></>}
      <p className="sub">{t("Estimate as of ", "अनुमान का समय ")}{new Date(result.as_of*1000).toLocaleString(hi?"hi-IN":"en-IN")} · {t("Confirm before leaving. Counter quantities are your own report.", "निकलने से पहले पुष्टि करें। केंद्र की मात्राएँ आपके द्वारा भरी गई हैं।")}</p></section>}
    <a href={initial.room?"/":"/partners.html"} onClick={e=>{
      if ((initial.room || initial.pin) && history.length > 1) {e.preventDefault();history.back();}
    }}>{t("Back to medicine finder", "दवा खोज पर वापस जाएँ")}</a></main></>;
}

const mount = document.getElementById("counterApp");
if (mount) {
  const handoff = sessionStorage.getItem("counterHandoff");
  sessionStorage.removeItem("counterHandoff");
  const initial: Handoff = handoff ? JSON.parse(handoff) : history.state?.counterInitial ?? {};
  if (handoff) history.replaceState({counterInitial:initial}, "");
  document.documentElement.lang = localStorage.lang === "hi" ? "hi" : "en";
  fetch("/api/catalog").then(r=>{if(!r.ok) throw Error();return r.json();}).then(catalog=>{
    createRoot(mount).render(<CounterPlanner catalog={catalog} initial={initial}/>);
  }).catch(()=>{mount.textContent="Could not load medicines. Reload to retry. दवाएँ लोड नहीं हुईं। फिर प्रयास करें।";});
}
