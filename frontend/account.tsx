import {useId, useState, type FormEvent} from "react";
import {HttpError, json, post, money, medicineKey, visitKey, type Product, type T} from "./common";

export type Profile={username:string|null;demo?:boolean;session_scope?:string;medicines:(Product & {id?:number})[]};
export const logoutKey="dawaghar.pendingSignOut";
let pendingRequest:{scope:string;completion:Promise<void>}|null=null;
export function pendingSignOut(){return localStorage.getItem(logoutKey);}
export function finishSignOut(scope:string):Promise<void>{
  if(pendingRequest?.scope===scope)return pendingRequest.completion;
  const completion=json("/citizen-api/logout",{method:"POST",keepalive:true,cache:"no-store",headers:{"X-Logout-Scope":scope}})
    .then(()=>{if(pendingSignOut()===scope)localStorage.removeItem(logoutKey);})
    .finally(()=>{if(pendingRequest?.scope===scope)pendingRequest=null;});
  pendingRequest={scope,completion};return completion;
}
export function sessionChanged(){
  window.dispatchEvent(new Event("dawaghar-session"));
  if("BroadcastChannel" in window){
    const channel=new BroadcastChannel("dawaghar-citizen-session");
    channel.postMessage("changed");channel.close();
  }
}

export function SignIn({t,success}:{t:T;success:(p:Profile)=>void}){
  const [register,setRegister]=useState(false),[busy,setBusy]=useState(false);
  const messages={
    missingLogin:t("Enter your email address or account ID.","अपना ईमेल पता या खाता आईडी लिखें।"),
    email:t("Enter a complete email address, such as name@example.com.","पूरा ईमेल पता लिखें, जैसे name@example.com।"),
    username:t("Use 3–48 letters, digits, dots, underscores or hyphens for an account ID.","खाता आईडी में 3–48 अंग्रेज़ी अक्षर, अंक, डॉट, अंडरस्कोर या हाइफ़न लिखें।"),
    password:t("Enter a password with 8–128 characters.","8 से 128 वर्णों का पासवर्ड लिखें।"),
    unavailable:t("This email or account ID is unavailable. If it belongs to you, choose “Use existing account” to sign in.","यह ईमेल या खाता आईडी उपलब्ध नहीं है। अगर यह आपका है, तो “मौजूदा खाता इस्तेमाल करें” चुनकर साइन इन करें।"),
    credentials:t("The email or account ID and password do not match. Check both and try again.","ईमेल या खाता आईडी और पासवर्ड का मिलान नहीं हुआ। दोनों जाँचकर फिर कोशिश करें।"),
    connection:t("Could not reach DawaGhar. Check your connection and try again.","DawaGhar से संपर्क नहीं हुआ। कनेक्शन जाँचकर फिर कोशिश करें।"),
    service:t("The account service is temporarily unavailable. Please try again shortly.","खाता सेवा अभी उपलब्ध नहीं है। थोड़ी देर में फिर कोशिश करें।")
  };
  const [issue,setIssue]=useState<keyof typeof messages|null>(null);
  const errorId=useId(),invalidLogin=issue==="missingLogin"||issue==="email"||issue==="username"||issue==="unavailable";
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;
    const fields=new FormData(e.currentTarget);
    const username=String(fields.get("username")??"").trim();
    const password=String(fields.get("password")??"");
    if(!username){
      setIssue("missingLogin");
      e.currentTarget.querySelector<HTMLInputElement>("[name=username]")?.focus();
      return;
    }
    const passwordLength=Array.from(password).length;
    if(passwordLength<8||passwordLength>128){
      setIssue("password");
      e.currentTarget.querySelector<HTMLInputElement>("[name=password]")?.focus();
      return;
    }
    setBusy(true);setIssue(null);
    try{
      const profile=await post<Profile>("/citizen-api/"+(register?"register":"login"),{username,password});
      sessionChanged();success(profile);
    }catch(error){
      if(!(error instanceof HttpError))setIssue("connection");
      else if(error.status===409)setIssue("unavailable");
      else if(error.status===401)setIssue("credentials");
      else if(error.status===422)setIssue(error.message==="Invalid password"?"password":username.includes("@")?"email":"username");
      else setIssue("service");
    }
    finally{setBusy(false);}
  }
  return <form className="authForm" noValidate onSubmit={submit} onChange={()=>setIssue(null)}>
    <label>{t("Email address or account ID","ईमेल पता या खाता आईडी")}<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} inputMode="email" aria-invalid={invalidLogin||undefined} aria-describedby={invalidLogin?errorId:undefined} required/></label>
    <label>{t("Password (8 or more characters)","पासवर्ड (कम से कम 8 वर्ण)")}<input type="password" autoComplete={register?"new-password":"current-password"} name="password" aria-invalid={issue==="password"||undefined} aria-describedby={issue==="password"?errorId:undefined} required/></label>
    <div className="buttonRow"><button className="solid" disabled={busy}>{busy?t("Please wait…","कृपया प्रतीक्षा करें…"):register?t("Create account","खाता बनाएँ"):t("Sign in","साइन इन")}</button>
      <button type="button" disabled={busy} onClick={()=>{setRegister(!register);setIssue(null);}}>{register?t("Use existing account","मौजूदा खाता इस्तेमाल करें"):t("Register","पंजीकरण")}</button></div>
    {issue&&<p id={errorId} role="alert">{messages[issue]}</p>}
  </form>;
}

export function Account({t,profile,change}:{t:T;profile:Profile;change:(p:Profile)=>void}){
  const [notice,setNotice]=useState("");
  async function signOut(){
    try{
      if(profile.session_scope){
        localStorage.setItem(logoutKey,profile.session_scope);
        sessionChanged();
      }else{
        await json("/citizen-api/logout",{method:"POST",keepalive:true});
        change({username:null,medicines:[]});sessionChanged();
      }
    }catch{setNotice(t("Sign-out failed. Retry.","साइन आउट विफल। फिर प्रयास करें।"));}
  }
  return <section className="finderPanel accountPage"><h1>{t("My account","मेरा खाता")}</h1>
    {profile.username?<><p>{t("Signed in as","इस आईडी से साइन इन है")} <strong>{profile.username}</strong></p>
      <div className="buttonRow"><a className="action solid" href="/records">{t("Open my prescriptions","मेरे पर्चे खोलें")}</a>
      <button onClick={signOut}>{t("Sign out","साइन आउट")}</button></div></>:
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
        {entry&&entry.mrp!=null&&entry.mrp>0&&pack>0&&<details><summary>{t("Estimate pack cost","पैक का खर्च देखें")}</summary><label>{t("Units needed for your next 30 days","अगले 30 दिनों के लिए आपकी आवश्यक मात्रा")}<input type="number" min="1" max="99999" value={counts[key]||""} onChange={e=>setCounts({...counts,[key]:e.target.value})}/></label>{Number.isInteger(qty)&&qty>0&&qty<=99999&&<p>{Math.ceil(qty/pack)} {t("whole packs at PMBI MRP","पूरे पैक, पीएमबीआई मूल्य")} · {money(Math.ceil(qty/pack)*entry.mrp!)}</p>}</details>}</article>;})}
    {profile.username&&guest.filter(p=>!items.some(x=>medicineKey(x)===medicineKey(p))).map(p=><button key={medicineKey(p)} onClick={async()=>{try{change(await post<Profile>("/citizen-api/medicines",p,{"X-Record-Account":profile.username!}));}catch{setNotice(t("Could not save medicine.","दवा सहेजी नहीं गई।"));}}}>{t("Save from this tab","इस टैब से सहेजें")} · {p.name}</button>)}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
