import {useState} from "react";
import type {T} from "./common";
import {topics,type Topic} from "./illness-topics";
import {saveText} from "./save-text";

const normalize=(s:string)=>s.normalize("NFC").toLowerCase().trim().replace(/\s+/g," ");
function VisitNote({topic,t}:{topic:Topic;t:T}){
  const [notes,setNotes]=useState("");
  return <details><summary>{t("Prepare a note for my clinic visit","क्लिनिक जाने के लिए नोट बनाएँ")}</summary>
    <label>{t("What changed and when did it start?","क्या बदला और कब शुरू हुआ?")}<textarea rows={3} maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <button type="button" onClick={()=>saveText("clinic-visit.txt",[t(topic.en,topic.hi),"",notes,"",t(...topic.question),topic.guide])}>{t("Download my visit note","मेरा नोट डाउनलोड करें")}</button>
    <small>{t("Your note stays on this device.","आपका नोट इसी डिवाइस पर रहता है।")}</small></details>;
}
export function Illness({t}:{t:T}){
  const params=new URLSearchParams(location.search), submitted=normalize((params.get("q")||"").slice(0,120));
  const [query,setQuery]=useState((params.get("q")||"").slice(0,120)),[invalid,setInvalid]=useState(false);
  const slug=params.get("topic"),topic=topics.find(x=>x.slug===slug);
  const searchUrl="/illness"+(submitted?"?"+new URLSearchParams({q:submitted}):"");
  if(topic)return <section className="finderPanel libraryPage"><a href={searchUrl}>← {t("Back to illness search","बीमारी खोज पर लौटें")}</a>
    <h1>{t(topic.en,topic.hi)}</h1><p>{t("A question for your clinic visit","क्लिनिक में पूछने के लिए सवाल")}</p><p className="visitQuestion">{t(...topic.question)}</p>
    <div className="buttonRow"><a className="action solid" href={topic.guide} target="_blank" rel="noreferrer">{t("Read the NHS patient guide","NHS की रोगी मार्गदर्शिका पढ़ें")} ↗</a></div>
    <VisitNote topic={topic} t={t}/><div className="buttonRow"><a className="action" href="/">{t("Find a medicine on my prescription","पर्चे पर लिखी दवा खोजें")}</a>
      <a className="action" href="/programmes">{t("Check government support","सरकारी सहायता देखें")}</a></div></section>;
  const show=Boolean(submitted)&&submitted===normalize(query);
  const hits=show?topics.filter(x=>submitted.split(" ").every(term=>normalize([x.en,x.hi,x.aliases].join(" ")).includes(term))):[];
  return <section className="finderPanel libraryPage"><h1>{t("Search by illness or symptom","बीमारी या लक्षण से खोजें")}</h1>
    <p>{t("Find a patient guide and prepare questions for your clinic visit.","रोगी मार्गदर्शिका खोजें और क्लिनिक में पूछने के लिए सवाल तैयार करें।")}</p>
    {slug&&<p role="status">{t("This topic link is unavailable. Search the library below.","यह विषय लिंक उपलब्ध नहीं है। नीचे खोजें।")}</p>}
    <form className="librarySearch" action="/illness" method="get" noValidate onSubmit={e=>{if(!query.trim()){e.preventDefault();setInvalid(true);}}}>
      <label>{t("Illness or symptom","बीमारी या लक्षण")}<input type="search" name="q" maxLength={120} required aria-invalid={invalid||undefined} value={query} onChange={e=>{setQuery(e.target.value);setInvalid(false);}} placeholder={t("For example, dengue or diabetes","जैसे, डेंगू या मधुमेह")}/></label>
      <button className="solid">{t("Search","खोजें")}</button></form>
    {invalid&&<p role="alert">{t("Enter an illness or symptom to search.","खोजने के लिए बीमारी या लक्षण लिखें।")}</p>}
    {show&&<><p role="status">{hits.length?hits.length+" "+t("matching topics","मिलते विषय"):t("No matching topic in this guide. Try another spelling or browse the NHS directory.","इस सूची में विषय नहीं मिला। दूसरी वर्तनी आज़माएँ या NHS निर्देशिका देखें।")}</p>
      <div className="topicGrid">{hits.map(x=><a className="topic" key={x.slug} href={"/illness?"+new URLSearchParams({q:submitted,topic:x.slug})}><strong>{t(x.en,x.hi)}</strong><small>{t("Open topic","विषय खोलें")} →</small></a>)}</div></>}
    <a className="quietLink" href="https://www.nhs.uk/conditions/" target="_blank" rel="noreferrer">{t("Browse the NHS health directory","NHS स्वास्थ्य निर्देशिका देखें")} ↗</a></section>;
}
