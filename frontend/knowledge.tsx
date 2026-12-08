import {useEffect, useRef, useState, type FormEvent} from "react";
import {json, type T} from "./common";
import {findGuide, offlineEvidence, type Evidence, type Guide, type Model, type Passage} from "./knowledge-search";

const searchUrl = "/citizen-api/knowledge/search";
function fetchEvidence(medicine: string, ageRange: string, question: string, signal: AbortSignal) {
  return json<Evidence>(searchUrl, {method: "POST", cache: "no-store", signal,
    headers: {"Content-Type": "application/json"}, body: JSON.stringify({medicine, age_range: ageRange, question})});
}

export function Knowledge({t, initial = ""}: {t: T; initial?: string}) {
  const [guide, setGuide] = useState<Guide | null>(null);
  const [category, setCategory] = useState(""), [medicine, setMedicine] = useState("");
  const [age, setAge] = useState("unknown"), [question, setQuestion] = useState("");
  const [result, setResult] = useState<Evidence | null>(null), [busy, setBusy] = useState(false);
  const [error, setError] = useState(false), [offline, setOffline] = useState(false);
  const [retry, setRetry] = useState(0);
  const controller = useRef<AbortController | null>(null), model = useRef<Model | undefined>(undefined);

  useEffect(() => {
    const request = new AbortController();
    controller.current?.abort();
    setError(false); setGuide(null); setResult(null); setMedicine(""); setCategory("");
    setBusy(false); setAge("unknown"); setQuestion(""); setOffline(false);
    async function load() {
      const data = await json<Guide>("/medicine-knowledge.json", {signal: request.signal});
      if (request.signal.aborted) return;
      setGuide(data);
      if (!initial.trim()) return;
      let selected = findGuide(data, initial);
      if (!selected) {
        const located = await fetchEvidence(initial, "unknown", "", request.signal).catch(() => null);
        if (request.signal.aborted) return;
        selected = data.medicines.find(med => med.id === located?.medicine?.id);
      }
      if (selected) {
        setCategory(selected.category); setMedicine(selected.id);
        setResult(offlineEvidence(selected, data.age_ranges.find(item => item.id === "unknown")!, ""));
      } else {
        setResult({status: "uncovered", medicine: null, chunks: [], differences: []});
      }
    }
    load().catch(() => {if (!request.signal.aborted) setError(true);});
    return () => {request.abort(); controller.current?.abort();};
  }, [initial, retry]);

  function clear() {
    controller.current?.abort();
    setBusy(false); setResult(null); setOffline(false);
  }
  async function search(event: FormEvent) {
    event.preventDefault();
    const med = guide?.medicines.find(item => item.id === medicine);
    const band = guide?.age_ranges.find(item => item.id === age);
    if (!med || !band) return;
    clear();
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    try {
      const evidence = await fetchEvidence(medicine, age, question, request.signal);
      if (!request.signal.aborted) setResult(evidence);
    } catch {
      if (request.signal.aborted) return;
      if (question.trim() && !model.current) {
        model.current = await json<Model>("/knowledge-embeddings.json", {signal: request.signal}).catch(() => undefined);
      }
      if (request.signal.aborted) return;
      setOffline(true); setResult(offlineEvidence(med, band, question, model.current));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  function passage(p: Passage) {
    const source = p.source ?? guide?.sources[p.source_id];
    const country = source?.jurisdiction;
    const countryName = country === "India" ? t("India", "भारत") :
      country === "United Kingdom" ? t("United Kingdom", "ब्रिटेन") : t("United States", "अमेरिका");
    return <article key={p.id}>
      <h4>{t(p.title.en, p.title.hi)}</h4><p>{t(p.text.en, p.text.hi)}</p>
      {source && <small>{countryName} · {source.publisher} · <a href={source.url} target="_blank"
        rel="noopener noreferrer">{source.title}</a></small>}
    </article>;
  }
  return <section className="finderPanel">
    <h2>{t("Medicine guide", "दवा की जानकारी")}</h2>
    <p>{t("Look up a medicine on your prescription to read its uses and compare ingredients.",
      "पर्चे पर लिखी दवा के उपयोग और उसके घटकों के अंतर समझें।")}</p>
    {error ? <p role="alert">{t("The guide could not be loaded.", "दवा की जानकारी लोड नहीं हुई।")}{" "}
      <button type="button" onClick={() => setRetry(n => n + 1)}>{t("Try again", "फिर कोशिश करें")}</button></p>
      : !guide ? <p role="status">{t("Loading the medicine guide…", "दवा की जानकारी खुल रही है…")}</p>
      : <form onSubmit={search}>
        <label>{t("Medicine section", "दवा की श्रेणी")}<select value={category} onChange={event => {
          clear(); setCategory(event.target.value); setMedicine("");
        }}>
          <option value="">{t("All sections", "सभी श्रेणियाँ")}</option>
          {guide.categories.map(item => <option key={item.id} value={item.id}>{t(item.title.en, item.title.hi)}</option>)}
        </select></label>
        <label>{t("Medicine on the prescription", "पर्चे पर लिखी दवा")}<select required value={medicine}
          onChange={event => {clear(); setMedicine(event.target.value);}}>
          <option value="">{t("Choose a medicine", "दवा चुनें")}</option>
          {guide.medicines.filter(item => !category || item.category === category).map(item =>
            <option key={item.id} value={item.id}>{t(item.name.en, item.name.hi)}</option>)}
        </select></label>
        <label>{t("Patient age range (optional)", "मरीज़ की उम्र का दायरा (वैकल्पिक)")}<select value={age}
          onChange={event => {clear(); setAge(event.target.value);}}>
          {guide.age_ranges.map(item => <option key={item.id} value={item.id}>{t(item.label.en, item.label.hi)}</option>)}
        </select></label>
        <label>{t("What would you like to understand? (optional)", "क्या समझना चाहते हैं? (वैकल्पिक)")}
          <input value={question} maxLength={240} placeholder={t("For example, liquid strength", "जैसे, सिरप की क्षमता")}
            onChange={event => {clear(); setQuestion(event.target.value);}}/></label>
        <button type="submit" disabled={busy || !medicine}>{busy ? t("Looking up…", "खोज रहे हैं…") :
          t("Read medicine guide", "दवा की जानकारी पढ़ें")}</button>
      </form>}
    <div aria-live="polite" aria-busy={busy}>
      {offline && <small>{t("Showing results from the saved public guide.", "सहेजी गई सार्वजनिक जानकारी के परिणाम।")}</small>}
      {result?.status === "uncovered" && <p>{t("This medicine has no reviewed guide here yet. Choose a listed medicine.",
        "इस दवा की जाँची हुई जानकारी अभी यहाँ उपलब्ध नहीं है। सूची में से दवा चुनें।")}</p>}
      {result?.status === "no_evidence" && <p>{t("No passage covers this question for the selected age range. Clear the question to read the available information.",
        "चुनी हुई उम्र के लिए इस सवाल की जानकारी उपलब्ध नहीं है। बाकी जानकारी पढ़ने के लिए सवाल हटाएँ।")}</p>}
      {result?.status === "ok" && result.medicine && <>
        <h3>{t(result.medicine.name.en, result.medicine.name.hi)}</h3>
        {result.chunks.map(passage)}
        {!!result.differences.length && <><h3>{t("Ingredient and pack differences", "घटकों और पैक का अंतर")}</h3>
          {result.differences.map(passage)}</>}
        <small>{t("Use the prescription and the local pack leaflet for your own treatment.",
          "अपने इलाज के लिए पर्चे और अपने पैक के निर्देश पत्र का पालन करें।")}</small>
      </>}
    </div>
  </section>;
}
