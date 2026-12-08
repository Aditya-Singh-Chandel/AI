import {useEffect, useRef, useState, type FormEvent} from "react";
import {savePlan, type T} from "./common";
import {SignIn} from "./account";

type Confirmed = {name:string; code?:string|null; reference?:string|null};
type Medicine = Confirmed & {
  stock_units:number|null; daily_use:number|null; unit:string|null; counted_on:string|null;
  estimate?:{remaining_units:number; days_left:number; refill_by:string|null; as_of:string}|null;
};
type Prescription = {
  id:string; revision:number; age_band:string; prescribed_on:string|null; problem:string;
  medicines:Medicine[]; has_image:boolean; updated_at:string;
};
type Profile = {username:string|null; demo:boolean};
type Props = {t:T; initialMedicines?:Confirmed[]; initialImage?:File|null};
type SearchMatch = {record_id:string; medicine_index:number; name:string; problem:string; age_band:string};
type EntryLine = Confirmed & {stock:string; daily:string; unit:string; date:string};
type Draft = {id:string; revision:number; age:string; date:string; problem:string; lines:EntryLine[]};

type AgeBand = {id:string; label:{en:string;hi:string}};
const units = [["tablet","Tablets","गोलियाँ"],["capsule","Capsules","कैप्सूल"],["ml","mL","मि.ली."],["unit","Units","इकाइयाँ"],["pack","Packs","पैक"]];
const base = "/citizen-api/records";
const currentDate = ()=>new Date(Date.now()+19_800_000).toISOString().slice(0,10);
function emptyLine(m:Confirmed={name:""}):EntryLine {
  return {...m,stock:"",daily:"",unit:"",date:""};
}
function newDraft(items:Confirmed[]=[]):Draft {
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64; bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  return {id:[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-"),
    revision:0,age:"unknown",date:"",problem:"",lines:items.length?items.map(emptyLine):[emptyLine()]};
}
function fromRecord(p:Prescription):Draft {
  return {id:p.id,revision:p.revision,age:p.age_band,date:p.prescribed_on??"",problem:p.problem,
    lines:p.medicines.map(m=>({name:m.name,code:m.code,reference:m.reference,stock:m.stock_units?.toString()??"",
      daily:m.daily_use?.toString()??"",unit:m.unit??"",date:m.counted_on??""}))};
}
function options(rows:string[][],t:T) {
  return rows.map(([value,en,hi])=><option key={value} value={value}>{t(en,hi)}</option>);
}
function label(rows:string[][],value:string|null,t:T) {
  const row=rows.find(r=>r[0]===value);
  return row?t(row[1],row[2]):"";
}
class RecordError extends Error {constructor(public status:number){super(String(status));}}
async function request<R>(url:string, init:RequestInit={}, username?:string):Promise<R> {
  const headers=new Headers(init.headers);
  if(username)headers.set("X-Record-Account",username);
  const response=await fetch(url,{...init,headers,cache:"no-store"});
  if(!response.ok)throw new RecordError(response.status);
  return response.json();
}
function jsonWrite(method:string,body:unknown):RequestInit {
  return {method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)};
}

export function Records(props:Props) {
  const {t}=props;
  const [profile,setProfile]=useState<Profile|null>(null),[failure,setFailure]=useState(false),[attempt,setAttempt]=useState(0);
  const lastOwner=useRef<string|null>(null),discardInitial=useRef(false);
  useEffect(()=>{
    let active=true,sequence=0;
    async function check(){
      const index=++sequence;
      try{
        const result=await request<Profile>("/citizen-api/me");
        if(active&&index===sequence){
          if(lastOwner.current&&lastOwner.current!==result.username)discardInitial.current=true;
          lastOwner.current=result.username;setProfile(result);setFailure(false);
        }
      }catch{if(active&&index===sequence){setProfile(null);setFailure(true);}}
    }
    void check();
    const channel="BroadcastChannel" in window?new BroadcastChannel("dawaghar-citizen-session"):null;
    if(channel)channel.onmessage=check;
    const visible=()=>{if(!document.hidden)void check();};
    document.addEventListener("visibilitychange",visible);
    window.addEventListener("focus",check);window.addEventListener("pageshow",check);
    return ()=>{active=false;channel?.close();document.removeEventListener("visibilitychange",visible);
      window.removeEventListener("focus",check);window.removeEventListener("pageshow",check);};
  },[attempt]);
  if(profile?.username&&!profile.demo)return <SignedRecords key={profile.username} {...props}
    initialMedicines={discardInitial.current?undefined:props.initialMedicines} initialImage={discardInitial.current?null:props.initialImage}
    username={profile.username} onAuthChange={()=>{setProfile(null);setAttempt(n=>n+1);}}/>;
  return <section className="finderPanel"><h1>{t("My prescription records","मेरे पर्चे")}</h1>
    {failure?<><p>{t("Could not open your account.","आपका खाता नहीं खुल सका।")}</p><button onClick={()=>setAttempt(n=>n+1)}>{t("Try again","फिर कोशिश करें")}</button></>:
      profile?<><p>{profile.demo?t("Use your own account to save prescriptions.","पर्चे सहेजने के लिए अपना निजी खाता इस्तेमाल करें।"):
        t("Sign in to save a prescription, check your medicine supply, or find a previous record.","पर्चा सहेजने, अपनी दवा का बचा स्टॉक देखने या पुराना पर्चा खोजने के लिए साइन इन करें।")}</p>
      <SignIn t={t} success={()=>setAttempt(n=>n+1)}/></>:
      <p role="status">{t("Opening your records…","आपके पर्चे खुल रहे हैं…")}</p>}</section>;
}

function SignedRecords({t,username,initialMedicines,initialImage,onAuthChange}:Props&{username:string;onAuthChange:()=>void}) {
  const [items,setItems]=useState<Prescription[]>([]),[loading,setLoading]=useState(true);
  const [ages,setAges]=useState<string[][]>([]);
  const [draft,setDraft]=useState<Draft|null>(()=>initialMedicines?.length?newDraft(initialMedicines):null);
  const [file,setFile]=useState<File|null>(initialImage??null),[consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[conflict,setConflict]=useState(false);
  const [query,setQuery]=useState(""),[ageFilter,setAgeFilter]=useState(""),[matches,setMatches]=useState<SearchMatch[]|null>(null);
  const [askDelete,setAskDelete]=useState<string|null>(null),[photoId,setPhotoId]=useState<string|null>(null);
  const [reload,setReload]=useState(0);
  const editor=useRef<HTMLFormElement>(null),mounted=useRef(true),searchGeneration=useRef(0);

  function failure(error:unknown){
    if(error instanceof RecordError){
      if(error.status===401||error.status===403){onAuthChange();return;}
      if(error.status===409||error.status===404){
        setConflict(true);setNotice(t("This record changed in another session. Reopen it before editing.","यह पर्चा दूसरे सत्र में बदला है। संपादन से पहले इसे फिर खोलें।"));return;
      }
      if(error.status===413){setNotice(t("Storage or upload limit reached. Use a photo under 5 MB or remove an old record or photo.","स्टोरेज या अपलोड की सीमा पूरी हुई। 5 MB से छोटी तस्वीर लें या पुराना पर्चा या तस्वीर हटाएँ।"));return;}
      if(error.status===422){setNotice(t("Check the names, dates, stock units and photo format.","नाम, तारीख, स्टॉक की इकाई और तस्वीर का प्रारूप जाँचें।"));return;}
    }
    setNotice(t("Could not reach your records. Check your connection and retry.","पर्चे नहीं खुल सके। कनेक्शन जाँचें और फिर कोशिश करें।"));
  }
  useEffect(()=>{
    let active=true;mounted.current=true;setLoading(true);
    request<{records:Prescription[];age_ranges:AgeBand[]}>(base,{},username).then(r=>{
      if(active){setItems(r.records);setAges(r.age_ranges.map(a=>[a.id,a.label.en,a.label.hi]));}
    })
      .catch(e=>{if(active)failure(e);}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;mounted.current=false;};
  },[username,reload]);
  function resetForm(next:Draft|null){
    setDraft(next);setFile(null);setConsent(false);setConflict(false);setAskDelete(null);setPhotoId(null);setNotice("");
    if(next)requestAnimationFrame(()=>editor.current?.scrollIntoView({block:"start"}));
  }
  function updateList(row:Prescription){
    setItems(previous=>[row,...previous.filter(item=>item.id!==row.id)]);
    setMatches(null);searchGeneration.current++;
  }
  function setLine(index:number,patch:Partial<EntryLine>){
    if(draft)setDraft({...draft,lines:draft.lines.map((line,i)=>i===index?{...line,...patch}:line)});
  }
  async function save(e:FormEvent){
    e.preventDefault();if(!draft||busy)return;setBusy(true);setNotice("");
    const body={id:draft.id,age_band:draft.age,prescribed_on:draft.date||null,problem:draft.problem,
      medicines:draft.lines.map(m=>({name:m.name,code:m.code??null,reference:m.reference??null,
        stock_units:m.stock||null,daily_use:m.stock&&m.daily||null,unit:m.stock&&m.unit||null,
        counted_on:m.stock?(m.date||currentDate()):null})),...(draft.revision?{revision:draft.revision}:{})};
    let saved:Prescription|null=null;
    try{
      saved=await request<Prescription>(draft.revision?base+"/"+draft.id:base,jsonWrite(draft.revision?"PUT":"POST",body),username);
      if(!mounted.current)return;updateList(saved);
      if(consent&&file){
        saved=await request<Prescription>(base+"/"+saved.id+"/image?consent=true&revision="+saved.revision,{method:"PUT",body:file},username);
        if(!mounted.current)return;updateList(saved);
      }
      resetForm(null);setNotice(t("Prescription saved.","पर्चा सहेजा गया।"));
    }catch(e){
      if(!mounted.current)return;
      if(saved){
        setDraft(fromRecord(saved));setConsent(false);setFile(null);
        if(e instanceof RecordError&&(e.status===401||e.status===403)){onAuthChange();return;}
        setNotice(t("The record was saved. The photo upload failed. Select a readable photo under 5 MB and confirm again.","पर्चा सहेजा गया। तस्वीर अपलोड नहीं हुई। 5 MB से छोटी साफ़ तस्वीर चुनकर फिर पुष्टि करें।"));
      }else failure(e);
    }finally{if(mounted.current)setBusy(false);}
  }
  async function remove(p:Prescription,onlyPhoto=false){
    if(busy)return;setBusy(true);setNotice("");
    try{
      if(onlyPhoto){
        const row=await request<Prescription>(base+"/"+p.id+"/image?revision="+p.revision,{method:"DELETE"},username);
        if(!mounted.current)return;updateList(row);if(draft?.id===p.id)setDraft({...draft,revision:row.revision});
      }else{
        await request(base+"/"+p.id+"?revision="+p.revision,{method:"DELETE"},username);
        if(!mounted.current)return;setItems(rows=>rows.filter(row=>row.id!==p.id));setMatches(null);searchGeneration.current++;
        if(draft?.id===p.id)resetForm(null);
      }
      setPhotoId(null);setAskDelete(null);setNotice(onlyPhoto?t("Photo removed.","तस्वीर हटाई गई।"):t("Prescription removed.","पर्चा हटाया गया।"));
    }catch(e){if(mounted.current)failure(e);}finally{if(mounted.current)setBusy(false);}
  }
  async function search(e:FormEvent){
    e.preventDefault();if(!query.trim())return;setBusy(true);setNotice("");
    const turn=++searchGeneration.current;
    try{
      const data=await request<{matches:SearchMatch[]}>(base+"/search",jsonWrite("POST",{query,age_band:ageFilter||null}),username);
      if(mounted.current&&turn===searchGeneration.current)setMatches(data.matches);
    }catch(e){if(mounted.current)failure(e);}finally{if(mounted.current)setBusy(false);}
  }
  return <section className="finderPanel recordsPage">
    <h1>{t("My prescription records","मेरे पर्चे")}</h1>
    <p>{t("Personal account","निजी खाता")} · {username}</p>
    {!draft&&<button className="solid" onClick={()=>resetForm(newDraft())}>{t("Add a prescription","पर्चा जोड़ें")}</button>}
    <p role="status" aria-live="polite">{notice}</p>
    {conflict&&<button onClick={()=>{resetForm(null);setReload(n=>n+1);}}>{t("Reload my records","मेरे पर्चे फिर खोलें")}</button>}
    {draft&&<form ref={editor} className="recordEditor" onSubmit={save}>
      <fieldset disabled={busy||conflict}><legend>{draft.revision?t("Edit prescription","पर्चा बदलें"):t("New prescription","नया पर्चा")}</legend>
        {draft.lines.map((m,i)=><fieldset key={i}><legend>{t("Medicine","दवा")} {i+1}</legend>
          <label>{t("Confirmed name and strength","जाँचा हुआ नाम और शक्ति")}
            <input required maxLength={240} value={m.name} onChange={e=>setLine(i,{name:e.target.value,reference:null,code:null})}/></label>
          <details open={m.stock!==""||undefined}><summary>{t("Track medicine left at home","घर पर बची दवा का हिसाब")}</summary>
            <label>{t("Amount counted","गिनी हुई मात्रा")}<input type="number" min="0" max="99999" step=".001" value={m.stock}
              onChange={e=>setLine(i,{stock:e.target.value})}/></label>
            {m.stock!==""&&<><label>{t("Counted in","गिनती की इकाई")}<select aria-label={t("Counted in","गिनती की इकाई")} required value={m.unit} onChange={e=>setLine(i,{unit:e.target.value})}>
              <option value="">{t("Choose unit","इकाई चुनें")}</option>{options(units,t)}</select></label>
              <label>{t("Count date","गिनती की तारीख")}<input type="date" max={currentDate()} value={m.date||currentDate()} onChange={e=>setLine(i,{date:e.target.value})}/></label>
              <label>{t("Your existing daily use in the same units (optional)","इसी इकाई में आपकी मौजूदा दैनिक खपत (वैकल्पिक)")}<input type="number" min=".001" max="9999" step=".001" value={m.daily}
                onChange={e=>setLine(i,{daily:e.target.value})}/></label></>}
          </details>
          {draft.lines.length>1&&<button type="button" className="textBtn" onClick={()=>setDraft({...draft,lines:draft.lines.filter((_,j)=>j!==i)})}>{t("Remove medicine","दवा हटाएँ")}</button>}
        </fieldset>)}
        {draft.lines.length<30&&<button type="button" onClick={()=>setDraft({...draft,lines:[...draft.lines,emptyLine()]})}>{t("Add another medicine","एक और दवा जोड़ें")}</button>}
        <details open={draft.date||draft.problem||draft.age!=="unknown"?true:undefined}><summary>{t("Patient details (optional)","मरीज़ का विवरण (वैकल्पिक)")}</summary>
          <label>{t("Age range when prescribed","पर्चा लिखे जाने के समय उम्र का दायरा")}<select aria-label={t("Age range when prescribed","पर्चा लिखे जाने के समय उम्र का दायरा")} value={draft.age} onChange={e=>setDraft({...draft,age:e.target.value})}>{options(ages,t)}</select></label>
          <label>{t("What problem did you report?","आपने क्या परेशानी बताई थी?")}<textarea value={draft.problem} maxLength={500} onChange={e=>setDraft({...draft,problem:e.target.value})}/></label>
          <label>{t("Prescription date","पर्चे की तारीख")}<input type="date" max={currentDate()} value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
        </details>
        <details open={file?true:undefined}><summary>{t("Attach prescription photo (optional)","पर्चे की तस्वीर जोड़ें (वैकल्पिक)")}</summary>
          <label>{t("Photo up to 5 MB","5 MB तक की तस्वीर")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{setFile(e.target.files?.[0]??null);setConsent(false);}}/></label>
          {file&&<label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
            {t("Save this photo to my personal account","यह तस्वीर मेरे निजी खाते में सहेजें")} · {file.name}</label>}
        </details>
        <button type="submit" className="solid">{t("Save prescription","पर्चा सहेजें")}</button>
        <button type="button" onClick={()=>resetForm(null)}>{t("Cancel","रद्द करें")}</button>
      </fieldset>
    </form>}
    {loading&&<p role="status">{t("Loading prescriptions…","पर्चे खुल रहे हैं…")}</p>}
    {!loading&&!items.length&&!draft&&<p>{t("You have no saved prescriptions yet.","अभी कोई पर्चा सहेजा नहीं गया है।")}</p>}
    {!!items.length&&<><h2>{t("Saved prescriptions","सहेजे गए पर्चे")}</h2>
      <details><summary>{t("Find a past medicine or problem","पुरानी दवा या परेशानी खोजें")}</summary>
        <form onSubmit={search}><label>{t("Search your own records","अपने पर्चों में खोजें")}<input required type="search" maxLength={160} value={query} onChange={e=>{setQuery(e.target.value);setMatches(null);searchGeneration.current++;}}/></label>
          <label>{t("Age range","उम्र का दायरा")}<select aria-label={t("Age range","उम्र का दायरा")} value={ageFilter} onChange={e=>{setAgeFilter(e.target.value);setMatches(null);searchGeneration.current++;}}>
            <option value="">{t("All age ranges","सभी उम्र")}</option>{options(ages,t)}</select></label>
          <button disabled={busy}>{t("Search records","पर्चे खोजें")}</button></form>
        {matches?.length===0&&<p role="status">{t("No matching entries in your records.","आपके पर्चों में मिलती-जुलती प्रविष्टि नहीं मिली।")}</p>}
        {matches?.map(m=><p key={m.record_id+"-"+m.medicine_index}><a href={"#prescription-"+m.record_id}>{m.name}</a> {m.problem}</p>)}
      </details></>}
    {items.map(p=><article className="availability" key={p.id} id={"prescription-"+p.id}>
      <h3>{p.prescribed_on||t("Undated prescription","बिना तारीख का पर्चा")}</h3>
      {p.age_band!=="unknown"&&<p>{label(ages,p.age_band,t)}</p>}
      {p.problem&&<p>{t("Problem you reported","आपकी बताई परेशानी")} · {p.problem}</p>}
      <ul>{p.medicines.map((m,i)=><li key={i}><strong>{m.name}</strong>
        {m.stock_units!==null&&<div>{t("Counted","गिनी हुई मात्रा")} {m.stock_units} {label(units,m.unit,t)} · {m.counted_on}</div>}
        {m.estimate&&<div>{t("Estimated remaining today","आज अनुमानित शेष")} · {m.estimate.remaining_units} {label(units,m.unit,t)}
          {" · "}{m.estimate.days_left} {t("full days","पूरे दिन")}{m.estimate.refill_by&&" · "+t("Refill by","इस तारीख तक फिर लें")+" "+m.estimate.refill_by}</div>}
      </li>)}</ul>
      <div className="buttonRow"><button className="solid" onClick={()=>{
        savePlan(p.medicines.map(m=>{const product=m.code||m.reference?.startsWith("in:")?{name:m.name,code:m.code??null,reference:m.reference||undefined}:undefined;
          return product?{text:m.name,product,quantity:"1",whole:true}:{text:m.name};}));location.assign("/plan");
      }}>{t("Find pharmacies for this prescription","इस पर्चे की दुकानें खोजें")}</button><a className="action" href="/refills">{t("Open refill tracker","रीफ़िल का हिसाब खोलें")}</a></div>
      <button disabled={busy} onClick={()=>resetForm(fromRecord(p))}>{t("Edit or update stock","बदलें या स्टॉक अपडेट करें")}</button>
      {p.has_image&&<><button disabled={busy} onClick={()=>setPhotoId(photoId===p.id?null:p.id)}>{photoId===p.id?t("Hide photo","तस्वीर छिपाएँ"):t("View photo","तस्वीर देखें")}</button>
        {photoId===p.id&&<figure><img src={base+"/"+p.id+"/image?r="+p.revision} style={{maxWidth:"100%"}} alt={t("Your saved prescription photo","आपके पर्चे की सहेजी गई तस्वीर")}/>
          <figcaption><button disabled={busy} onClick={()=>setAskDelete("photo:"+p.id)}>{t("Remove photo","तस्वीर हटाएँ")}</button></figcaption></figure>}</>}
      <button className="textBtn" disabled={busy} onClick={()=>setAskDelete(p.id)}>{t("Delete prescription","पर्चा हटाएँ")}</button>
      {(askDelete===p.id||askDelete==="photo:"+p.id)&&<p>{askDelete===p.id?t("Delete this prescription and its photo?","यह पर्चा और उसकी तस्वीर हटाएँ?"):t("Delete the saved photo?","सहेजी गई तस्वीर हटाएँ?")}
        <button disabled={busy} onClick={()=>remove(p,askDelete==="photo:"+p.id)}>{t("Confirm deletion","हटाने की पुष्टि करें")}</button>
        <button disabled={busy} onClick={()=>setAskDelete(null)}>{t("Keep","रखें")}</button></p>}
    </article>)}
  </section>;
}
