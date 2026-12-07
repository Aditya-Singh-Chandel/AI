import { useEffect, useState } from "react";
import { KendraDirectory } from "./directory";

type Pack={code:string;name:string;pack:string;mrp:number};
type Line={pack:Pack;needed:string;provided:string};
const money=(n:number)=>"₹"+(n/100).toLocaleString("en-IN");

export function PackBudget({t}:{t:(en:string,hi:string)=>string}){
  const [open,setOpen]=useState(location.hash==="#pack-budget"),[products,setProducts]=useState<Pack[]>([]);
  const [failed,setFailed]=useState(false),[query,setQuery]=useState(""),[lines,setLines]=useState<Line[]>([]);
  const [pin,setPin]=useState(""),[checked,setChecked]=useState("");
  useEffect(()=>{
    if(!open||products.length)return;
    let active=true;
    setFailed(false);
    fetch("/citizen-api/packs").then(r=>{if(!r.ok)throw Error();return r.json();})
      .then(data=>{if(active)setProducts(data.products);}).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[open,products.length]);
  const tokens=query.toLowerCase().match(/[a-z]+|\d+(?:\.\d+)?/g)??[];
  const choices=tokens.length?products.filter(p=>{
    const words=(p.name+" "+p.code).toLowerCase().match(/[a-z]+|\d+(?:\.\d+)?/g)??[];
    return tokens.every(term=>words.some(w=>/^\d/.test(term)?w===term:w.startsWith(term)));
  }).slice(0,8):[];
  function update(code:string,field:"needed"|"provided",value:string){
    setLines(lines.map(l=>l.pack.code===code?{...l,[field]:value}:l));
  }
  const valid=lines.length>0&&lines.every(l=>/^\d{1,3}$/.test(l.needed)&&Number(l.needed)>0&&/^\d{1,3}$/.test(l.provided)&&Number(l.provided)<=Number(l.needed));
  const total=lines.reduce((sum,l)=>sum+(Number(l.needed)-Number(l.provided))*l.pack.mrp,0);
  return <details id="pack-budget" className="panel packBudget" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{t("Estimate a prescription from the full Jan Aushadhi price list","पूरी जन औषधि मूल्य सूची से पर्चे का खर्च देखें")}</summary>
    <p>{t("Choose the exact packs. Enter how many full packs you need and how many the public counter has confirmed it can supply.","सही पैक चुनें। पूरे पैक की ज़रूरत और केंद्र से मिलने वाले पुष्ट पैक भरें।")}</p>
    <label>{t("Generic name or catalogue code","जेनेरिक नाम या सूची कोड")}<input type="search" value={query} maxLength={150} onChange={e=>setQuery(e.target.value)}/></label>
    {failed&&<p role="status">{t("Price list unavailable. Reopen to retry.","मूल्य सूची नहीं मिली। फिर खोलें।")}</p>}
    {query&&products.length>0&&!choices.length&&<p>{t("No priced pack found. Search brands in the medicine finder.","कीमत वाला पैक नहीं मिला। दवा खोज में ब्रांड खोजें।")} <a href="/">{t("Find a medicine","दवा खोजें")}</a></p>}
    {choices.map(p=><button type="button" key={p.code} disabled={lines.some(l=>l.pack.code===p.code)} onClick={()=>{setLines([...lines,{pack:p,needed:"1",provided:"0"}]);setQuery("");}}>{p.name} · {p.pack} · {money(p.mrp)}</button>)}
    {lines.map(l=><article className="store" key={l.pack.code}><strong>{l.pack.name}</strong><p>#{l.pack.code} · {l.pack.pack} · {money(l.pack.mrp)}</p>
      <div className="packCounts"><label>{t("Full packs needed","कितने पूरे पैक चाहिए")}<input type="number" min="1" max="999" value={l.needed} onChange={e=>update(l.pack.code,"needed",e.target.value)}/></label>
      <label>{t("Full packs confirmed at counter","केंद्र से मिलने वाले पुष्ट पूरे पैक")}<input type="number" min="0" max={l.needed} value={l.provided} onChange={e=>update(l.pack.code,"provided",e.target.value)}/></label>
      <button type="button" onClick={()=>setLines(lines.filter(item=>item!==l))}>{t("Remove","हटाएँ")}</button></div></article>)}
    {lines.length>0&&(valid?<><p aria-live="polite"><strong>{t("MRP of packs still needed","बाकी पैक की एमआरपी")} · {money(total)}</strong></p>
      <p>{t("Travel and counter charges are extra. Call to check stock.","किराया और केंद्र का शुल्क अलग हैं। स्टॉक की पुष्टि के लिए फ़ोन करें।")}</p>
      <form onSubmit={e=>{e.preventDefault();setChecked(pin);}}><label>{t("Area PIN code","क्षेत्र का पिन कोड")}<input required pattern="[1-9][0-9]{5}" maxLength={6} inputMode="numeric" value={pin} onChange={e=>{setPin(e.target.value);setChecked("");}}/></label>
      <button>{t("Find a centre","केंद्र खोजें")}</button></form>
      {checked&&<KendraDirectory key={checked} pin={checked} t={t} lines={lines.map(l=>l.pack.name+" · "+l.pack.pack+" × "+(Number(l.needed)-Number(l.provided))+" "+t("packs still needed","बाकी पैक"))}/>}</>:
      <p role="status">{t("Check the pack counts. The counter quantity can be zero or up to the number needed.","पैक संख्या जाँचें। केंद्र से मिलने वाले पैक शून्य से ज़रूरत की संख्या तक हो सकते हैं।")}</p>)}
    <small><a href="https://janaushadhi.gov.in/product-portfolio/product-mrp-list" target="_blank" rel="noreferrer">{t("PMBI published pack prices","पीएमबीआई प्रकाशित पैक मूल्य")}</a> · 08 Dec 2026</small>
  </details>;
}
