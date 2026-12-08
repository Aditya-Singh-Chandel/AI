import { useEffect, useState } from "react";
import { Proximity,type Point } from "./proximity";
import { saveText } from "./save-text";

type Centre = {code:string; district:string; pin:string; address:string; phone:string|null; point:[number,number]|null; km:number|null};
type Directory = {origin?:Point;same_pin:number; known:boolean; as_of:string; centres:Centre[]};
type Props = {partners?:{point:Point;label:string;status:string}[];origin?:Point|null;pin:string; t:(en:string,hi:string)=>string; lines:string[]};
const source = "https://www.pmbi.co.in/KendraDetails.aspx";

export function KendraDirectory({pin,t,lines,partners=[],origin}:Props) {
  const [data,setData]=useState<Directory|null>(null);
  const [error,setError]=useState(false), [limit,setLimit]=useState(3);
  const [district,setDistrict]=useState(""), [districts,setDistricts]=useState<string[]>([]);
  useEffect(()=>{let active=true;fetch("/citizen-api/districts").then(r=>r.ok?r.json():[]).then(rows=>{if(active)setDistricts(rows);}).catch(()=>{});return ()=>{active=false;};},[]);
  useEffect(()=>{
    const controller=new AbortController();
    setData(null);setError(false);setLimit(3);
    fetch(district?"/citizen-api/districts/"+encodeURIComponent(district):"/citizen-api/directory/"+encodeURIComponent(pin),{signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error();return r.json();})
      .then(result=>{if(!controller.signal.aborted)setData(result);})
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[pin,district]);
  function slip(c:Centre){
    saveText("DawaGhar-"+c.code+".txt",["DawaGhar · Pharmacy enquiry / दवा की पूछताछ",
      ...lines.map(line=>"• "+line),"",c.code+" · "+c.address+" · "+c.district+" "+c.pin,c.phone??"",
      "Please check the exact name, strength, form, pack, available quantity and total price before I travel.",
      "कृपया जाने से पहले सही नाम, शक्ति, रूप, पैक, उपलब्ध मात्रा और कुल कीमत की पुष्टि करें।",
      "PMBI directory / केंद्र सूची · "+data?.as_of,source]);
  }
  return <section className="kendraList" aria-label={t("Public pharmacies","जन औषधि केंद्र")}>
    <h3>{t("Jan Aushadhi centres","जन औषधि केंद्र")}</h3>
    {districts.length>0&&<details><summary>{t("Browse by UP district","उत्तर प्रदेश का ज़िला चुनें")}</summary><label>{t("District","ज़िला")}<select value={district} onChange={e=>setDistrict(e.target.value)}><option value="">{t("Use PIN","पिन इस्तेमाल करें")} · {pin}</option>{districts.map(d=><option key={d}>{d}</option>)}</select></label></details>}
    {!data?<p role="status">{error?t("Directory unavailable. Open the PMBI locator below.","सूची उपलब्ध नहीं है। नीचे पीएमबीआई की निर्देशिका खोलें।"):t("Looking up this PIN…","इस पिन की सूची खोज रहे हैं…")}</p>:<>
      <p>{district?district+" · "+data.centres.length+" "+t("listed centres","सूचीबद्ध केंद्र"):data.same_pin?data.same_pin+" "+t("listed in PIN ","केंद्र इस पिन में ")+pin:data.known?t("No centre listed in this PIN.","इस पिन में केंद्र सूचीबद्ध नहीं है।"):t("PIN not found in our UP postal records. Choose your district above.","हमारी उत्तर प्रदेश की डाक सूची में यह पिन नहीं मिला। ऊपर अपना ज़िला चुनें।")}</p>
      {data.centres.length>0&&<p>{t("These are listed counters. Call before travelling to confirm your exact pack and price.","ये सूचीबद्ध केंद्र हैं। जाने से पहले फ़ोन पर अपने पैक और कीमत की पुष्टि करें।")}</p>}
      <Proximity t={t} origin={origin||data.origin||null} places={[...partners,...data.centres.slice(0,80).map(c=>({point:c.point,label:c.code+" · "+c.address}))]}/>
      {data.centres.slice(0,limit).map(c=><article key={c.code}><strong>{c.district} · {c.code}</strong>
        <p>{c.address} · {c.pin}</p>
        {!district&&c.pin!==pin&&<small>{t("Outside your PIN","आपके पिन से बाहर")}{c.km!==null&&" · "+c.km+" "+t("km from the PIN centre (approx.)","किमी, पिन के केंद्र से अनुमानित दूरी")}</small>}
        <div className="kendraActions">{c.phone&&<a href={"tel:"+c.phone}>{t("Call","फ़ोन")} · {c.phone}</a>}
        <a href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(c.point?.join(",")??[c.address,c.district,c.pin].join(" "))} target="_blank" rel="noreferrer">{t("Map ↗","नक्शा ↗")}</a>
        {lines.length>0&&<a target="_blank" rel="noreferrer" href={"https://wa.me/?text="+encodeURIComponent([...lines,c.code,c.address,c.phone||"",t("Please confirm stock and price.","कृपया स्टॉक और कीमत की पुष्टि करें।")].join("\n"))}>{t("Share enquiry","पूछताछ साझा करें")}</a>}
        {lines.length>0&&<button type="button" onClick={()=>slip(c)}>{t("Save enquiry slip","पूछताछ पर्ची सहेजें")}</button>}</div>
      </article>)}
      {data.centres.length>limit&&<button type="button" onClick={()=>setLimit(limit+10)}>{t("Show more centres","और केंद्र देखें")}</button>}</>}
    <small className="directorySources"><a href={source} target="_blank" rel="noreferrer">{t("PMBI outlet directory","पीएमबीआई केंद्र निर्देशिका")} ↗</a>{data&&<span>{data.as_of}</span>}
      <a href="https://play.google.com/store/apps/details?id=in.gov.pmbjp" target="_blank" rel="noreferrer">{t("Official Jan Aushadhi Sugam app","आधिकारिक जन औषधि सुगम ऐप")} ↗</a></small>
  </section>;
}
