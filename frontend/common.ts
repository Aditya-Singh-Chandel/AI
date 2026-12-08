export type Product = {code:string|null;name:string;pack?:string;reference?:string;maker?:string;composition?:string;mrp?:number;retired?:boolean};
export type T = (en:string,hi:string)=>string;
export type DraftLine = {text:string;product?:Product;quantity?:string;whole?:boolean};
export const identity = (p:Product)=>p.reference||p.code||"";
export const money=(paise:number)=>"₹"+(paise/100).toLocaleString("en-IN",{maximumFractionDigits:2});
export function savePlan(lines:DraftLine[]){
  sessionStorage.setItem("dg.plan",JSON.stringify(lines));
}
export function readPlan():DraftLine[]{
  try{return JSON.parse(sessionStorage.getItem("dg.plan")||"[]");}catch{return [];}
}
export async function json<T>(url:string,init:RequestInit={}):Promise<T>{
  const response=await fetch(url,init);
  if(!response.ok){
    const body=await response.json().catch(()=>({}));
    throw new Error(typeof body.detail==="string"?body.detail:"HTTP "+response.status);
  }
  return response.json();
}
export function post<T>(url:string,data:unknown,headers:Record<string,string>={}){
  return json<T>(url,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(data)});
}
export function splitSearch(text:string){
  const separated=text.replace(/,/g,(_,i)=>/\d/.test(text[i-1]||"")&&/\d/.test(text[i+1]||"")?",":"\n");
  return separated.split(/[\n;।]|\s+(?:next medicine|अगली दवा)\s+/i).map(s=>s.trim()).filter(Boolean);
}
export function stripDirections(text:string){
  return text.replace(/\b(?:BD|TDS|HS|SOS|AC|PC)\b/gi," ").replace(/\s+(?:OD|o\.d\.)\s*$/i,"")
    .replace(/\bqty\.?\s*[:=]?\s*\d+\b/gi,"").replace(/\s+/g," ").trim();
}
