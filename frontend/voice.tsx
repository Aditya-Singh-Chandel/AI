import {useEffect,useRef,useState} from "react";
import {wavClip} from "./hindi-audio";
import type {T} from "./common";
type Recognition = {lang:string;start:()=>void;abort:()=>void;onresult:((e:{results:{[n:number]:{[n:number]:{transcript:string}}}})=>void)|null;onend:(()=>void)|null;onerror:((e:{error:string})=>void)|null};
type SpeechBrowser=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
export function Voice({t,onText}:{t:T;onText:(s:string)=>void}){
  const [message,setMessage]=useState(""),[active,setActive]=useState(false);
  const ref=useRef<Recognition|null>(null);
  const [whisper,setWhisper]=useState(false);
  useEffect(()=>{const ctrl=new AbortController();fetch("/api/capabilities",{signal:ctrl.signal}).then(r=>r.json()).then(r=>setWhisper(r.whisper_configured===true)).catch(()=>{});return()=>ctrl.abort();},[]);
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
  if(whisper)return <WhisperVoice t={t} onText={onText}/>;
  return <><button type="button" onClick={start}>{active?t("Stop listening","सुनना बंद करें"):t("Voice search","बोलकर खोजें")}</button>{message&&<small role="status">{message}</small>}</>;
}

function WhisperVoice({t,onText}:{t:T;onText:(s:string)=>void}){
  const [open,setOpen]=useState(false),[recording,setRecording]=useState(false),[busy,setBusy]=useState(false);
  const [asking,setAsking]=useState(false),micRequest=useRef<symbol|null>(null);
  const [clip,setClip]=useState<Blob|null>(null),[transcript,setTranscript]=useState<string|null>(null),[message,setMessage]=useState("");
  const recorder=useRef<MediaRecorder|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),alive=useRef(true);
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;micRequest.current=null;clearTimeout(timer.current);pending.current?.abort();
    if(recorder.current?.state==="recording")recorder.current.stop();};},[]);
  function select(blob:Blob|null){setClip(blob);setTranscript(null);setMessage("");}
  async function record(){
    if(recording){recorder.current?.stop();return;}
    if(micRequest.current)return;
    const request=Symbol();micRequest.current=request;setAsking(true);
    let stream:MediaStream|undefined;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!alive.current||micRequest.current!==request){stream.getTracks().forEach(track=>track.stop());return;}
      const mic=new MediaRecorder(stream),chunks:Blob[]=[];
      recorder.current=mic;mic.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      mic.onstop=()=>{clearTimeout(timer.current);stream?.getTracks().forEach(track=>track.stop());
        if(alive.current){setRecording(false);select(new Blob(chunks,{type:mic.mimeType}));}};
      mic.start();select(null);setRecording(true);timer.current=setTimeout(()=>{if(mic.state==="recording")mic.stop();},19500);
    }catch{stream?.getTracks().forEach(track=>track.stop());if(alive.current&&micRequest.current===request)setMessage(t("Microphone unavailable. Choose an audio file or type the name.","माइक उपलब्ध नहीं है। ऑडियो फ़ाइल चुनें या नाम लिखें।"));}
    finally{if(micRequest.current===request){micRequest.current=null;if(alive.current)setAsking(false);}}
  }
  async function read(){
    if(!clip)return;
    const ctrl=new AbortController();pending.current=ctrl;setBusy(true);setMessage("");setTranscript(null);
    try{const response=await fetch("/api/voice/transcribe?language="+t("en","hi"),{method:"POST",body:await wavClip(clip),signal:ctrl.signal});
      if(!response.ok)throw Error(String(response.status));const result=await response.json();if(alive.current)setTranscript(result.text);
    }catch{if(alive.current)setMessage(t("Could not transcribe this clip. Use clear speech up to 20 seconds, retry, or type.","रिकॉर्डिंग नहीं पढ़ी गई। 20 सेकंड तक साफ़ बोलें, फिर कोशिश करें या टाइप करें।"));}
    finally{if(alive.current)setBusy(false);}
  }
  function toggle(){
    if(open){micRequest.current=null;setAsking(false);}
    setOpen(!open);
  }
  return <div className="whisperVoice"><button type="button" aria-expanded={open} onClick={toggle} disabled={recording||busy}>{t("Voice search","बोलकर खोजें")}</button>
    {open&&<div className="stack"><p>{t("Record or choose a clip up to 20 seconds. Whisper reads it on the DawaGhar server. Review the names before searching.","20 सेकंड तक बोलें या रिकॉर्डिंग चुनें। दवाघर सर्वर पर व्हिस्पर आवाज़ पढ़ता है। खोजने से पहले नाम जाँचें।")}</p>
      <button type="button" onClick={record} disabled={busy||asking}>{asking?t("Waiting for microphone permission…","माइक की अनुमति की प्रतीक्षा…"):recording?t("Stop recording","रिकॉर्डिंग रोकें"):t("Record my voice","मेरी आवाज़ रिकॉर्ड करें")}</button>
      <label>{t("Choose an audio file","ऑडियो फ़ाइल चुनें")}<input type="file" accept="audio/*" disabled={asking||recording||busy} onChange={e=>select(e.target.files?.[0]||null)}/></label>
      <button type="button" disabled={!clip||asking||busy||recording} onClick={read}>{busy?t("Transcribing…","आवाज़ पढ़ रहे हैं…"):t("Transcribe with Whisper","व्हिस्पर से आवाज़ पढ़ें")}</button>
      {transcript!==null&&<><label>{t("Review what you said","बोले हुए नाम जाँचें")}<textarea value={transcript} onChange={e=>setTranscript(e.target.value)}/></label>
        <button type="button" disabled={!transcript.trim()||asking||recording||busy} onClick={()=>{onText(transcript.trim());toggle();}}>{t("Use these words","इन शब्दों से खोजें")}</button></>}
      {message&&<p role="status">{message}</p>}</div>}</div>;
}
export function Speak({text,t}:{text:string;t:T}){
  if(!("speechSynthesis" in window))return null;
  return <button type="button" onClick={()=>{speechSynthesis.cancel();const s=new SpeechSynthesisUtterance(text);s.lang=t("en-IN","hi-IN");speechSynthesis.speak(s);}}>{t("Listen","सुनें")}</button>;
}
