/* Authenticated shelf review and pharmacy inbox. Photos are read only after an operator action. */
let closePartnerInbox = () => {};
function mountPartnerTools({token,tr,request,notice,revision,refresh}) {
  closePartnerInbox();
  const section=document.createElement("section");
  section.className="panel stack";
  $("content").append(section);
  function node(tag,parent,label){
    const el=document.createElement(tag);
    if(label!==undefined)el.textContent=label;
    parent.append(el);
    return el;
  }
  function action(parent,label,fn){
    const b=node("button",parent,label);
    b.type="button";
    b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){notice(e.message||tr("Try again.","फिर प्रयास करें।"));}finally{b.disabled=false;}};
    return b;
  }
  node("h2",section,tr("Photograph a shelf count","शेल्फ स्टॉक की तस्वीर पढ़ें"));
  node("p",section,tr("Use a shelf count showing the exact product, units per pack, packs on shelf and price per pack. You can also upload a CSV with this header.","सही दवा, प्रति पैक इकाइयाँ, उपलब्ध पैक और प्रति पैक कीमत वाला स्टॉक रजिस्टर लें। इस शीर्षक वाली CSV भी अपलोड कर सकते हैं।"));
  const header="code,tablets_per_pack,packs_available,pack_price_inr";
  node("code",section,header);
  const sourceLabel=node("label",section,tr("Document type","दस्तावेज़ का प्रकार"));
  const source=node("select",sourceLabel);
  source.add(new Option(tr("Shelf count or stock register","शेल्फ गिनती या स्टॉक रजिस्टर"),"shelf"));
  source.add(new Option(tr("Purchase invoice · count stock on hand","खरीद बिल · वर्तमान स्टॉक गिनें"),"invoice"));
  const file=node("input",section);file.type="file";file.accept="image/*";
  const photo=node("img",section);photo.style.maxWidth="100%";photo.hidden=true;photo.alt=tr("Original shelf card","मूल स्टॉक कार्ड");
  const editor=node("div",section), reader=node("div",section);
  let url="", baseRevision, generation=0, rows=[];
  file.onchange=()=>{
    generation++;editor.replaceChildren();rows=[];photo.hidden=true;
    if(url)URL.revokeObjectURL(url);
    if(file.files[0]){url=URL.createObjectURL(file.files[0]);photo.src=url;photo.hidden=false;baseRevision=revision();}
  };
  function field(parent,label,type,value=""){
    const wrap=node("label",parent,label),input=node("input",wrap);
    input.type=type;input.value=value;input.required=true;return input;
  }
  source.onchange=()=>{file.onchange();if(source.value==="invoice")notice(tr("Count the packs physically available before publishing an invoice row.","बिल की पंक्ति प्रकाशित करने से पहले उपलब्ध पैक खुद गिनें।"));};
  const catalogue=fetch("/citizen-api/packs").then(r=>r.json()).then(r=>r.products).catch(()=>[]);
  function addRow(raw,level,box,fields={}){
    const article=node("article",editor);article.className="store stack";
    node("strong",article,raw);
    const canvas=node("canvas",article);canvas.style.maxWidth="100%";canvas.width=640;canvas.height=150;
    const top=field(article,tr("Preview from %","पूर्वावलोकन शुरू %"),"range",String(box?box[0]/10:0));
    const bottom=field(article,tr("Preview to %","पूर्वावलोकन अंत %"),"range",String(box?box[2]/10:100));
    function crop(){
      const a=Number(top.value)/100,b=Number(bottom.value)/100;
      const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);
      if(photo.naturalWidth&&b>a){
        const h=photo.naturalHeight*(b-a);
        canvas.height=Math.max(1,Math.round(640*h/photo.naturalWidth));
        ctx.drawImage(photo,0,a*photo.naturalHeight,photo.naturalWidth,h,0,0,640,canvas.height);
      }
    }
    top.oninput=bottom.oninput=crop;crop();
    const cells=raw.match(/^\s*(?:#|code\s*)?(\d+|in:\d+)\s*[,|\s]\s*(\d+)\s*[,|\s]\s*(\d+)\s*[,|\s]\s*(?:₹|Rs\.?)?\s*(\d+(?:\.\d{1,2})?)\s*$/i);
    const named=raw.match(/^(.+?)\s*[,|\s]\s*(\d+)\s*[,|\s]\s*(\d+)\s*[,|\s]\s*(?:₹|Rs\.?)?\s*(\d+(?:\.\d{1,2})?)\s*$/i);
    const parsed=cells||named;
    const values=[fields.product||parsed?.[1]||"",fields.pack||parsed?.[2]||"",fields.packs||parsed?.[3]||"",fields.price||parsed?.[4]||""];
    if(source.value==="invoice"){values[2]="";values[3]="";}
    const uncertain=level==="low"||raw.includes("?");
    const search=field(article,tr("Find printed product or code","लिखा उत्पाद या कोड खोजें"),"search",values[0]);
    search.required=false;
    const choices=node("select",article);choices.setAttribute("aria-label",tr("Matching catalogue packs","मिलते सूची पैक"));
    const digits=/^(?:in:)?\d+$/;
    if(!digits.test(values[0]))values[0]="";
    const controls=[tr("Exact PMBI code or in: reference","सटीक पीएमबीआई कोड या in: संदर्भ"),tr("Units per pack","प्रति पैक इकाइयाँ"),tr("Available packs","उपलब्ध पैक"),tr("Rupees per pack","प्रति पैक रुपये")].map((title,i)=>field(article,title,i?"number":"text",uncertain||values[i].includes("?")?"":values[i]));
    let lookup=0;
    async function find(){
      const seq=++lookup,term=search.value.trim().toLowerCase();
      choices.replaceChildren(new Option(tr("Select exact pack","सटीक पैक चुनें"),""));
      if(!term)return;
      const all=await catalogue;
      if(seq!==lookup)return;
      for(const p of all.filter(p=>p.code===term||term.split(/\s+/).every(w=>p.name.toLowerCase().includes(w))).slice(0,18))
        choices.add(new Option(p.name+" · "+p.pack+" · #"+p.code,p.code));
      try{
        const r=await fetch("/citizen-api/references?"+new URLSearchParams({q:term}));if(!r.ok)return;
        const data=await r.json();if(seq!==lookup)return;
        for(const p of data.matches.filter(p=>p.reference.startsWith("in:")&&!p.retired))choices.add(new Option(p.name+" · "+p.composition+" · "+p.pack,p.reference));
      }catch{ /* The exact code can also be entered below. */ }
    }
    let timer;
    search.oninput=()=>{lookup++;clearTimeout(timer);timer=setTimeout(find,200);check.checked=false;};
    choices.onchange=()=>{controls[0].value=choices.value;check.checked=false;};
    void find();
    controls[0].pattern="([0-9]{1,8}|in:[0-9]{1,9})";
    controls[1].min="1";controls[1].max="9999";controls[2].min="0";controls[2].max="100000";controls[3].min=".01";controls[3].step=".01";
    const verified=node("label",article),check=node("input",verified);check.type="checkbox";
    verified.append(document.createTextNode(tr("I checked the code, release form, count and decimal price against this row.","मैंने इस पंक्ति से कोड, रिलीज़ रूप, मात्रा और दशमलव कीमत जाँची है।")));
    controls.forEach(input=>input.oninput=()=>{check.checked=false;});
    const row={controls,check};
    rows.push(row);
    action(article,tr("Exclude this row","यह पंक्ति हटाएँ"),()=>{rows=rows.filter(r=>r!==row);article.remove();});
  }
  async function extract(cloud){
    const f=file.files[0];if(!f||f.size>5000000)throw Error(tr("Choose an image under 5 MB.","5 MB से छोटी तस्वीर चुनें।"));
    const seq=++generation;
    file.disabled=true;
    try{
      const response=await fetch("/partner-api/read-card?cloud="+cloud,{method:"POST",headers:{"X-Partner":token},body:f});
      const data=await response.json();if(!response.ok)throw Error(data.detail||tr("Reader unavailable.","रीडर उपलब्ध नहीं है।"));
      if(seq!==generation)return;
      editor.replaceChildren();rows=[];
      await photo.decode();
      (data.lines||data.text.split(/\r?\n/).map(text=>({text}))).forEach(r=>addRow(r.text,r.confidence,r.box,r.fields));
      notice(tr("Review every row, then publish together.","हर पंक्ति जाँचें और फिर एक साथ प्रकाशित करें।"));
    }finally{file.disabled=false;}
  }
  action(reader,tr("Read locally","स्थानीय OCR"),()=>extract(false));
  action(reader,tr("Send this shelf card to Gemini","यह स्टॉक कार्ड Gemini को भेजें"),()=>extract(true));
  action(reader,tr("Add a row manually","एक पंक्ति स्वयं जोड़ें"),()=>{if(!rows.length)baseRevision=revision();addRow("", "low");});
  action(reader,tr("Publish checked rows together","जाँची पंक्तियाँ साथ प्रकाशित करें"),async()=>{
    if(!rows.length||rows.some(r=>!r.check.checked||r.controls.some(c=>!c.checkValidity())))throw Error(tr("Resolve all four fields and check each row first.","पहले सभी चार फ़ील्ड भरें और हर पंक्ति की पुष्टि करें।"));
    await request("inventory",{csv_text:[header,...rows.map(r=>r.controls.map(c=>c.value).join(","))].join("\n"), revision:baseRevision});
    await refresh();rows=[];editor.replaceChildren();file.value="";photo.hidden=true;generation++;if(url)URL.revokeObjectURL(url);
    notice(tr("Reviewed stock published.","जाँचा हुआ स्टॉक प्रकाशित हुआ।"));
  });
  const inbox=node("section",$("content"));inbox.className="panel stack";
  node("h2",inbox,tr("Citizen requests","नागरिक अनुरोध"));
  const tickets=node("div",inbox);
  let active=true, seen="", objectUrls=[],retry;
  const controller=new AbortController();
  function release(){objectUrls.forEach(URL.revokeObjectURL);objectUrls=[];}
  async function load(){
    const list=await request("inbox"),signature=JSON.stringify(list);
    if(!active||signature===seen)return;
    seen=signature;release();tickets.replaceChildren();
    if(!list.length)node("p",tickets,tr("No open requests.","कोई सक्रिय अनुरोध नहीं है।"));
    for(const r of list){
      const box=node("article",tickets);box.className="store stack";
      node("b",box,(r.medicine||tr("Cropped prescription line","पर्चे का चुना हिस्सा"))+(r.units?" × "+r.units+" "+(r.whole_packs?tr("packs","पैक"):tr("units","इकाइयाँ")):""));
      node("p",box,r.state+" · "+new Date(r.expires*1000).toLocaleTimeString()+(r.hold_code?" · "+r.hold_code:""));
      if(r.state!=="pending")continue;
      const reply=async data=>{await request("inbox/"+r.id,data);await load();};
      if(r.kind==="review"){
        const img=node("img",box);img.style.maxWidth="100%";img.alt=tr("Shared prescription crop","पर्चे का साझा हिस्सा");
        const response=await fetch("/partner-api/inbox/"+r.id+"/image",{headers:{"X-Partner":token},cache:"no-store"});
        if(response.ok&&active){const u=URL.createObjectURL(await response.blob());objectUrls.push(u);img.src=u;}
        const code=field(box,tr("Verified PMBI code or in: reference","जाँचा हुआ पीएमबीआई कोड या in: संदर्भ"),"text");
        action(box,tr("Return verified pack","जाँचा पैक भेजें"),()=>reply({available:true,key:code.value.trim()}));
        action(box,tr("Ask prescriber to clarify","डॉक्टर से स्पष्टीकरण लें"),()=>reply({available:false}));
      }else{
        action(box,tr("Available","उपलब्ध"),()=>reply({available:true}));
        if(r.offered_price!=null){
          const price=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(r.offered_price/100);
          action(box,tr("Confirm stock and pack price","स्टॉक और पैक की कीमत की पुष्टि करें")+" · "+price,
            ()=>reply({available:true,confirm_price:true}));
        }
        if(r.kind==="hold")action(box,tr("Set aside for 90 minutes","90 मिनट के लिए अलग रखें"),()=>reply({available:true,hold:true}));
        action(box,tr("Sold out","स्टॉक खत्म"),()=>reply({available:false}));
      }
    }
  }
  async function stream(){
    try{
      const r=await fetch("/partner-api/events",{headers:{"X-Partner":token},signal:controller.signal});
      if(!r.ok||!r.body)throw Error();
      const streamReader=r.body.getReader();
      while(active){const {done}=await streamReader.read();if(done)break;await load();}
    }catch{ /* The desk reconnects after an interruption. */ }
    if(active)retry=setTimeout(stream,5000);
  }
  void stream();
  closePartnerInbox=()=>{active=false;controller.abort();clearTimeout(retry);release();if(url)URL.revokeObjectURL(url);};
}
window.addEventListener("pagehide",()=>closePartnerInbox());
