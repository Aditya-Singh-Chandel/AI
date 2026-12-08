import {useEffect,useRef,useState} from "react";
import {wavClip} from "./hindi-audio";
import type {T} from "./common";
type Recognition = {lang:string;start:()=>void;abort:()=>void;onresult:((e:{results:{[n:number]:{[n:number]:{transcript:string}}}})=>void)|null;onend:(()=>void)|null;onerror:((e:{error:string})=>void)|null};
type SpeechBrowser=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
export function Voice({t,onText}:{t:T;onText:(s:string)=>void}){
  const [message,setMessage]=useState(""),[active,setActive]=useState(false);
  const ref=useRef<Recognition|null>(null);
  const [bhashini,setBhashini]=useState(false),[clip,setClip]=useState<File|null>(null),[sending,setSending]=useState(false);
  useEffect(()=>{const ctrl=new AbortController();fetch("/api/capabilities",{signal:ctrl.signal}).then(r=>r.json()).then(r=>setBhashini(r.bhashini_configured)).catch(()=>{});return()=>ctrl.abort();},[]);
  async function sendClip(){
    if(!clip)return;
    setSending(true);
    try{const r=await fetch("/api/read-hindi-voice",{method:"POST",body:await wavClip(clip)});if(!r.ok)throw Error();onText((await r.json()).text);setMessage("");}
    catch{setMessage(t("Could not read this clip. Use up to 20 seconds of clear audio, or type.","आवाज़ नहीं पढ़ी गई। 20 सेकंड तक की साफ़ रिकॉर्डिंग लें या टाइप करें।"));}
    finally{setSending(false);}
  }
  useEffect(()=>()=>{if(ref.current){ref.current.onend=null;ref.current.onresult=null;ref.current.onerror=null;ref.current.abort();}},[]);
  const win=window as SpeechBrowser;
  function start(){
    const Engine=win.SpeechRecognition||win.webkitSpeechRecognition;
    if(!Engine){setMessage(t("Voice input is unavailable in this browser. Use the keyboard microphone or type.","इस ब्राउज़र में आवाज़ से खोज उपलब्ध नहीं है। कीबोर्ड का माइक इस्तेमाल करें या टाइप करें।"));return;}
    if(active){ref.current?.abort();return;}
    const rec=new Engine();ref.current=rec;rec.lang=t("en-IN","hi-IN");
    rec.onresult=e=>{onText(e.results[0][0].transcript);setMessage("");};
    rec.onerror=e=>setMessage(e.error==="not-allowed"?t("Microphone permission was declined. Type or enable it in browser settings.","माइक की अनुमति बंद है। टाइप करें या ब्राउज़र सेटिंग में अनुमति दें।"):t("Voice input ended. Try again or type.","आवाज़ नहीं मिली। फिर कोशिश करें या टाइप करें।"));
    rec.onend=()=>setActive(false);
    try{rec.start();setActive(true);setMessage(t("Listening. Say “next medicine” between items.","बोलें। दो दवाओं के बीच “अगली दवा” कहें।"));}catch{setMessage(t("Microphone unavailable.","माइक उपलब्ध नहीं है।"));}
  }
  return <><button type="button" onClick={start}>{active?t("Stop listening","सुनना बंद करें"):t("Voice search","बोलकर खोजें")}</button>{bhashini&&<details><summary>{t("Hindi voice clip","हिंदी आवाज़ की रिकॉर्डिंग")}</summary><label>{t("Choose up to 20 seconds of Hindi audio","20 सेकंड तक की हिंदी रिकॉर्डिंग चुनें")}<input type="file" accept="audio/*" disabled={sending} onChange={e=>setClip(e.target.files?.[0]||null)}/></label><button disabled={!clip||sending} onClick={sendClip}>{t("Send clip to Bhashini","रिकॉर्डिंग भाषिणी को भेजें")}</button></details>}{message&&<small role="status">{message}</small>}</>;
}
export function Speak({text,t}:{text:string;t:T}){
  if(!("speechSynthesis" in window))return null;
  return <button type="button" onClick={()=>{speechSynthesis.cancel();const s=new SpeechSynthesisUtterance(text);s.lang=t("en-IN","hi-IN");speechSynthesis.speak(s);}}>{t("Listen","सुनें")}</button>;
}
