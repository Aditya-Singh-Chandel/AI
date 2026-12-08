import {useEffect,useState,type FormEvent} from "react";
import {json,post,money,medicineKey,visitKey,visitMedicines,type Product,type T} from "./common";
type Profile={username:string|null;medicines:(Product&{id:number})[]};
function sessionChanged(){
  if("BroadcastChannel" in window){
    const channel=new BroadcastChannel("dawaghar-citizen-session");
    channel.postMessage("changed");channel.close();
  }
}
export function Account({t,products}:{t:T;products:Product[]}){
  const [profile,setProfile]=useState<Profile|null>(null),[notice,setNotice]=useState(""),[register,setRegister]=useState(false);
  const [counts,setCounts]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false);
  const [guest,setGuest]=useState<Product[]>(visitMedicines);
  useEffect(()=>{json<Profile>("/citizen-api/me").then(setProfile).catch(()=>setNotice(t("Account service unavailable.","खाता सेवा उपलब्ध नहीं है।")));},[]);
  async function auth(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setNotice("");
    try{setProfile(await post<Profile>("/citizen-api/"+(register?"register":"login"),Object.fromEntries(new FormData(e.currentTarget))));sessionChanged();}
    catch{setNotice(t("Check your ID and password, or try another ID when registering.","आईडी और पासवर्ड जाँचें। पंजीकरण में दूसरी आईडी आज़माएँ।"));}finally{setBusy(false);}
  }
  const items=profile?.username?profile.medicines:guest;
  async function remove(p:Product&{id?:number}){
    try{if(profile?.username)setProfile(await json<Profile>("/citizen-api/medicines/"+p.id,{method:"DELETE"}));
      else{const remaining=guest.filter(x=>x!==p);sessionStorage.setItem(visitKey,JSON.stringify(remaining));setGuest(remaining);}}
    catch{setNotice(t("Could not remove the item.","दवा हटाई नहीं जा सकी।"));}
  }
  return <section className="finderPanel"><h2>{t("My medicines","मेरी दवाएँ")}</h2>
    {profile?.username?<p>{profile.username} <button onClick={async()=>{try{await post("/citizen-api/logout",{});setProfile({username:null,medicines:[]});sessionChanged();}catch{setNotice(t("Sign-out failed. Retry.","साइन आउट विफल। पुनः प्रयास करें।"));}}}>{t("Sign out","साइन आउट")}</button></p>:
    <details open={register||location.hash==="#signin"||undefined}><summary>{t("Sign in to keep medicines across visits","अगली बार के लिए दवाएँ सहेजने हेतु साइन इन करें")}</summary><form onSubmit={auth}>
      <label>{t("Account ID","खाता आईडी")}<input name="username" autoComplete="username" required pattern="[A-Za-z0-9_.\-]{3,48}"/></label><label>{t("Password (8 or more characters)","पासवर्ड (कम से कम 8 वर्ण)")}<input type="password" autoComplete={register?"new-password":"current-password"} name="password" required minLength={8} maxLength={128}/></label>
      <button disabled={busy}>{register?t("Create account","खाता बनाएँ"):t("Sign in","साइन इन")}</button><button type="button" onClick={()=>setRegister(!register)}>{register?t("Use existing account","मौजूदा खाता इस्तेमाल करें"):t("Register","पंजीकरण")}</button></form></details>}
    <p role="status">{notice}</p>{!items.length&&<p>{t("Save medicines from a search result.","खोज के परिणाम से दवाएँ सहेजें।")}</p>}
    {items.map(p=>{const entry=products.find(x=>p.code&&x.code===p.code),key=medicineKey(p),pack=entry?.units_per_pack??0,qty=Number(counts[key]);
      return <article key={key}><strong>{p.name}</strong> <button onClick={()=>remove(p)}>{t("Remove","हटाएँ")}</button>{entry&&pack>0&&<label>{t("Units needed for your next 30 days","अगले 30 दिनों के लिए आपकी आवश्यक मात्रा")}<input type="number" min="1" max="99999" value={counts[key]||""} onChange={e=>setCounts({...counts,[key]:e.target.value})}/>{Number.isInteger(qty)&&qty>0&&qty<=99999&&<span>{Math.ceil(qty/pack)} {t("whole packs at PMBI MRP","पूरे पैक, पीएमबीआई मूल्य")} · {money(Math.ceil(qty/pack)*entry.mrp!)}</span>}</label>}</article>;})}
    {profile?.username&&guest.filter(p=>!items.some(x=>medicineKey(x)===medicineKey(p))).map(p=><button key={medicineKey(p)} onClick={async()=>{try{setProfile(await post<Profile>("/citizen-api/medicines",p));}catch{setNotice(t("Could not save medicine.","दवा सहेजी नहीं गई।"));}}}>{t("Save from this tab","इस टैब से सहेजें")} · {p.name}</button>)}
    </section>;
}
