import {useState} from "react";
import type {T} from "./common";

const topics = [
  ["Fever in adults","वयस्कों में बुखार","fever high temperature bukhar bukhaar बुखार तापमान वयस्क","https://www.nhs.uk/symptoms/fever-in-adults/"],
  ["Fever in children","बच्चों में बुखार","fever high temperature children child baby bukhar bachche बुखार बच्चा बच्चे शिशु","https://www.nhs.uk/symptoms/fever-in-children/"],
  ["Common cold","सर्दी-जुकाम","cold cough runny nose sardi jukam zukam सर्दी जुकाम ज़ुकाम खाँसी खांसी","https://www.nhs.uk/conditions/common-cold/"],
  ["Headaches","सिरदर्द","headache head pain sir dard sir dukhna सिरदर्द सिर दर्द","https://www.nhs.uk/symptoms/headaches/"],
  ["Allergies","एलर्जी","allergy allergies allergic sneezing elerji एलर्जी छींक","https://www.nhs.uk/conditions/allergies/"],
  ["Type 2 diabetes","टाइप 2 मधुमेह","diabetes sugar blood glucose madhumeh shugar मधुमेह शुगर चीनी","https://www.nhs.uk/conditions/type-2-diabetes/"],
  ["High blood pressure","उच्च रक्तचाप","blood pressure hypertension high bp uchch raktchap बीपी रक्तचाप ब्लड प्रेशर","https://www.nhs.uk/conditions/high-blood-pressure/"],
];
export function Illness({t}:{t:T}){
  const [query,setQuery]=useState("");
  const terms=query.normalize("NFC").toLowerCase().trim().split(/\s+/).filter(Boolean);
  const hits=topics.filter(([en,hi,words])=>terms.every(term=>(en+" "+hi+" "+words).toLowerCase().includes(term)));
  return <section className="finderPanel libraryPage"><h1>{t("Search by illness or symptom","बीमारी या लक्षण से खोजें")}</h1>
    <p>{t("Choose a topic to read patient information from the UK National Health Service. For a medicine already prescribed to you, use the medicine finder.","विषय चुनकर ब्रिटेन की राष्ट्रीय स्वास्थ्य सेवा की जानकारी पढ़ें। पर्चे पर लिखी दवा के लिए दवा खोज खोलें।")}</p>
    <label>{t("Illness or symptom","बीमारी या लक्षण")}<input type="search" maxLength={120} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("For example, fever or diabetes","जैसे, बुखार या मधुमेह")}/></label>
    <p role="status">{hits.length?hits.length+" "+t("topics","विषय"):t("No matching topic in this guide. Try another spelling or browse the full NHS directory.","यहाँ कोई विषय नहीं मिला। दूसरी वर्तनी आज़माएँ या पूरी NHS निर्देशिका देखें।")}</p>
    <div className="topicGrid">{hits.map(([en,hi,,url])=><a className="topic" key={url} href={url} target="_blank" rel="noreferrer"><strong>{t(en,hi)}</strong><small>{t("NHS guide · English","NHS मार्गदर्शिका · अंग्रेज़ी")} ↗</small></a>)}</div>
    <a className="quietLink" href="https://www.nhs.uk/conditions/" target="_blank" rel="noreferrer">{t("Browse the NHS health directory","NHS स्वास्थ्य निर्देशिका देखें")} ↗</a></section>;
}
