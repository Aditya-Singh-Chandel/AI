// Page numbers are PDF viewer pages. Keys identify exact pilot presentations.
const EDL_SOURCES={
  state:"https://www.upmsc.in/TenderFiles/b86ea0f7-a351-4bff-8e50-63756103913d_QCTender.pdf",
  master:"https://nhm.up.gov.in/NUHM/Assets/site-files/gogl/uphc-uchc/EDL%20LIST%20.xlsx",
  levels:"https://nhsrcindia.org/sites/default/files/2021-03/Facility%20wise%20essential%20Medicine%2006%20July-16.pdf",
  assessment:"https://prc.mohfw.gov.in/fileDownload?fileName=Concurrent+Assessment+of+HWC+in+UP+PRC+Lucknow+Report+No.+FY+2019+20.pdf#page=92",
  directory:"https://lucknow.nic.in/state-government-department/"
};
const EDL_RECORDS={
  "Paracetamol 500 mg tablet":{state:["XI",68,"D010008"],master:565,levels:{SC:3,PHC:7,CHC:18,DH:32},shc:5},
  "Cetirizine 10 mg tablet":{state:["XII",71,"D030007"],master:167,levels:{SC:3,PHC:7,CHC:18,DH:32},shc:8},
  "Paracetamol 650 mg tablet":{levels:{SC:3,PHC:7,CHC:18,DH:32},shc:6},
  "Metformin 500 mg tablet":{master:471,levels:{PHC:14,CHC:27,DH:42}},
  "Amlodipine 5 mg tablet":{master:50,levels:{PHC:11,CHC:23,DH:39}}
};
function renderEdl(node,items,hi){
  const t=(a,b)=>hi?b:a;
  const levels={SC:t("Sub-centre","उपकेंद्र"),PHC:t("Primary health centre","प्राथमिक स्वास्थ्य केंद्र"),CHC:t("Community health centre","सामुदायिक स्वास्थ्य केंद्र"),DH:t("District hospital","ज़िला अस्पताल")};
  function element(tag,content){const e=document.createElement(tag);e.textContent=content;return e;}
  function link(url,label){const a=element("a",label+" ↗");a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;}
  node.className="panel stack";node.replaceChildren(element("h2",t("Public facility medicine lookup","सरकारी संस्थान में दवा खोजें")));
  node.append(element("p",t("Use these dated lists to decide where to ask. Confirm today's stock, dispensing conditions and price with the facility before travelling.","इन दिनांकित सूचियों से तय करें कि कहाँ पूछना है। जाने से पहले संस्थान से आज का स्टॉक, वितरण की शर्तें और कीमत जाँचें।")));
  const label=element("label",t("Facility level ","संस्थान का स्तर ")),select=document.createElement("select");
  for(const [value,title] of Object.entries(levels))select.add(new Option(title,value));
  select.value="PHC";label.append(select);node.append(label);
  const results=document.createElement("div");results.className="stack";node.append(results);
  function draw(){
    results.replaceChildren();
    for(const item of items){
      const presentation=item.name+" "+item.strength+" tablet",r=EDL_RECORDS[presentation];
      const block=document.createElement("article");block.className="store stack";
      block.append(element("h3",(hi?item.hi:item.name)+" "+item.strength+" · "+t("tablet","गोली")));
      if(r?.state){
        const [annex,page,code]=r.state;
        const classification=annex==="XI"?t("EDL annexure","ईडीएल परिशिष्ट"):t("Non-EDL annexure in this tender","इस निविदा का गैर-ईडीएल परिशिष्ट");
        block.append(link(EDL_SOURCES.state+"#page="+page,"UPMSCL 2026 · "+classification+" "+annex+" · "+code));
      }
      if(r?.master)block.append(link(EDL_SOURCES.master,t("UP master list · 2015 workbook · row ","यूपी मास्टर सूची · 2015 कार्यपुस्तिका · पंक्ति ")+r.master));
      const level=select.value,page=r?.levels[level];
      if(page)block.append(link(EDL_SOURCES.levels+"#page="+page,t("National facility guidance (2016)","राष्ट्रीय संस्थान मार्गदर्शन (2016)")+" · "+levels[level]+" · p. "+page));
      if(level==="SC"&&r?.shc)block.append(link(EDL_SOURCES.assessment,t("UP assessment 2019–20 · SHC-HWC annexure · item ","यूपी आकलन 2019–20 · उपकेंद्र परिशिष्ट · क्रमांक ")+r.shc));
      if(!page)block.append(element("p",t("No verified row for this exact presentation and facility level in the pilot snapshot.","पायलट स्रोतों में इस दवा के ठीक इसी रूप और संस्थान स्तर की सत्यापित पंक्ति नहीं मिली।")));
      if(page)block.append(element("p",t("Ask the facility pharmacy about this exact tablet and quantity. Local availability is unconfirmed.","संस्थान के दवा काउंटर पर इसी गोली और मात्रा के बारे में पूछें। स्थानीय उपलब्धता की पुष्टि बाकी है।")));
      results.append(block);
    }
    if(!items.length)results.append(element("p",t("Select a medicine to view its evidence.","प्रमाण देखने के लिए दवा चुनें।")));
    if(select.value==="CHC")results.append(link(EDL_SOURCES.directory,t("Lucknow directory · CHC Mal and CHC Sarojini Nagar","लखनऊ निर्देशिका · सीएचसी माल और सीएचसी सरोजनी नगर")));
    else results.append(link("https://lucknow.nic.in/health/",t("Lucknow district health directory","लखनऊ ज़िला स्वास्थ्य निर्देशिका")));
  }
  select.onchange=draw;draw();
  const details=element("details",""), summary=element("summary",t("Search the complete UP master drug list","यूपी की पूरी मास्टर दवा सूची खोजें"));
  const input=element("input",""),searchLabel=element("label",t("Ingredient or strength (English)","घटक या शक्ति (अंग्रेज़ी)")),rows=element("div","");
  searchLabel.append(input);details.append(summary,searchLabel,rows,link(EDL_SOURCES.master,t("Official workbook","सरकारी कार्यपुस्तिका")));node.append(details);
  let source;
  details.ontoggle=async()=>{if(!details.open||source)return;try{const r=await fetch("/up-edl.json");if(!r.ok)throw Error();source=await r.json();input.oninput();}catch{rows.textContent=t("Could not load the workbook.","कार्यपुस्तिका लोड नहीं हुई।");}};
  input.oninput=()=>{rows.replaceChildren();const q=input.value.toLowerCase().trim();if(!q||!source)return;
    for(const r of source.filter(r=>(r.name+" "+r.form+" "+r.strength).toLowerCase().includes(q)).slice(0,25))
      rows.append(element("p",r.name+" · "+r.form+" · "+r.strength+" (#"+r.row+")"));};
}
