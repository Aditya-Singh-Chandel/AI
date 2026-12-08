type TextPair = {en: string; hi: string};
export type Source = {publisher: string; title: string; url: string; jurisdiction: string};
export type Passage = {id: string; title: TextPair; text: TextPair; source_id: string;
  terms?: string; min_months?: number; max_months_exclusive?: number; source?: Source};
type Age = {id: string; label: TextPair; min_months: number | null; max_months_exclusive: number | null};
export type Medicine = {id: string; name: TextPair; category: string; aliases: string[]; catalogue_codes: string[];
  chunks: Passage[]; differences: Passage[]};
export type Guide = {age_ranges: Age[]; categories: {id: string; title: TextPair}[];
  sources: Record<string, Source>; medicines: Medicine[]};
export type Evidence = {status: "ok" | "uncovered" | "no_evidence"; chunks: Passage[]; differences: Passage[];
  medicine: {id: string; name: TextPair; category: string} | null};
export type Model = {dimensions: number; vocabulary: Record<string, number[]>};

const stop = new Set(("a an the of on about for to is are do does i my we me you what which it this that " +
  "can could how who why and or in with from some for as at be these those have has " +
  "यह ये इस उस के की का को के लिए और में से पर क्या कि है हैं हूँ मुझे मेरा मेरी मैं हम " +
  "कैसे किस कौन कौनसी बताएं बताइए दवा medicine medication drug please tell").split(/\s+/));
const generic = new Set(["use", "uses", "used", "usage", "काम", "उपयोग"]);

function tokens(value: string) {
  return (value.toLowerCase().normalize("NFKD").replace(/\u093c/g, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter(word => !stop.has(word));
}

function vector(words: string[], model: Model) {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  const dense: number[] = Array(model.dimensions).fill(0);
  const sparse = new Map<string, number>();
  let squared = 0;
  for (const [word, count] of counts) {
    const row = Object.prototype.hasOwnProperty.call(model.vocabulary, word) ? model.vocabulary[word] : undefined;
    const weight = (1 + Math.log(count)) * (row?.[0] ?? 1);
    sparse.set(word, weight);
    squared += weight * weight;
    if (row) for (let i = 0; i < dense.length; i++) dense[i] += weight * row[i + 1];
  }
  const length = Math.hypot(...dense);
  if (squared) for (const [word, weight] of sparse) sparse.set(word, weight / Math.sqrt(squared));
  return {dense: dense.map(value => length ? value / length : value), sparse, length};
}

export function findGuide(guide: Guide, key: string) {
  const name = key.trim().normalize("NFKC").toLowerCase();
  return guide.medicines.find(med => med.catalogue_codes.includes(name.replace(/^pack:/, "")) ||
    [med.id, med.name.en, med.name.hi, ...med.aliases].some(alias => alias.toLowerCase() === name));
}

export function offlineEvidence(med: Medicine, band: Age, question: string, model?: Model): Evidence {
  const names = new Set([med.id, med.name.en, med.name.hi, ...med.aliases].flatMap(tokens));
  const words = tokens(question).filter(word => !names.has(word));
  const specific = words.filter(word => !generic.has(word));
  const required = specific.length ? specific : words;
  const query = words.length && model ? vector(words, model) : null;
  function retrieve(passages: Passage[]) {
    const eligible = passages.filter(p => {
      if (p.min_months == null && p.max_months_exclusive == null) return true;
      return band.min_months != null && band.min_months >= (p.min_months ?? 0) &&
        (p.max_months_exclusive == null || (band.max_months_exclusive != null &&
          band.max_months_exclusive <= p.max_months_exclusive));
    });
    if (!required.length) return eligible;
    return eligible.map(p => {
      const terms = tokens([p.title.en, p.text.en, p.title.hi, p.text.hi, p.terms ?? ""].join(" "));
      const matches = required.filter(term => terms.includes(term)).length;
      if (!matches || !model || !query) return {p, score: matches ? matches : -1};
      const doc = vector(terms, model);
      let sparse = 0;
      for (const [word, weight] of query.sparse) sparse += weight * (doc.sparse.get(word) ?? 0);
      const dense = query.dense.reduce((sum, weight, i) => sum + weight * doc.dense[i], 0);
      return {p, score: query.length && doc.length ? Math.max(0, 0.55 * dense + 0.45 * sparse) : sparse};
    }).filter(row => row.score >= 0).sort((a, b) => b.score - a.score).map(row => row.p);
  }
  const chunks = retrieve(med.chunks), differences = retrieve(med.differences);
  return {medicine: med, status: chunks.length || differences.length ? "ok" : "no_evidence", chunks, differences};
}
