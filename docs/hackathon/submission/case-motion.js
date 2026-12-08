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
  function route(p){
    let s=heading("TRIP COMPARISON   /   लखनऊ","What does the second stop cost?","वही पर्चा और वही मात्रा। पहली वापसी यात्रा का अनुमान ₹0।");
    function pathRow(y,xs,labels,descs,price,caption,color,start){
      let a=rect(30,y-56,1400,159,16,"#fffdf5","#c4d2bf");
      const prog=Math.max(0,Math.min(1,(p-start)/.60));
      for(let i=0;i<xs.length-1;i++)a+=track(xs[i],y,xs[i+1],y,prog*(xs.length-1)-i,color);
      for(let i=0;i<xs.length;i++){
        a+=circle(xs[i],y,11,"#f9f7e9")+circle(xs[i],y,7,color);
        a+=text(xs[i],y+41,labels[i],22,ink,650,"middle")+text(xs[i],y+70,descs[i],17,muted,500,"middle");
      }
      const z=prog*(xs.length-1),i=Math.min(xs.length-2,Math.floor(z)),cx=xs[i]+(xs[i+1]-xs[i])*(z-i);
      a+=circle(cx,y,17,color)+circle(cx,y,6,"#fff4cc");
      a+=text(1385,y+13,price,48,color,700,"end")+text(1385,y+54,caption,18,muted,550,"end");
      return a;
    }
    s+=pathRow(254,[140,493,865,1050],["Home","Gomti Care","Kendra","Home"],["घर","2 packs · ₹36","1 pack · ₹12","घर"],"₹60","₹48 + ₹12 fare",orange,0);
    s+=pathRow(427,[140,583,1050],["Home","Gomti Care","Home"],["घर","2 × ₹18 + ₹20","घर"],"₹56","₹4 left from ₹60",green,.17);
    return s;
  }
  function architecture(p,lane){
    let s=heading("TECHNICAL EXECUTION   /   डेटा प्रवाह",lane?"How the pharmacy reply reaches Meera":"How a medicine becomes a priced trip",lane?"जवाब दर्ज होने के बाद स्क्रीन नया हिसाब पढ़ती है।":"एआई पर्चा पढ़ता है। पुष्ट दवा की कीमत पूरे पैक और यात्रा से निकलती है।");
    const layers=[
      [["Citizen","हिन्दी • photo • voice"],["FastAPI + LangGraph","OCR or Whisper"],["Exact presentation","confirm all 5 fields"],["Trip quote","whole packs + fare"]],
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
  function pool(p){
    let s=heading("SCALABILITY   /   स्थानीय पूल परीक्षण","Sixteen clients share four database connections","PgBouncer transaction pooling   •   16/16 transactions completed");
    const ys=[237,303,369,435],colors=["#28775b","#b57436","#4e807e","#897d42"];
    ys.forEach((y,j)=>{
      for(let i=0;i<4;i++){
        const x=115+i*79,start=.035*(i+j);
        s+=rect(x-26,y-18,54,36,6,p>start?colors[j]:"#cfdbca")+text(x,y+7,String(j*4+i+1),16,"#fff8e8",700,"middle");
      }
      s+=track(400,y,615,337,Math.max(0,p*2.3-j*.13),colors[j],3);
      s+=track(838,337,1054,y,Math.max(0,p*2.2-.75-j*.13),colors[j],4);
      s+=rect(1064,y-22,269,45,8,p>.40+j*.08?colors[j]:"#c6d4c0")+text(1080,y+8,"Postgres backend "+(j+1),21,"#fff8eb",650);
    });
    s+=rect(613,277,223,118,13,ink)+text(724,327,"PgBouncer",29,"#fff8e8",650,"middle")+text(724,365,"pool size = 4",21,"#d9e6d3",500,"middle");
    s+=text(95,510,"16 concurrent pgbench clients",21,muted,550)+text(1058,510,"4 distinct pg_backend_pid() values",19,muted,550);
    return s;
  }
  function show(id,p,lane=0){
    if(!["trip","architecture","scale"].includes(id))return;
    let host=document.getElementById("motionPlate");
    if(!host){host=document.createElement("div");host.id="motionPlate";document.querySelector(".visual").append(host)}
    const markup=id==="trip"?route(p):id==="scale"?pool(p):architecture(p,lane);
    host.innerHTML='<svg xmlns="'+ns+'" viewBox="0 0 1466 550" role="img" aria-label="Animated '+id+' diagram" font-family="Segoe UI, Nirmala UI, sans-serif"><rect width="1466" height="550" rx="18" fill="'+paper+'"/>'+markup+'</svg>';
  }
  let frame=0;
  function clear(){cancelAnimationFrame(frame);document.getElementById("motionPlate")?.remove()}
  function play(){
    if(document.getElementById("motionPlate")){clear();return}
    const current=window.caseDemo.current,start=performance.now();
    const step=now=>{if(window.caseDemo.current!==current){clear();return}const t=(now-start)/4500;show(current,Math.min(1,current==="architecture"&&t>1?t-1:t),current==="architecture"&&t>1?1:0);if(t<(current==="architecture"?2:1))frame=requestAnimationFrame(step)};
    frame=requestAnimationFrame(step);
  }
  window.caseMotion={show,clear,play};
})();
