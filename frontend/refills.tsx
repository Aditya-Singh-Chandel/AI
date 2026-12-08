import {useEffect, useState, type FormEvent} from "react";
import {SignIn, type Profile} from "./account";
import type {Product, T} from "./common";

type Row = {id:string;position:number;revision:number;prescribed_on:string|null;name:string;code?:string|null;reference?:string;
  stock_units:number|null;daily_use:number|null;unit:string|null;counted_on:string|null;
  estimate:{remaining_units:number;days_left:number;refill_by:string|null}|null};
const units=[["tablet","Tablets","गोलियाँ"],["capsule","Capsules","कैप्सूल"],["ml","mL","मि.ली."],["unit","Units","इकाइयाँ"],["pack","Packs","पैक"]];
const base="/citizen-api/records";
export function Refills({t,profile,change,find}:{t:T;profile:Profile;change:(p:Profile)=>void;find:(p:Product)=>void}){
  const [rows,setRows]=useState<Row[]|null>(null),[notice,setNotice]=useState(""),[retry,setRetry]=useState(0);
  const [editing,setEditing]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const ctrl=new AbortController();setRows(null);setNotice("");setEditing("");
    if(profile.username&&!profile.demo)fetch(base+"/refills",{headers:{"X-Record-Account":profile.username},signal:ctrl.signal,cache:"no-store"})
      .then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{if(!ctrl.signal.aborted)setRows(data);})
      .catch(()=>{if(!ctrl.signal.aborted)setNotice(t("Could not load refill counts. Try again.","रीफ़िल की गिनती नहीं खुली। फिर प्रयास करें।"));});
    return ()=>ctrl.abort();
  },[profile.username,profile.demo,retry]);
  async function update(e:FormEvent<HTMLFormElement>,row:Row){
    e.preventDefault();if(busy||!profile.username)return;
    const data=new FormData(e.currentTarget);setBusy(true);setNotice("");
    try{
      const resp=await fetch(base+"/"+row.id+"/refills/"+row.position,{method:"PATCH",headers:{"Content-Type":"application/json","X-Record-Account":profile.username},
        body:JSON.stringify({revision:row.revision,stock_units:data.get("count"),unit:data.get("unit"),daily_use:data.get("daily")||null})});
      if(resp.status===409){setNotice(t("This prescription changed. Reload the latest count before updating.","पर्चा बदल गया है। अपडेट से पहले ताज़ा गिनती खोलें।"));return;}
      if(!resp.ok)throw Error();
      const updated=await resp.json();
      setRows(prev=>prev?.map(r=>r.id!==row.id?r:r.position===row.position?{...r,...updated}:{...r,revision:updated.revision})??null);
      setEditing("");setNotice(t("Stock count saved.","स्टॉक की गिनती सहेजी गई।"));
    }catch{setNotice(t("Count could not be saved. Check your connection and entries.","गिनती सहेजी नहीं गई। कनेक्शन और प्रविष्टियाँ जाँचें।"));}
    finally{setBusy(false);}
  }
  const labels=(unit:string|null)=>{const u=units.find(x=>x[0]===unit);return u?t(u[1],u[2]):"";};
  return <section className="finderPanel"><h1>{t("Refill tracker","रीफ़िल का हिसाब")}</h1>
    <p>{t("Count what you have at home. Enter your existing daily use to estimate when your supply will run out.","घर पर बची दवा गिनें। दवा कब तक चलेगी इसका अनुमान पाने के लिए अपनी मौजूदा दैनिक खपत भरें।")}</p>
    {!profile.username||profile.demo?<><p>{t("Use a personal account to keep refill counts.","रीफ़िल की गिनती रखने के लिए निजी खाते से साइन इन करें।")}</p><SignIn t={t} success={change}/></>:
      <>{!rows&&!notice&&<p role="status">{t("Loading counts…","गिनती खुल रही है…")}</p>}
      {rows?.length===0&&<div className="emptyState"><p>{t("Add a prescription first. Its medicines will appear here for counting.","पहले पर्चा जोड़ें। फिर उसकी दवाओं की गिनती यहाँ कर पाएँगे।")}</p><a className="action solid" href="/records">{t("Open prescriptions","पर्चे खोलें")}</a></div>}
      {rows&&[...rows].sort((a,b)=>(a.estimate?.days_left??Infinity)-(b.estimate?.days_left??Infinity)).map(r=>{
        const key=r.id+"-"+r.position;
        return <article key={key}><h3>{r.name}</h3>{r.prescribed_on&&<small>{t("Prescription","पर्चा")} · {r.prescribed_on}</small>}
          <p>{r.estimate?<><strong>{r.estimate.days_left} {t("full days left","पूरे दिन शेष")}</strong> · {r.estimate.remaining_units} {labels(r.unit)}{r.estimate.refill_by&&" · "+t("Refill by","रीफ़िल तारीख")+" "+r.estimate.refill_by}</>:r.stock_units!=null?r.stock_units+" "+labels(r.unit)+" · "+r.counted_on:t("No stock count yet.","स्टॉक की गिनती अभी दर्ज नहीं है।")}</p>
          {editing===key?<form onSubmit={e=>update(e,r)}><fieldset disabled={busy}><legend>{t("Today's stock count","आज की स्टॉक गिनती")}</legend>
            <label>{t("Amount at home","घर पर बची मात्रा")}<input type="number" name="count" required min="0" max="99999" step=".001"/></label>
            <label>{t("Counted in","गिनती की इकाई")}<select name="unit" required defaultValue={r.unit??""} onChange={e=>{const daily=e.currentTarget.form?.elements.namedItem("daily");if(daily instanceof HTMLInputElement)daily.value="";}}><option value="">{t("Choose unit","इकाई चुनें")}</option>{units.map(([v,en,hi])=><option key={v} value={v}>{t(en,hi)}</option>)}</select></label>
            <label>{t("Existing daily use in this unit (optional)","इसी इकाई में मौजूदा दैनिक खपत (वैकल्पिक)")}<input name="daily" type="number" step=".001" min=".001" max="9999" defaultValue={r.daily_use??""}/></label>
            <div className="buttonRow"><button className="solid">{t("Save count","गिनती सहेजें")}</button><button type="button" onClick={()=>setEditing("")}>{t("Cancel","रद्द करें")}</button></div>
          </fieldset></form>:<div className="buttonRow"><button onClick={()=>{setEditing(key);setNotice("");}}>{t("Update stock count","स्टॉक की गिनती बदलें")}</button><button onClick={()=>find({name:r.name,code:r.code??null,reference:r.reference||undefined})}>{t("Find pharmacies","दुकानें खोजें")}</button></div>}
        </article>;
      })}</>}
    {notice&&<p role="status">{notice} <button onClick={()=>setRetry(v=>v+1)}>{t("Reload counts","गिनती फिर खोलें")}</button></p>}
  </section>;
}
