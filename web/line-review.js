// One temporary handwriting request per isolated citizen room.
let lineReviewVersion=0, lineReviewKey="", lineImageUrl="", lineExpiryTimer;
function clearLinePreview(){
  if(lineImageUrl)URL.revokeObjectURL(lineImageUrl);
  lineImageUrl="";
}
async function shareLineImage(file,top,bottom,id){
  const bitmap=await createImageBitmap(file);
  let blob;
  try{
    const start=Math.floor(bitmap.height*top/100),end=Math.ceil(bitmap.height*bottom/100);
    const height=end-start,scale=Math.min(1,1100/Math.max(bitmap.width,height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,start,bitmap.width,height,0,0,canvas.width,canvas.height);
    blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.82));
  }finally{bitmap.close();}
  if(!blob)throw Error();
  const response=await fetch("/api/"+room+"/line-review/"+id,{method:"POST",body:blob});
  if(!response.ok){
    if(response.status===409)throw Error(t("Finish the open line review first.","पहले खुली पंक्ति की जाँच पूरी करें।"));
    throw Error(t("Unable to share this image. Try a smaller crop.","तस्वीर भेजी नहीं जा सकी। छोटा हिस्सा चुनें।"));
  }
}

async function refreshLineReview(){
  const host=$("lineReview");
  if(!host||!room)return;
  const version=++lineReviewVersion,base="/api/"+room+"/line-review";
  try{
    const res=await fetch(base,{cache:"no-store"});
    if(!res.ok)throw Error();
    const item=await res.json();
    if(version!==lineReviewVersion)return;
    if(!item){
      clearTimeout(lineExpiryTimer);clearLinePreview();host.hidden=true;host.replaceChildren();lineReviewKey="";return;
    }
    const key=[item.id,item.status,hindi,deskMode].join("/");
    if(key===lineReviewKey)return;
    clearTimeout(lineExpiryTimer);clearLinePreview();
    const path=base+"/"+item.id;
    const elements=[];
    function node(tag,text){
      const n=document.createElement(tag);n.textContent=text;elements.push(n);return n;
    }
    node("h2",t("Prescription line review","पर्चे की पंक्ति की जाँच"));
    const feedback=document.createElement("p");
    feedback.setAttribute("role","status");
    function button(label,action){
      const b=node("button",label);
      b.onclick=async()=>{
        b.disabled=true;
        try{await action();await refreshLineReview();}
        catch{feedback.textContent=t("The review may have changed. Refresh and try again.","जाँच की स्थिति बदल सकती है। पेज फिर खोलकर कोशिश करें।");}
        finally{b.disabled=false;}
      };
      return b;
    }
    const end=async()=>{
      const r=await fetch(path,{method:"DELETE"});if(!r.ok)throw Error();
      return (await r.json()).removed;
    };
    if(item.status==="pending"){
      const until=new Date(item.expires*1000).toLocaleTimeString(hindi?"hi-IN":"en-IN",{hour:"2-digit",minute:"2-digit"});
      node("p",t("Awaiting the demo pharmacist. This request expires at ","डेमो फार्मासिस्ट की जाँच बाकी है। अनुरोध समाप्ति समय ")+until+".");
      if(deskMode){
        const r=await fetch(path+"/image",{headers:{"X-Operator":token},cache:"no-store"});
        if(!r.ok){if(r.status===410||r.status===404)return refreshLineReview();throw Error();}
        const blob=await r.blob();
        if(version!==lineReviewVersion)return;
        const img=document.createElement("img");img.className="reviewImage";
        img.alt=t("Medicine line shared by the citizen","नागरिक द्वारा भेजी गई दवा की पंक्ति");
        lineImageUrl=URL.createObjectURL(blob);img.src=lineImageUrl;elements.push(img);
        node("p",t("Reply only after checking the exact tablet and total quantity. If either is unclear, ask for prescriber clarification.","सही गोली और कुल संख्या जाँचने के बाद ही जवाब दें। कोई भी विवरण अस्पष्ट हो तो डॉक्टर से स्पष्टीकरण माँगें।"));
        const select=document.createElement("select"),units=document.createElement("input");
        const medicine=node("label",t("Verified presentation ","जाँची गई दवा "));
        select.id="reviewMedicine";select.add(new Option(t("Choose medicine","दवा चुनें"),""));
        for(const c of catalog)select.add(new Option(nameOf(c.id),String(c.id)));
        medicine.append(select);
        const count=node("label",t("Verified total tablets ","जाँची हुई कुल गोलियाँ "));
        units.id="reviewUnits";units.type="number";units.min="1";units.max="999";units.required=true;count.append(units);
        const answer=body=>api(path+"/answer",body,{"X-Operator":token});
        button(t("Send reviewed line","जाँची पंक्ति भेजें"),async()=>{
          if(select.value==="" || !units.validity.valid){feedback.textContent=t("Choose the exact tablet and a count from 1 to 999.","सही गोली और 1 से 999 के बीच कुल संख्या चुनें।");return;}
          await answer({product:Number(select.value),units:Number(units.value)});
        });
        button(t("Ask for prescriber clarification","डॉक्टर से स्पष्टीकरण माँगें"),()=>answer({}));
      }else{
        const link=node("a",t("Open the demo pharmacist desk","डेमो फार्मासिस्ट डेस्क खोलें"));
        link.className="action";link.href=$("desk").href;link.target="_blank";link.rel="noopener";
      }
    }else if(item.status==="clarify"){
      node("p",t("The pharmacist could not verify this line. Check the original with the prescriber before adding it.","फार्मासिस्ट पंक्ति की पुष्टि नहीं कर सके। इसे जोड़ने से पहले मूल पर्चा डॉक्टर से जाँचें।"));
    }else{
      node("p",t("Demo pharmacist reviewed","डेमो फार्मासिस्ट ने जाँचा")+" · "+nameOf(item.product)+" × "+item.units);
      if(!deskMode){
        button(t("Use this reviewed quantity","यह जाँची हुई संख्या लें"),async()=>{
          if(!await end())return;
          const prior=lines.find(l=>l.product===item.product);
          if(prior)prior.units=item.units;else lines.push({product:item.product,units:item.units});
          changed();notify(t("Reviewed quantity applied to the basket.","जाँची संख्या पर्चे में दर्ज हुई।"));
        });
        node("small",t("If this tablet is already in your basket, its quantity will be replaced.","यदि यह गोली पहले से पर्चे में है, तो उसकी संख्या बदल जाएगी।"));
      }
    }
    if(!deskMode)button(item.status==="pending"?t("Cancel review","जाँच रद्द करें"):t("Dismiss reply","उत्तर हटाएँ"),end);
    host.replaceChildren(...elements,feedback);host.hidden=false;lineReviewKey=key;
    lineExpiryTimer=setTimeout(()=>refreshLineReview(),Math.max(100,item.expires*1000-Date.now()+150));
  }catch{
    if(version!==lineReviewVersion || host.hidden)return;
    clearLinePreview();host.textContent=t("Line review unavailable. Reconnect and refresh.","पंक्ति की जाँच उपलब्ध नहीं है। कनेक्ट करके पेज फिर खोलें।");lineReviewKey="";
  }
}
window.addEventListener("pagehide",clearLinePreview);

