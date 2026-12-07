import { useLayoutEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

type Plan = { stops: number[]; total: number };
type Evidence = {
  presentation: string; units: number; packs: number; pack: number;
  amount: number; age: number; status: "confirmed" | "stale" | "insufficient";
};
type Quote = {
  frontier: Plan[];
  stores: { name: string; complete: boolean; lines: Evidence[] }[];
};
type Settings = { extra: number; budget: number | null };
type Translator = (english: string, hindi: string) => string;
const rupees = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN");

function compareTrips(quote: Quote, extraRupees: number, budgetRupees: number | null) {
  const options = quote.frontier.map(plan => {
    const travel = (plan.stops.length - 1) * Math.round(extraRupees * 100);
    return { plan, travel, total: plan.total + travel };
  }).sort((a, b) => a.total - b.total || a.plan.stops.length - b.plan.stops.length);
  const best = options[0] ?? null;
  const remaining = best && budgetRupees !== null ? Math.round(budgetRupees * 100) - best.total : null;
  return { best, options, extraRupees, budgetRupees, remaining };
}

type Props = { quote: Quote; hi: boolean; settings: Settings; onChange?: (d: ReturnType<typeof compareTrips> | null) => void };
function PharmacyEvidence({ quote, t }: {quote: Quote; t: Translator}) {
  const labels = {
    confirmed: t("Quantity confirmed", "मात्रा पुष्ट"),
    stale: t("Expired report", "पुरानी रिपोर्ट"),
    insufficient: t("Insufficient quantity", "मात्रा कम")
  };
  return <details><summary>{t("Inspect pharmacy evidence", "दुकानों के प्रमाण देखें")} · {quote.stores.filter(s => s.complete).length}/{quote.stores.length} {t("can fill the whole basket", "दुकानों में पूरा पर्चा उपलब्ध")}</summary>
    <div className="evidence">{quote.stores.map(store => <section key={store.name}><h3>{store.name}</h3>
      {store.lines.map((line, i) => <p key={i}>{line.presentation} · {line.units} {t("requested", "चाहिए")} · {line.packs} × {line.pack} {t("tablets", "गोलियाँ")} · {rupees(line.amount)} · {labels[line.status]} · {Math.floor(line.age / 60)} {t("min ago", "मिनट पहले")}</p>)}
    </section>)}</div></details>;
}

function TripComparison({ quote, hi, settings, onChange }: Props) {
  const t: Translator = (english, hindi) => hi ? hindi : english;
  const [extra, setExtra] = useState(String(settings.extra));
  const [budget, setBudget] = useState(String(settings.budget ?? ""));
  const [validExtra, setValidExtra] = useState(true);
  const [validBudget, setValidBudget] = useState(true);
  const valid = validExtra && validBudget;
  const decision = compareTrips(quote, Number(extra), budget === "" ? null : Number(budget));
  useLayoutEffect(() => {
    if (valid) Object.assign(settings, { extra: decision.extraRupees, budget: decision.budgetRupees });
    onChange?.(valid ? decision : null);
  }, [quote, extra, budget, valid, settings, onChange]);
  const { best, options, remaining } = decision;
  const ceiling = Math.max(1, ...options.map(o => o.total));
  const [first, second] = quote.frontier;
  return <>
    <h2>{t("Is a second stop worth it?", "क्या दूसरी दुकान जाना फ़ायदेमंद है?")}</h2>
    <p className="sub">{t("Compare the cost of the packs and each extra stop. The first trip costs the same for both options and is excluded.", "पैक और हर अतिरिक्त दुकान का खर्च देखें। पहली यात्रा का समान खर्च गणना से बाहर है।")}</p>
    <div className="tripinputs">
      <label>{t("Cost per additional stop (₹)", "हर अतिरिक्त दुकान का खर्च (₹)")}<input data-extra type="number" required min="0" max="100000" step=".01" value={extra} onChange={e => {setExtra(e.target.value); setValidExtra(e.target.validity.valid);}} /></label>
      <label>{t("Available budget (₹, optional)", "उपलब्ध बजट (₹, वैकल्पिक)")}<input data-budget type="number" min="0" max="100000" step=".01" value={budget} onChange={e => {setBudget(e.target.value); setValidBudget(e.target.validity.valid);}} /></label>
    </div>
    <div className="decision" aria-live="polite">{!valid ? t("Enter a valid nonnegative amount.", "मान्य धनराशि दर्ज करें।") : !best ? t("No complete confirmed trip for this quantity.", "इस मात्रा के लिए पूरा पर्चा पुष्ट नहीं है।") : <>
      <h3>{best.plan.stops.map(i => quote.stores[i].name).join(" + ")}</h3>
      <p>{rupees(best.plan.total)} {t("medicines", "दवाएँ")} + {rupees(best.travel)} {t("extra travel", "अतिरिक्त यात्रा")} = <b>{rupees(best.total)}</b></p>
      {options.map(o => <div className="costrow" key={o.plan.stops.join("-")}><div className="between"><span>{o.plan.stops.length} {t("stop(s)", "दुकान")} · {rupees(o.plan.total)} + {rupees(o.travel)}</span><b>{rupees(o.total)}</b></div><div className="costtrack" aria-hidden="true"><span className="medicines" style={{width: 100 * o.plan.total / ceiling + "%"}}/><span className="travel" style={{width: 100 * o.travel / ceiling + "%"}}/></div></div>)}
      {remaining !== null && <strong>{rupees(Math.abs(remaining))} {remaining < 0 ? t("over budget", "बजट से अधिक") : t("left in budget", "बजट में शेष")}</strong>}
      {options.length === 2 && <p>{t("Break-even cost per extra stop", "प्रति अतिरिक्त दुकान बराबर लागत")} · {rupees(Math.round((first.total - second.total) / (second.stops.length - first.stops.length)))}. {t("At a tie, the plan with fewer stops wins.", "समान कुल खर्च पर कम दुकानों वाला विकल्प चुना जाता है।")}</p>}
    </>}</div>
    <PharmacyEvidence quote={quote} t={t}/>
  </>;
}

const roots = new WeakMap<HTMLElement, Root>();
function renderTrip(node: HTMLElement, quote: Quote, hi: boolean, settings: Settings, onChange?: Props["onChange"]) {
  node.className = "trip panel";
  let root = roots.get(node);
  if (!root) { root = createRoot(node); roots.set(node, root); }
  root.render(<TripComparison quote={quote} hi={hi} settings={settings} onChange={onChange}/>);
}
function unmountTrip(node: HTMLElement | null) {
  if (node) { roots.get(node)?.unmount(); roots.delete(node); }
}
Object.assign(window, { renderTrip, unmountTrip });
