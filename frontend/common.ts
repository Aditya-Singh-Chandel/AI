export type Product = {code:string|null;name:string;pack?:string;units_per_pack?:number|null;reference?:string;maker?:string;composition?:string;composition_source?:string;mrp?:number|null;retired?:boolean};
export type T = (en:string,hi:string)=>string;
export type DraftLine = {text:string;product?:Product;quantity?:string;whole?:boolean};
export const identity = (p:Product)=>p.reference||p.code||"";
export function medicineKey(p:Product){
  return p.reference??(p.code?"pack:"+p.code:"name:"+p.name.trim().toLowerCase());
}
function isProduct(value:unknown):value is Product{
  return typeof value==="object"&&value!==null&&"name" in value&&typeof value.name==="string"
    &&"code" in value&&(value.code===null||typeof value.code==="string")
    &&(!("reference" in value)||value.reference==null||typeof value.reference==="string");
}
export const visitKey="dawaghar.visitMedicines";
export function visitMedicines():Product[]{
  try{
    const stored=JSON.parse(sessionStorage.getItem(visitKey)??"[]");
    return Array.isArray(stored)?stored.filter(isProduct):[];
  }catch{return [];}
}
export const money=(paise:number)=>"₹"+(paise/100).toLocaleString("en-IN",{maximumFractionDigits:2});
export function savePlan(lines:DraftLine[]){
  sessionStorage.setItem("dg.plan",JSON.stringify(lines));
}
export function readPlan():DraftLine[]{
  try{
    const saved=JSON.parse(sessionStorage.getItem("dg.plan")||"[]");
    if(!Array.isArray(saved))return [];
    return saved.filter(line=>line&&typeof line.text==="string").map(line=>({
      text:line.text, product:isProduct(line.product)?line.product:undefined,
      quantity:typeof line.quantity==="string"||typeof line.quantity==="number"?String(line.quantity):undefined,
      whole:line.whole===true
    }));
  }catch{return [];}
}
export class HttpError extends Error {
  constructor(readonly status:number, message:string){super(message);}
}
export async function json<T>(url:string,init:RequestInit={}):Promise<T>{
  const response=await fetch(url,init);
  if(!response.ok){
    const body=await response.json().catch(()=>({}));
    throw new HttpError(response.status,typeof body.detail==="string"?body.detail:"HTTP "+response.status);
  }
  return response.json();
}
export function post<T>(url:string,data:unknown,headers:Record<string,string>={}){
  return json<T>(url,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(data)});
}
export function splitSearch(text:string){
  const separated=text.replace(/,/g,(_,i)=>/\p{Nd}/u.test(text[i-1]||"")&&/\p{Nd}/u.test(text[i+1]||"")?",":"\n");
  return separated.split(/[\n;।]|\s+(?:next medicine|अगली दवा)\s+/i).map(s=>s.trim()).filter(Boolean);
}
export function stripDirections(text:string){
  return text.replace(/\b(?:BD|TDS|HS|SOS|AC|PC)\b/gi," ").replace(/\s+(?:OD|o\.d\.)\s*$/i,"")
    .replace(/\bqty\.?\s*[:=]?\s*\d+\b/gi,"").replace(/\s+/g," ").trim();
}
