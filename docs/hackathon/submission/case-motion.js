"use strict";
// Draw the route, event sequence and pool allocation at any point in their explanation.
(() => {
  const ns="http://www.w3.org/2000/svg";
  const green="#225945",ink="#173e35",muted="#4c6a5b",orange="#ac692e",paper="#f5f3e8";
  function text(x,y,s,size=23,color=ink,weight=500,anchor="start"){
    return '<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" font-weight="'+weight+'" text-anchor="'+anchor+'">'+s+'</text>';
  }
  function rect(x,y,w,h,r,fill,stroke="none"){
    return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="2"/>';
  }
  function circle(x,y,r,fill){return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>'}
  function track(x1,y1,x2,y2,t,color=green,width=5){
    const part=Math.max(0,Math.min(1,t));
    return '<path d="M'+x1+' '+y1+' L'+x2+' '+y2+'" fill="none" stroke="#c7d4be" stroke-width="'+width+'" stroke-linecap="round"/>'+
      '<path d="M'+x1+' '+y1+' L'+(x1+(x2-x1)*part)+' '+(y1+(y2-y1)*part)+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round"/>';
  }
  function heading(mark,title,hi){
    return text(35,34,mark,17,orange,700)+text(35,99,title,49,ink,650)+text(36,143,hi,27,muted,500);
  }
  function route(p) {
    let s = heading("CONFIRMED PRICES   /   पूरी खरीद", "What comes out of Meera’s pocket?", "दवा की पूरी मात्रा और आने-जाने के खर्च से अंतिम विकल्प चुनें।");
    function bar(y, label, meds, fare, shade) {
      const x = 315, unit = 13;
      const medicineProgress = Math.min(1, p * 1.7);
      const fareProgress = Math.max(0, Math.min(1, (p - .42) * 2.5));
      let row = text(35,y+32,label,25,ink,650);
      row += rect(x,y,800,49,5,"#e1e8d9");
      row += rect(x,y,Math.max(.1,meds*unit*medicineProgress),49,5,shade);
      if (fare) row += rect(x+meds*unit,y,Math.max(.1,fare*unit*fareProgress),49,3,"#bd8747");
      row += text(x,y+84,"₹"+meds+" medicine   +   ₹"+fare+" extra fare",22,muted);
      row += text(1360,y+39,"₹"+(meds+fare),42,ink,700,"end");
      return row;
    }
    s += bar(223,"Two shops / दो दुकानें",48,12,"#508268");
    s += bar(378,"One shop / एक दुकान",56,0,"#245f46");
    return s;
  }
  function architecture(p,lane){
    let s=heading("TECHNICAL EXECUTION   /   डेटा प्रवाह",lane?"How the pharmacy reply reaches Meera":"How a prescription becomes a price",lane?"जवाब दर्ज होने के बाद स्क्रीन नया हिसाब पढ़ती है।":"एआई पर्चा पढ़ता है। पुष्ट दवा की कीमत पूरे पैक और यात्रा से निकलती है।");
    const layers=[
      [["Citizen","हिन्दी • photo • voice"],["FastAPI + LangGraph","OCR or Whisper"],["Exact presentation","salts • strength • form"],["Trip quote","rank whole-pack cost"]],
      [["Pharmacy button","available / sold out"],["Signed webhook","verify shop & ticket"],["PostgreSQL","commit stock report"],["Redis → SSE","refresh citizen quote"]]
    ];
    [0,1].forEach(r=>{
      const y=208+r*143,active=r===lane;
      s+=text(35,y-13,r?"02   STOCK REPLY  /  जवाब":"01   DISCOVERY  /  खोज",17,active?orange:muted,650);
      layers[r].forEach(([a,b],i)=>{
        const x=35+i*362;
        if(i<3)s+=track(x+294,y+44,x+358,y+44,active?p*4-i:0,green,4);
        const pulse=active&&p*4>=i;
        s+=rect(x,y,294,90,10,pulse?"#174e3d":"#e6edde",pulse?"#174e3d":"#becdb8");
        s+=text(x+16,y+36,a,24,pulse?"#fff9eb":ink,650)+text(x+16,y+68,b,19,pulse?"#dfebd3":muted);
      });
    });
    s+=text(35,499,"PMBI + UP EDL   •   pgvector guide passages   •   local PII text masking   •   OSRM return routes",21,muted,550);
    return s;
  }
  function scale(p, lane) {
    const rows = lane ? [
      ["START WITH A DURABLE JOB  /  पहले कतार", ["Stock + outbox","Retry worker","Delivery / alert"]],
      ["WHEN SERVICES NEED REPLAY  /  अलग रीडर", ["Stock event","Keyed Kafka log","Quote + district groups"]]
    ] : [
      ["PILOT IN ONE CATCHMENT  /  एक इलाक़ा", ["Opt-in pharmacies","Review packs + prices","Check actual pickup"]],
      ["OPERATE IT SAFELY  /  रोज़ का काम", ["Verify each reply","Retry + reconcile","Audit price + consent"]]
    ];
    let s = heading("PRODUCTION PATH   /   पायलट से ज़िले तक",
      lane ? "Choose the event system for the workload" : "What has to work before a wider rollout?",
      lane ? "पहले कतार का विलंब और दोबारा पढ़ने की ज़रूरत मापें।" : "पहले परिवार को सही दवा और सही दाम पर पूरी खरीद मिलनी चाहिए।");
    rows.forEach(([label,nodes],r) => {
      const y = 222 + r*136;
      s += text(38,y-17,label,18,orange,700);
      nodes.forEach((name,k) => {
        const x=38+k*474, active=p*3.5>=k+r*.35;
        s+=rect(x,y,391,68,8,active?"#205c46":"#e4ecde");
        s+=text(x+20,y+43,name,24,active?"#fffaf0":muted,600);
        if(k<2) s+=track(x+397,y+34,x+466,y+34,p*3.4-k-r*.35,green,5);
      });
    });
    s+=text(38,510,lane ? "Local replay: 4 records, 3 changes per reader, 0 additional effects after replay."
      : "Pilot measures: complete pickups  •  quoted vs paid  •  cost per fulfilled prescription",21,muted,550);
    return s;
  }
  function show(id,p,lane=0){
    if(!["trip","architecture","scale"].includes(id))return;
    let host=document.getElementById("motionPlate");
    if(!host){host=document.createElement("div");host.id="motionPlate";document.querySelector(".visual").append(host)}
    const markup=id==="trip"?route(p):id==="scale"?scale(p,lane):architecture(p,lane);
    host.innerHTML='<svg xmlns="'+ns+'" viewBox="0 0 1466 550" role="img" aria-label="Animated '+id+' diagram" font-family="Segoe UI, Nirmala UI, sans-serif"><rect width="1466" height="550" rx="18" fill="'+paper+'"/>'+markup+'</svg>';
  }
  let frame=0;
  function clear(){cancelAnimationFrame(frame);document.getElementById("motionPlate")?.remove()}
  function play(){
    if(document.getElementById("motionPlate")){clear();return}
    const current=window.caseDemo.current,start=performance.now();
    const step=now=>{if(window.caseDemo.current!==current){clear();return}const t=(now-start)/4500;show(current,Math.min(1,["architecture","scale"].includes(current)&&t>1?t-1:t),["architecture","scale"].includes(current)&&t>1?1:0);if(t<(["architecture","scale"].includes(current)?2:1))frame=requestAnimationFrame(step)};
    frame=requestAnimationFrame(step);
  }
  window.caseMotion={show,clear,play};
})();
