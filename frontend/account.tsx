import {useState, type FormEvent} from "react";
import {json, post, money, medicineKey, visitKey, type Product, type T} from "./common";

export type Profile={username:string|null;demo?:boolean;medicines:(Product & {id?:number})[]};
export function sessionChanged(){
  window.dispatchEvent(new Event("dawaghar-session"));
  if("BroadcastChannel" in window){
    const channel=new BroadcastChannel("dawaghar-citizen-session");
    channel.postMessage("changed");channel.close();
  }
}

export function SignIn({t,success}:{t:T;success:(p:Profile)=>void}){
  const [register,setRegister]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;
    setBusy(true);setNotice("");
    try{
      const profile=await post<Profile>("/citizen-api/"+(register?"register":"login"),Object.fromEntries(new FormData(e.currentTarget)));
      sessionChanged();success(profile);
    }catch{setNotice(register?t("Choose an unused ID with 3–48 letters, digits, dots, underscores or hyphens and a password of at least 8 characters.","3–48 अक्षर, अंक, डॉट, अंडरस्कोर या हाइफ़न वाली नई आईडी और कम से कम 8 वर्णों का पासवर्ड चुनें।"):t("Could not sign in. Check your ID, password and connection.","साइन इन नहीं हुआ। आईडी, पासवर्ड और कनेक्शन जाँचें।"));}
    finally{setBusy(false);}
  }
  return <form className="authForm" onSubmit={submit}>
    <label>{t("Account ID","खाता आईडी")}<input name="username" autoComplete="username" minLength={3} maxLength={48} required/></label>
    <label>{t("Password (8 or more characters)","पासवर्ड (कम से कम 8 वर्ण)")}<input type="password" autoComplete={register?"new-password":"current-password"} name="password" minLength={8} maxLength={128} required/></label>
    <div className="buttonRow"><button className="solid" disabled={busy}>{busy?t("Please wait…","कृपया प्रतीक्षा करें…"):register?t("Create account","खाता बनाएँ"):t("Sign in","साइन इन")}</button>
      <button type="button" disabled={busy} onClick={()=>{setRegister(!register);setNotice("");}}>{register?t("Use existing account","मौजूदा खाता इस्तेमाल करें"):t("Register","पंजीकरण")}</button></div>
    {notice&&<p role="alert">{notice}</p>}
  </form>;
}

export function Account({t,profile,change}:{t:T;profile:Profile;change:(p:Profile)=>void}){
  const [notice,setNotice]=useState("");
  return <section className="finderPanel accountPage"><h1>{t("My account","मेरा खाता")}</h1>
    {profile.username?<><p>{t("Signed in as","इस आईडी से साइन इन है")} <strong>{profile.username}</strong></p>
      <div className="buttonRow"><a className="action solid" href="/records">{t("Open my prescriptions","मेरे पर्चे खोलें")}</a>
      <button onClick={async()=>{try{await post("/citizen-api/logout",{});change({username:null,medicines:[]});sessionChanged();}catch{setNotice(t("Sign-out failed. Retry.","साइन आउट विफल। फिर प्रयास करें।"));}}}>{t("Sign out","साइन आउट")}</button></div></>:
      <><p>{t("Sign in to keep your prescriptions, medicines and refill counts across visits.","अपने पर्चे, दवाएँ और रीफ़िल की गिनती अगली बार के लिए सहेजें।")}</p><SignIn t={t} success={p=>{
        change(p);
        const next=new URLSearchParams(location.search).get("next");
        if(next&&["/medicines","/records","/refills"].includes(next))location.replace(next);
      }}/></>}
    {notice&&<p role="alert">{notice}</p>}
  </section>;
}

export function SavedMedicines({t,profile,change,products,guest,setGuest,find}:{t:T;profile:Profile;change:(p:Profile)=>void;products:Product[];guest:Product[];setGuest:(items:Product[])=>void;find:(p:Product)=>void}){
  const [notice,setNotice]=useState(""),[counts,setCounts]=useState<Record<string,string>>({});
  const items=profile.username?profile.medicines:guest;
  async function remove(p:Product&{id?:number}){
    try{
      if(profile.username)change(await json<Profile>("/citizen-api/medicines/"+p.id,{method:"DELETE",headers:{"X-Record-Account":profile.username}}));
      else{const next=guest.filter(x=>medicineKey(x)!==medicineKey(p));setGuest(next);sessionStorage.setItem(visitKey,JSON.stringify(next));}
    }catch{setNotice(t("Could not remove this medicine. Reopen the list and retry.","दवा हटाई नहीं जा सकी। सूची फिर खोलकर प्रयास करें।"));}
  }
  return <section className="finderPanel"><h1>{t("My medicines","मेरी दवाएँ")}</h1>
    <p>{profile.username?t("Names you saved for your next pharmacy search.","अगली बार दुकान खोजने के लिए सहेजे हुए नाम।"):t("Medicines saved in this tab. Sign in to keep a personal list across visits.","इस टैब में सहेजी दवाएँ। अगली बार अपनी सूची पाने के लिए साइन इन करें।")}</p>
    {!profile.username&&<a className="action" href="/account?next=/medicines">{t("Sign in to keep my list","मेरी सूची सहेजने के लिए साइन इन करें")}</a>}
    {!items.length&&<div className="emptyState"><p>{t("Your list is empty. Open a medicine and choose “Save to my medicines”.","सूची खाली है। दवा खोलकर “मेरी सूची में सहेजें” चुनें।")}</p><a className="action solid" href="/">{t("Search medicines","दवा खोजें")}</a></div>}
    {items.map(p=>{const key=medicineKey(p),entry=products.find(x=>p.code&&x.code===p.code),pack=entry?.units_per_pack??0,qty=Number(counts[key]);
      return <article key={key}><h3>{p.name}</h3><div className="buttonRow"><button className="solid" onClick={()=>find(entry||p)}>{t("Find pharmacies","दुकानें खोजें")}</button><button onClick={()=>remove(p)}>{t("Remove","हटाएँ")}</button></div>
        {entry&&pack>0&&<details><summary>{t("Estimate pack cost","पैक का खर्च देखें")}</summary><label>{t("Units needed for your next 30 days","अगले 30 दिनों के लिए आपकी आवश्यक मात्रा")}<input type="number" min="1" max="99999" value={counts[key]||""} onChange={e=>setCounts({...counts,[key]:e.target.value})}/></label>{Number.isInteger(qty)&&qty>0&&qty<=99999&&<p>{Math.ceil(qty/pack)} {t("whole packs at PMBI MRP","पूरे पैक, पीएमबीआई मूल्य")} · {money(Math.ceil(qty/pack)*entry.mrp!)}</p>}</details>}</article>;})}
    {profile.username&&guest.filter(p=>!items.some(x=>medicineKey(x)===medicineKey(p))).map(p=><button key={medicineKey(p)} onClick={async()=>{try{change(await post<Profile>("/citizen-api/medicines",p,{"X-Record-Account":profile.username!}));}catch{setNotice(t("Could not save medicine.","दवा सहेजी नहीं गई।"));}}}>{t("Save from this tab","इस टैब से सहेजें")} · {p.name}</button>)}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
