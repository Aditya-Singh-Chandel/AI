import {useEffect,useState} from "react";
import {identity,json,money,type Product,type T} from "./common";
import type {CatalogueGeneric} from "./pickup-options";

type Ingredient={salt:string;amount:string;unit:string};
type Match={kind:string;score:number;out_of:number;components:Ingredient[]};
type Offer={product:Product;price:number;units:number;shop:string;pin:string;phone:string|null;cheaper:boolean;observed:number};
type Detail={components:Ingredient[];composition:string;composition_source:string|null;matched:boolean;pharmacist_review:boolean;
  exact_match:Match|null;packs:Product[];brands:Product[];related:(Match&{product:Product;offer:Offer|null})[];
  edl:{row:number;name:string;form:string;strength:string;exact:boolean}[];local_offers:Offer[];
  reference_mrp:number|null;reference_units:number|null;generic_reference:CatalogueGeneric|null;price_source:string|null;as_of:string};
const packPrice=(p:Product)=>p.mrp!=null&&p.mrp>0?money(p.mrp)+" / "+p.pack:p.pack;

export function MedicineOptions({p,pin,t,choose,compareGeneric}:{p:Product;pin:string;t:T;choose?:(p:Product)=>void;compareGeneric?:(units:number|null)=>void}){
  const key=identity(p);
  const [result,setResult]=useState<Detail|null>(null),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setResult(null);setFailed(false);
    json<Detail>("/citizen-api/alternatives?"+new URLSearchParams({key,pin}),{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult(data);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[key,pin,retry]);
  if(!result)return <p role="status">{failed?t("Ingredient comparison could not load.","घटकों की तुलना लोड नहीं हुई।"):t("Checking ingredients and release…","घटक और रिलीज़ की जाँच…")}
    {failed&&<button onClick={()=>setRetry(r=>r+1)}>{t("Retry","फिर प्रयास करें")}</button>}</p>;
  const d=result, exact=[...d.packs,...d.brands];
  const format=(items:Ingredient[])=>items.map(c=>c.salt+" "+c.amount+" "+c.unit).join(" + ");
  const relatedLabels:Record<string,string>={
    salt_label:t("Same listed active ingredients and strengths · confirm the salt wording on the pack","सक्रिय घटक और शक्ति समान · पैक पर लिखे सॉल्ट की पुष्टि करें"),
    different_strength:t("Same salts, different strength","सॉल्ट समान, शक्ति अलग"),
    strength_and_salt_label:t("Strength and salt wording differ","शक्ति और सॉल्ट का विवरण अलग"),
    partial:t("Some ingredients overlap · combination differs","कुछ घटक समान · संयोजन अलग")
  };
  function card(item:Product){
    return <li key={identity(item)}><strong>{item.name}</strong><small>{item.code?"PMBI #"+item.code+" · ":""}{packPrice(item)}</small>
      {choose&&!d.pharmacist_review&&<button type="button" onClick={()=>choose(item)}>{t("View this pack","यह पैक देखें")}</button>}</li>;
  }
  const firstSalt=d.edl[0]?.name||d.components[0]?.salt||"";
  const pmMatches=d.related.filter(x=>x.kind==="salt_label");
  const other=d.related.filter(x=>x.kind!=="salt_label");
  function location(offer:Offer|null){
    return offer&&<small>{t("Reported for this pack","इस पैक की दुकान रिपोर्ट")} · {offer.shop} · {offer.pin} · {money(offer.price)} / {offer.units}
      {offer.phone&&<> · <a href={"tel:"+offer.phone}>{t("Call pharmacy","दुकान को फ़ोन करें")}</a></>}</small>;
  }
  return <section className="compositionPanel" aria-label={t("Ingredient comparison","घटकों की तुलना")}>
    <h3>{d.matched?t("Active ingredients in this pack","इस पैक के सक्रिय घटक"):t("Ingredients listed in the source","स्रोत में दर्ज घटक")}</h3>
    <p className="saltLine">{d.components.length?format(d.components):d.composition}</p>
    {d.composition_source&&<a href={d.composition_source} target="_blank" rel="noreferrer">{t("Verified formulation · NPPA","सत्यापित संयोजन · एनपीपीए")} ↗</a>}
    {d.pharmacist_review&&<p className="emptyNotice">{t("Pharmacist review required before any brand or formulation change.","ब्रांड या रूप बदलने से पहले फार्मासिस्ट की जाँच आवश्यक है।")}</p>}
    {!d.matched&&<p>{t("The available record is insufficient to verify a complete ingredient, strength and release match. Show the printed composition to a pharmacist.","पूरे संयोजन, शक्ति और रिलीज़ के मिलान के लिए रिकॉर्ड अधूरा है। पैक पर लिखा संयोजन फार्मासिस्ट को दिखाएँ।")}</p>}
    {d.generic_reference&&(!d.pharmacist_review||d.generic_reference.code===key)&&<div className="genericPrice">
      <strong>{t("Lowest published Jan Aushadhi cost","जन औषधि की न्यूनतम प्रकाशित कीमत")} · {money(d.generic_reference.amount)}</strong>
      <p>{d.reference_units?d.reference_units+" "+t("units requested","इकाइयाँ चाहिए"):t("One original pack","एक मूल पैक")} · {d.generic_reference.packs} × {money(d.generic_reference.price)} / {d.generic_reference.pack}</p>
      <p>{d.generic_reference.name} · #{d.generic_reference.code}. {t("Confirm stock with the pharmacy.","स्टॉक की पुष्टि दुकान से करें।")}</p>
      {compareGeneric&&<button onClick={()=>compareGeneric(d.reference_units)}>{t("Compare generic prices and travel","जेनेरिक कीमत और यात्रा खर्च देखें")} →</button>}</div>}
    {d.matched&&<><h3>{t("Generic and brand options","जेनेरिक और ब्रांड विकल्प")}</h3>
      {exact.length>0?<><p>{t("Catalogue match","सूची मिलान")} <b>5/5</b> · {t("Salts, strengths, units, form and listed release agree.","सॉल्ट, शक्ति, इकाई, रूप और सूची में दर्ज रिलीज़ समान हैं।")}</p>
        <ul className="optionList">{exact.slice(0,3).map(card)}</ul></>:<p>{t("No other exact pack found in this catalogue.","इस सूची में कोई दूसरा सटीक पैक नहीं मिला।")}</p>}
      {exact.length>3&&<details><summary>{t("Other matching Indian listings","अन्य समान भारतीय प्रविष्टियाँ")} ({exact.length-3})</summary><ul className="optionList">{exact.slice(3).map(card)}</ul></details>}
      {pmMatches.map(x=><div className="optionNote" key={identity(x.product)}><b>{x.product.code?t("Jan Aushadhi pack to ask about","पूछताछ के लिए जन औषधि पैक")+" #"+x.product.code:t("Brand to ask about","ब्रांड के बारे में पूछें")}</b>
        <p>{x.product.name} · {packPrice(x.product)}</p><small>{x.score}/5 · {relatedLabels[x.kind]}</small>
        {d.reference_mrp&&d.reference_units&&x.product.mrp&&x.product.units_per_pack&&
          x.product.mrp*d.reference_units<d.reference_mrp*x.product.units_per_pack&&<small>{t("Lower published price per unit","प्रकाशित प्रति इकाई कीमत कम")} · {money(x.product.mrp/x.product.units_per_pack)} / {t("unit","इकाई")}</small>}
        {location(x.offer)}</div>)}
      {d.reference_mrp!=null&&d.price_source&&<p>{t("Published brand MRP","प्रकाशित ब्रांड एमआरपी")} {money(d.reference_mrp)} / {p.pack} · {d.as_of} <a href={d.price_source} target="_blank" rel="noreferrer">{t("Price listing","मूल्य सूची")} ↗</a></p>}
      <details><summary>{t("Compare generic and brand options","जेनेरिक और ब्रांड विकल्प देखें")}</summary>
        <p>{t("The score counts matching catalogue fields. Ask the pharmacist to verify the pack and prescription before switching.","अंक सूची के मिलते विवरण गिनते हैं। दवा बदलने से पहले फार्मासिस्ट से पैक और पर्चा मिलवाएँ।")}</p>
        {other.length>0&&<><h4>{t("Different strengths or combinations for pharmacist review","फार्मासिस्ट से पूछने के लिए अलग शक्ति या संयोजन")}</h4>
          <p>{t("Keep the prescribed strength and quantity until your pharmacist or prescriber reviews any change.","बदलाव की समीक्षा होने तक पर्चे पर लिखी शक्ति और मात्रा ही रखें।")}</p>
          <ul className="optionList">{other.map(x=><li key={identity(x.product)}><strong>{x.product.name}</strong><small>{x.score}/{x.out_of} · {relatedLabels[x.kind]}</small><small>{format(x.components)} · {x.product.code?"PMBI #"+x.product.code+" · ":""}{packPrice(x.product)}</small>{location(x.offer)}</li>)}</ul></>}
      </details></>}
    {pin&&<><h4>{t("Local pack prices","स्थानीय पैक की कीमतें")} · {pin}</h4>
      {d.local_offers.length?<ul className="optionList">{d.local_offers.map(o=><li key={identity(o.product)}><strong>{o.product.name}</strong>
        <span>{money(o.price)} / {o.units} · {o.shop} · {o.pin}{o.cheaper&&" · "+t("Lower price per unit","प्रति इकाई कम कीमत")}</span>
        <small>{new Date(o.observed*1000).toLocaleString()}{o.phone&&<> · <a href={"tel:"+o.phone}>{t("Call pharmacy","दुकान को फ़ोन करें")}</a></>}</small></li>)}</ul>:
        <p>{t("No current pack price reported for an exact match near this PIN.","इस पिन के पास सटीक मिलान का ताज़ा पैक मूल्य दर्ज नहीं है।")}</p>}</>}
    <details><summary>{t("Government schemes for these ingredients","इन घटकों के लिए सरकारी योजनाएँ")}</summary>
      {(p.code||d.packs.length>0||pmMatches.length>0)&&<p><b>PMBJP</b> · {t("Ask a Jan Aushadhi centre about the listed pack and its published MRP.","सूचीबद्ध पैक और प्रकाशित एमआरपी के बारे में जन औषधि केंद्र से पूछें।")} <a href={"/directory"+(pin?"?pin="+pin:"")}>{t("Find a centre","केंद्र खोजें")}</a></p>}
      {d.edl.length>0?<><b>{t("UP NHM free-drug list","यूपी एनएचएम निःशुल्क दवा सूची")}</b><ul>{d.edl.map(row=><li key={row.row}>{row.name} · {row.strength} · {row.form} · {row.exact?t("Exact listed presentation","सूची में सही रूप"):t("Ingredient listed; check the prescribed combination","घटक सूची में है · पर्चे का संयोजन जाँचें")}</li>)}</ul>
        <p>{t("Ask the public facility pharmacy to check its supply.","स्थानीय सरकारी संस्थान के दवा काउंटर से स्टॉक पूछें।")}</p></>:<p>{t("No ingredient entry verified in the UP list for this pack.","इस पैक के घटक की यूपी सूची में पुष्टि नहीं हुई।")}</p>}
      <a href={"/programmes"+(firstSalt?"?ingredient="+encodeURIComponent(firstSalt):"")}>{t("Check scheme eligibility and documents","योजना पात्रता और कागज़ात देखें")}</a></details>
  </section>;
}
