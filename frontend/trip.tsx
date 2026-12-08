import "./counter";
import { KendraDirectory } from "./directory";
import { saveText } from "./save-text";
import { useLayoutEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

type Plan = { stops: number[]; allocation: number[]; total: number };
type Evidence = {
  presentation: string; presentation_hi: string; units: number; packs: number; pack: number;
  amount: number; age: number; status: "confirmed" | "reported" | "declined" | "stale" | "insufficient" | "unknown"; whole_packs?:boolean;
};
export type Quote = {
  source?:string;
  quoted_at: number; frontier: Plan[];
  stores: { name: string; complete: boolean; lines: Evidence[] }[];
};
type Settings = { first?: number; extra: number; budget: number | null };
type Translator = (english: string, hindi: string) => string;
const rupees = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN");

function compareTrips(quote: Quote, extraRupees: number, budgetRupees: number | null, firstRupees: number) {
  const options = quote.frontier.map(plan => {
    const travel = Math.round(firstRupees * 100) + (plan.stops.length - 1) * Math.round(extraRupees * 100);
    return { plan, travel, total: plan.total + travel };
  }).sort((a, b) => a.total - b.total || a.plan.stops.length - b.plan.stops.length);
  const best = options[0] ?? null;
  const remaining = best && budgetRupees !== null ? Math.round(budgetRupees * 100) - best.total : null;
  return { best, options, firstRupees, extraRupees, budgetRupees, remaining };
}

type Props = { quote: Quote; hi: boolean; settings: Settings; partial?: boolean; onChange?: (d: ReturnType<typeof compareTrips> | null) => void };
function PharmacyEvidence({ quote, t }: {quote: Quote; t: Translator}) {
  const labels = {
    unknown: t("No current quantity","ताज़ा मात्रा अज्ञात"),
    confirmed: t("Quantity confirmed", "मात्रा पुष्ट"),
    reported: t("Pharmacist confirmed quantity · ask for price","फार्मासिस्ट ने मात्रा की पुष्टि की · कीमत पूछें"),
    declined: t("Cannot supply the requested quantity","माँगी गई मात्रा उपलब्ध नहीं है"),
    stale: t("Expired report", "पुरानी रिपोर्ट"),
    insufficient: t("Insufficient quantity", "मात्रा कम")
  };
  return <details><summary>{t("Inspect pharmacy evidence", "दुकानों के प्रमाण देखें")} · {quote.stores.filter(s => s.complete).length}/{quote.stores.length} {t("can fill the whole basket", "दुकानों में पूरा पर्चा उपलब्ध")}</summary>
    <div className="evidence">{quote.stores.map(store => <section key={store.name}><h3>{store.name}</h3>
      {store.lines.map((line, i) => <p key={i}>{line.presentation} · {line.amount==null ? labels[line.status] : <>{line.units} {t("requested", "चाहिए")} · {line.packs} × {line.pack||"—"} {t("units/pack", "इकाई/पैक")} · {rupees(line.amount)} · {labels[line.status]} · {Math.floor(line.age / 60)} {t("min ago", "मिनट पहले")}</>}</p>)}
    </section>)}</div></details>;
}

function PickupSlip({ quote, plan, travel, remaining, t, partial }: {
  quote: Quote; plan: Plan; travel: number; remaining: number | null; t: Translator; partial?: boolean
}) {
  const stamp = new Date(quote.quoted_at * 1000).toLocaleString(t("en-IN", "hi-IN"), {timeZone: "Asia/Kolkata"});
  const title = t("Pharmacy pickup slip", "दवा लेने की पर्ची");
  const scope = partial ? t("Reviewed lines only. Ask the pharmacist about unresolved lines.", "सिर्फ़ जाँची हुई पंक्तियाँ। बाकी पंक्तियाँ फार्मासिस्ट से जाँचें।") : "";
  const groups = plan.stops.map(stop => ({
    shop: quote.stores[stop].name,
    rows: quote.stores[stop].lines.flatMap((line, index) => plan.allocation[index] === stop ? [
      t(line.presentation, line.presentation_hi) + " · " + line.units + " " + t("requested", "चाहिए") + " · " + line.packs + " × " + (line.pack||"—") + " " + t("units/pack", "इकाई/पैक") + " · " + rupees(line.amount)
    ] : [])
  }));
  const note = quote.source==="partners" ? t("Partner-reported prices. Confirm before travel.","दुकान की बताई कीमत। जाने से पहले पुष्टि करें।") : t("Fictional pharmacies, stock and prices. For demonstration only.", "काल्पनिक दुकानें, स्टॉक और कीमतें। केवल उदाहरण के लिए।");
  const total = t("Medicines + travel", "दवाएँ + किराया") + " · " + rupees(plan.total) + " + " + rupees(travel) + " = " + rupees(plan.total + travel);
  const balance = remaining === null ? "" : rupees(Math.abs(remaining)) + " " + (remaining < 0 ? t("over budget", "बजट से अधिक") : t("left in budget", "बजट में शेष"));
  const lines = ["DawaGhar · " + title, stamp + " IST", note, scope, ...groups.flatMap(group => ["", group.shop, ...group.rows]), "", total, balance];
  function save() {saveText("DawaGhar-pickup.txt", lines);}
  return <section className="pickup"><div className="between"><h3>{title}</h3><button onClick={save}>{t("Save offline copy", "ऑफ़लाइन प्रति सहेजें")}</button></div>
    {quote.source==="partners"&&<a href={"https://wa.me/?text="+encodeURIComponent(lines.filter(Boolean).join("\n"))} target="_blank" rel="noreferrer">{t("Share pickup summary via WhatsApp","WhatsApp पर खरीद सारांश साझा करें")}</a>}
    <small>{stamp} IST · {note}</small>{scope && <p>{scope}</p>}
    {groups.map(group => <div className="pickupShop" key={group.shop}><b>{group.shop}</b>{group.rows.map(row => <p key={row}>{row}</p>)}</div>)}
    <p className="pickupTotal">{total}</p>
  </section>;
}

export function TripComparison({ quote, hi, settings, partial, onChange }: Props) {
  const t: Translator = (english, hindi) => hi ? hindi : english;
  const [firstFare, setFirstFare] = useState(String(settings.first ?? 0));
  const [validFirst, setValidFirst] = useState(true);
  const [extra, setExtra] = useState(String(settings.extra));
  const [budget, setBudget] = useState(String(settings.budget ?? ""));
  const [validExtra, setValidExtra] = useState(true);
  const [validBudget, setValidBudget] = useState(true);
  const valid = validFirst && validExtra && validBudget;
  const decision = compareTrips(quote, Number(extra), budget === "" ? null : Number(budget), Number(firstFare));
  useLayoutEffect(() => {
    if (valid) Object.assign(settings, { first: decision.firstRupees, extra: decision.extraRupees, budget: decision.budgetRupees });
    onChange?.(valid ? decision : null);
  }, [quote, firstFare, extra, budget, valid, settings, onChange]);
  const { best, options, remaining } = decision;
  const ceiling = Math.max(1, ...options.map(o => o.total));
  const [first, second] = quote.frontier;
  return <>
    <h2>{t("Can I afford the whole trip?", "दवा और आने-जाने का कुल खर्च कितना है?")}</h2>
    <p className="sub">{t("Enter your own fares. Use zero if you can walk.", "अपना किराया भरें। पैदल जा सकते हैं तो शून्य भरें।")}</p>
    <div className="tripinputs">
      <label>{t("Return fare to first shop (₹)", "पहली दुकान तक आने-जाने का किराया (₹)")}<input data-first type="number" required min="0" max="100000" step=".01" value={firstFare} onChange={e => {setFirstFare(e.target.value); setValidFirst(e.target.validity.valid);}} /></label>
      <label>{t("Cost per additional stop (₹)", "हर अतिरिक्त दुकान का खर्च (₹)")}<input data-extra type="number" required min="0" max="100000" step=".01" value={extra} onChange={e => {setExtra(e.target.value); setValidExtra(e.target.validity.valid);}} /></label>
      <label>{t("Available budget (₹, optional)", "उपलब्ध बजट (₹, वैकल्पिक)")}<input data-budget type="number" min="0" max="100000" step=".01" value={budget} onChange={e => {setBudget(e.target.value); setValidBudget(e.target.validity.valid);}} /></label>
    </div>
    <div className="decision" aria-live="polite">{!valid ? t("Enter a valid nonnegative amount.", "मान्य धनराशि दर्ज करें।") : !best ? t("No complete confirmed trip for this quantity.", "इस मात्रा के लिए पूरा पर्चा पुष्ट नहीं है।") : <>
      <h3>{best.plan.stops.map(i => quote.stores[i].name).join(" + ")}</h3>
      <p>{rupees(best.plan.total)} {t("medicines", "दवाएँ")} + {rupees(best.travel)} {t("travel", "किराया")} = <b>{rupees(best.total)}</b></p>
      {options.map(o => <div className="costrow" key={o.plan.stops.join("-")}><div className="between"><span>{o.plan.stops.length} {t("stop(s)", "दुकान")} · {rupees(o.plan.total)} + {rupees(o.travel)}</span><b>{rupees(o.total)}</b></div><div className="costtrack" aria-hidden="true"><span className="medicines" style={{width: 100 * o.plan.total / ceiling + "%"}}/><span className="travel" style={{width: 100 * o.travel / ceiling + "%"}}/></div></div>)}
      {remaining !== null && <strong>{rupees(Math.abs(remaining))} {remaining < 0 ? t("over budget", "बजट से अधिक") : t("left in budget", "बजट में शेष")}</strong>}
      {options.length === 2 && <p>{t("Break-even cost per extra stop", "प्रति अतिरिक्त दुकान बराबर लागत")} · {rupees(Math.round((first.total - second.total) / (second.stops.length - first.stops.length)))}. {t("At a tie, the plan with fewer stops wins.", "समान कुल खर्च पर कम दुकानों वाला विकल्प चुना जाता है।")}</p>}
    </>}</div>
    {valid && best && <PickupSlip quote={quote} plan={best.plan} travel={best.travel} remaining={remaining} t={t} partial={partial} />}
    <PharmacyEvidence quote={quote} t={t}/>
  </>;
}

const roots = new WeakMap<HTMLElement, Root>();
function renderTrip(node: HTMLElement, quote: Quote, hi: boolean, settings: Settings, onChange?: Props["onChange"], partial = false) {
  node.className = "trip panel";
  let root = roots.get(node);
  if (!root) { root = createRoot(node); roots.set(node, root); }
  root.render(<TripComparison quote={quote} hi={hi} settings={settings} partial={partial} onChange={onChange}/>);
}
function unmountTrip(node: HTMLElement | null) {
  if (node) { roots.get(node)?.unmount(); roots.delete(node); }
}
function renderDirectory(node:HTMLElement,pin:string,hi:boolean,lines:string[]){
  let root=roots.get(node);
  if(!root){root=createRoot(node);roots.set(node,root);}
  root.render(<KendraDirectory key={pin} pin={pin} lines={lines} t={(en,hn)=>hi?hn:en}/>);
}
Object.assign(window, { renderTrip, unmountTrip, renderDirectory });
