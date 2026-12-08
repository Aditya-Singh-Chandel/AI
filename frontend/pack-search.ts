import type {Product} from "./common";

const aliases: Record<string,string> = {
  "पैरासिटामोल":"paracetamol", "पैरासिटामॉल":"paracetamol", "पेरासिटामोल":"paracetamol",
  "सेटिरिज़िन":"cetirizine", "सिट्रीजीन":"cetirizine", "मेटफॉर्मिन":"metformin", "एम्लोडिपिन":"amlodipine",
  "एटोरवास्टेटिन":"atorvastatin", "आइबुप्रोफेन":"ibuprofen", "अमोक्सिसिलिन":"amoxicillin",
  "पैंटोप्राज़ोल":"pantoprazole", "टैबलेट":"tablet", "गोली":"tablet", "कैप्सूल":"capsule",
  "सिरप":"syrup", "मिलीग्राम":"mg", "एमजी":"mg", "माइक्रोग्राम":"mcg", "एमसीजी":"mcg",
  "एमएल":"ml", "एसआर":"sr", "ईआर":"er"
};

export function normalizePackText(text:string) {
  return text.normalize("NFC").toLowerCase().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966))
    .replace(/मि[.\s]*ग्रा\.?/g,"mg").replace(/[µμ]g/g,"mcg").replace(/cetrizine/g,"cetirizine")
    .replace(/(^|[^\p{L}\p{N}_.])\.(?=\d)/gu,(_,prefix)=>prefix+"0.")
    .replace(/[\p{L}\p{M}]+/gu,word=>typeof aliases[word]==="string"?aliases[word]:word)
    .replace(/(?<![\d.,])(\d+),(\d+)(?=\s*(?:mcg|mg|ml|iu|g|%)(?![a-z]))/g,
      (written,whole,fraction)=>whole==="0"||fraction.length<=2?whole+"."+fraction:written)
    .replace(/(\d\s*(?:mcg|mg|ml|iu|g))\s+per\s+(?=(?:\d+(?:\.\d+)?\s*)?(?:ml|l|g)\b)/g,"$1/");
}

export const packWords=(s:string):string[]=>s.match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu)??[];
const strengths=(s:string)=>Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*(mcg|mg|ml|iu|g|%)(?![a-z])(?:\s*(?:\/|per\s+)\s*(\d+(?:\.\d+)?)?\s*(ml|l|g)\b)?/g),
  m=>[m[1],m[2],m[4]?m[3]||"1":"",m[4]||""].join("|"));
const parts=/\s*(?:,|\+|&|\band\b)\s*/i;
const matchesWord=(field:string,term:string)=>/^\d/.test(term)?field===term:field.startsWith(term);

export function packMatcher(text:string) {
  const query=normalizePackText(text.trim());
  const terms=packWords(query);
  const requested=query.split(parts).map(part=>({
    strengths:strengths(part),
    names:packWords(part).filter(w=>/^\p{L}/u.test(w)&&!/^(mg|mcg|g|ml|l|iu|per|ip|bp|usp|tablets?|capsules?)$/.test(w))
  }));
  return (p:Product)=>{
    if(p.code===query)return true;
    if(!terms.some(w=>/\p{L}/u.test(w)))return false;
    const label=normalizePackText(p.name);
    const fields=packWords(label);
    if(!terms.every(term=>fields.some(field=>matchesWord(field,term))))return false;
    // A strength on a different named ingredient is insufficient for a pack match.
    const components=label.split(parts);
    return requested.every(q=>!q.strengths.length||components.some(part=>{
      const values=strengths(part);
      const names=packWords(part);
      return q.strengths.every(s=>values.includes(s))&&q.names.every(term=>names.some(field=>matchesWord(field,term)));
    }));
  };
}
