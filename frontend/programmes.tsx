import {useEffect,useState} from "react";
import {KendraDirectory} from "./directory";
import {json,type T} from "./common";

type Drug={row:number;name:string;form:string;strength:string};
type Guide={id:string;title:string;hi_title:string;en:string;hi:string;url:string};
function SchemeQuestion({t,care,age,cover}:{t:T;care:string;age:string;cover:string}){
  const [query,setQuery]=useState(""),[guides,setGuides]=useState<Guide[]|null>(null),[state,setState]=useState("");
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if(!version)return;
    const ctrl=new AbortController();
    setState("loading");setGuides(null);
    json<{guides:Guide[]}>("/citizen-api/scheme-question?"+new URLSearchParams({query,care,cover,age:age==="yes"?"70plus":age==="no"?"under70":"unsure"}),{signal:ctrl.signal})
      .then(data=>{if(!ctrl.signal.aborted){setGuides(data.guides);setState("");}})
      .catch(()=>{if(!ctrl.signal.aborted)setState("error");});return()=>ctrl.abort();
  },[version,care,age,cover,query]);
  return <form onSubmit={e=>{e.preventDefault();if(query.trim())setVersion(n=>n+1);}}>
    <label>{t("Ask about medicine costs, eligibility or documents","दवा खर्च, पात्रता या दस्तावेज़ों के बारे में पूछें")}<input value={query} maxLength={240} required onChange={e=>{setQuery(e.target.value);setVersion(0);setGuides(null);setState("");}}/></label>
    <button type="submit" disabled={!query.trim()||state==="loading"}>{t("Find scheme guidance","योजना की जानकारी खोजें")}</button>
    <div aria-live="polite">{state==="loading"?t("Checking scheme sources…","योजना के स्रोत देख रहे हैं…"):state==="error"?t("Could not load sources. Try again.","स्रोत नहीं खुले। फिर कोशिश करें।"):guides?.length===0?t("No matching guidance for these answers. Check the scheme contacts below.","इन उत्तरों से जानकारी नहीं मिली। नीचे योजना संपर्क देखें।"):guides?.map(g=><p key={g.id}><b>{t(g.title,g.hi_title)}</b> · {t(g.en,g.hi)} <a href={g.url} target="_blank" rel="noreferrer">{t("Official source","सरकारी स्रोत")}</a></p>)}</div>
  </form>;
}
const workbook="https://nhm.up.gov.in/NUHM/Assets/site-files/gogl/uphc-uchc/EDL%20LIST%20.xlsx";
export function Programmes({t,initial=new URLSearchParams(location.search).get("ingredient")?.slice(0,100)||""}:{t:T;initial?:string}){
  const [care,setCare]=useState("medicine"),[age,setAge]=useState("unsure"),[cover,setCover]=useState("none");
  const [query,setQuery]=useState(initial),[rows,setRows]=useState<Drug[]>([]),[error,setError]=useState(false);
  useEffect(()=>{json<Drug[]>("/up-edl.json").then(setRows).catch(()=>setError(true));},[]);
  const hits=query.trim()?rows.filter(r=>query.toLowerCase().trim().split(/\s+/).every(s=>(r.name+" "+r.form+" "+r.strength).toLowerCase().includes(s))):[];
  const member:Record<string,[string,string,string]>={CGHS:["CGHS wellness centre · take your beneficiary card.","सीजीएचएस वेलनेस सेंटर पर लाभार्थी कार्ड दिखाएँ।","https://cghs.mohfw.gov.in/"],ECHS:["ECHS polyclinic · take your ECHS card.","ईसीएचएस पॉलीक्लिनिक पर ईसीएचएस कार्ड दिखाएँ।","https://www.echs.gov.in/"],ESIC:["ESIC dispensary · take your insurance number or e-Pehchan card.","ईएसआईसी औषधालय पर बीमा नंबर या ई-पहचान कार्ड दिखाएँ।","https://www.esic.gov.in/"]};
  return <section className="finderPanel"><h2>{t("Help with medicine costs","दवा खर्च में सहायता")}</h2>
    <label>{t("What care do you need?","किस तरह की देखभाल चाहिए?")}<select value={care} onChange={e=>setCare(e.target.value)}>
      <option value="medicine">{t("Medicines for home","घर के लिए दवाएँ")}</option><option value="hospital">{t("Hospital admission","अस्पताल में भर्ती")}</option><option value="mother">{t("Maternity or sick infant care","मातृत्व या बीमार शिशु की देखभाल")}</option></select></label>
    <label>{t("Is the patient aged 70 or above?","क्या मरीज़ की उम्र 70 वर्ष या अधिक है?")}<select value={age} onChange={e=>setAge(e.target.value)}><option value="unsure">{t("Skip","छोड़ें")}</option><option value="yes">{t("Yes","हाँ")}</option><option value="no">{t("No","नहीं")}</option></select></label>
    <label>{t("Do you have a scheme card?","क्या आपके पास योजना का कार्ड है?")}<select value={cover} onChange={e=>setCover(e.target.value)}><option value="none">{t("None or unsure","नहीं या पता नहीं")}</option>{["PM-JAY","CGHS","ECHS","ESIC"].map(x=><option key={x}>{x}</option>)}</select></label>
    <p><a href="/directory">PMBJP</a> · {t("Anyone can ask a Jan Aushadhi Kendra for the published generic pack price.","कोई भी जन औषधि केंद्र पर जेनेरिक पैक का प्रकाशित मूल्य पूछ सकता है।")}</p>
    <p><a href="https://nhm.gov.in/images/pdf/NHM/NHM-Guidelines/Free_Drugs_Service_Intitiative.pdf">NHM</a> · {t("Ask the PHC, CHC or district hospital pharmacy for medicines on its free-drug list. Bring the prescription and check local stock.","पर्चा लेकर पीएचसी, सीएचसी या जिला अस्पताल के दवा काउंटर पर मुफ़्त सूची और उपलब्ध स्टॉक पूछें।")}</p>
    {(care==="hospital"||cover==="PM-JAY"||age==="yes")&&<p><a href="https://beneficiary.nha.gov.in/">PM-JAY</a> · {t("For eligible hospital packages, ask the empanelled hospital’s Ayushman desk. Bring your scheme card if issued and identity document.","सूचीबद्ध अस्पताल के आयुष्मान काउंटर से भर्ती पैकेज पूछें। पहचान पत्र और जारी आयुष्मान कार्ड साथ लें।")} {age==="yes"&&<a href="https://static.pib.gov.in/WriteReadData/specificdocs/documents/2024/nov/doc20241118436001.pdf">{t("Vaya Vandana 70+ enrolment uses Aadhaar e-KYC regardless of income. Check existing scheme choices before enrolment.","70+ वय वंदना में आय की सीमा नहीं है। आधार ई-केवाईसी और मौजूदा योजना के विकल्प जाँचें।")}</a>}</p>}
    {care==="mother"&&<p><a href="https://nhm.gov.in/index4.php?lang=1&level=0&lid=758&linkid=487">JSSK</a> · {t("Ask at a public maternity facility about free drugs for delivery, pregnancy complications or a sick infant under one.","प्रसव, गर्भावस्था की जटिलताओं या एक साल से छोटे बीमार शिशु के लिए सरकारी संस्थान पर मुफ़्त दवाएँ पूछें।")}</p>}
    {member[cover]&&<p><a href={member[cover][2]}>{t(member[cover][0],member[cover][1])}</a></p>}
    <SchemeQuestion t={t} care={care} age={age} cover={cover}/>
    <details open={initial?true:undefined}><summary>{t("Look up a medicine in the UP master list","यूपी मास्टर सूची में दवा देखें")}</summary>
      <label>{t("Ingredient or presentation (English)","घटक या रूप (अंग्रेज़ी)")}<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {error?<p>{t("Workbook unavailable.","कार्यपुस्तिका उपलब्ध नहीं है।")}</p>:<><small>{hits.length} {t("matching rows","मिलती पंक्तियाँ")}</small>{hits.slice(0,25).map(d=><p key={d.row}>{d.name} · {d.form} · {d.strength} (#{d.row})</p>)}</>}
      <a href={workbook}>{t("UP NHM source workbook","यूपी एनएचएम स्रोत कार्यपुस्तिका")}</a></details></section>;
}
export function DirectoryPage({t}:{t:T}){
  const value=new URLSearchParams(location.search).get("pin")||"",initial=/^[1-9][0-9]{5}$/.test(value)?value:"";
  const [pin,setPin]=useState(initial),[area,setArea]=useState(initial);
  return <section className="finderPanel"><h2>{t("Find a public pharmacy","सरकारी दवा केंद्र खोजें")}</h2><form onSubmit={e=>{e.preventDefault();setArea(pin);}}>
    <label>{t("UP PIN code","यूपी पिन कोड")}<input required pattern="[1-9][0-9]{5}" maxLength={6} inputMode="numeric" value={pin} onChange={e=>{setPin(e.target.value);setArea("");}}/></label><button>{t("Find centres","केंद्र खोजें")}</button>
  </form>{area&&<KendraDirectory pin={area} t={t} lines={[]}/>}</section>;
}
