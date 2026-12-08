import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL;
assert.match(base??"",/^http:\/\/127\.0\.0\.1:\d+$/);
const headers={"X-Partner":process.env.DAWAGHAR_TEST_INVITE};
assert.ok(headers["X-Partner"]);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try{
  const page=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:"block"});
  const api=page.request;
  const pin="208001",shop="Verification counter "+randomUUID().slice(0,6);
  const directory=await (await api.get(base+"/citizen-api/directory/"+pin)).json();
  assert.ok(directory.origin);
  const published=await api.post(base+"/partner-api/profile",{headers,data:{name:shop,pin,
    address:"Fictional QA pharmacy",latitude:directory.origin[0],longitude:directory.origin[1],
    phone:"+919000000006",opted_in:true,tehsil:"Sadar",district:"Kanpur Nagar",discount:10}});
  assert.ok(published.ok());
  await page.goto(base+"/plan?example=1&pin="+pin);
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  await page.getByRole("button",{name:"Check live stock for this list"}).click();
  const card=page.locator(".publicSupply").first().locator("..");
  await card.getByText(/Jan Aushadhi published MRP/).waitFor();
  assert.deepEqual(await (await api.get(base+"/partner-api/inbox",{headers})).json(),[]);
  const verify=card.getByRole("button",{name:"Verify live stock nearby"});
  await verify.click();
  await card.getByText(/Requests sent/).waitFor();
  const desk=await browser.newPage({serviceWorkers:"block"});
  await desk.goto(base+"/partners.html#"+headers["X-Partner"]);
  const refreshed=page.waitForResponse(r=>r.url().endsWith("/citizen-api/basket/refresh")&&r.ok());
  await desk.getByRole("button",{name:/Confirm stock and pack price/}).click();
  await refreshed;
  const offer=card.locator(".shopOffer").filter({hasText:shop});
  await offer.getByText(/Reported available/).waitFor();
  await offer.getByRole("button",{name:/90-minute pickup hold/}).click();
  await desk.getByRole("button",{name:"Set aside for 90 minutes"}).click();
  await offer.locator("[role=status] b").waitFor();
  assert.match(await offer.locator("[role=status] b").innerText(),/[0-9A-F]{8}/);
  assert.equal(new URL(await offer.getByRole("link",{name:/Road directions/}).getAttribute("href")).hostname,"www.openstreetmap.org");
  await page.getByRole("button",{name:"हिन्दी",exact:true}).click();
  await card.getByText(/प्रकाशित एमआरपी/).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  if(process.env.DAWAGHAR_SCREENSHOT){
    await card.getByRole("heading").scrollIntoViewIfNeeded();
    await page.screenshot({path:process.env.DAWAGHAR_SCREENSHOT});
  }
  await page.goto(base+"/shortages.html");
  await page.locator("#statePanel summary").click();
  await page.waitForFunction(()=>document.querySelectorAll("#mapDistrict option").length===75);
  await page.locator("#mapDistrict").selectOption("Kanpur Nagar");
  await page.locator("#tehsil").selectOption("Sadar");
  await page.getByText(/1 \/ 1/).first().waitFor();
  assert.equal(await page.locator("#district").inputValue(),"Kanpur Nagar");

  // Exercise the installed-reader UI with a synthetic transcript and no physical microphone.
  await page.route("**/api/capabilities",route=>route.fulfill({json:{whisper_configured:true}}));
  await page.route("**/api/voice/transcribe?*",route=>route.fulfill({json:{text:"Dolo next medicine Calpol",provider:"whisper",review_required:true}}));
  await page.goto(base);
  await page.evaluate(()=>{localStorage.lang="en";});await page.reload();
  await page.evaluate(()=>{
    window.microphoneCalls=0;window.closedTracks=0;
    navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{
      window.microphoneCalls++;
      window.finishPermission=()=>resolve({getTracks:()=>[{stop(){window.closedTracks++;}}]});
    });
  });
  await page.getByRole("button",{name:"Voice search"}).click();
  await page.getByRole("button",{name:"Record my voice"}).click();
  assert.ok(await page.getByRole("button",{name:/Waiting for microphone permission/}).isDisabled());
  await page.getByRole("button",{name:"Voice search"}).click();
  await page.evaluate(()=>window.finishPermission());
  await page.waitForFunction(()=>window.closedTracks===1&&window.microphoneCalls===1);
  await page.getByRole("button",{name:"Voice search"}).click();
  const clip=Buffer.alloc(44+3200);
  clip.write("RIFF");clip.writeUInt32LE(clip.length-8,4);clip.write("WAVEfmt ",8);clip.writeUInt32LE(16,16);
  clip.writeUInt16LE(1,20);clip.writeUInt16LE(1,22);clip.writeUInt32LE(16000,24);clip.writeUInt32LE(32000,28);
  clip.writeUInt16LE(2,32);clip.writeUInt16LE(16,34);clip.write("data",36);clip.writeUInt32LE(3200,40);
  await page.getByLabel("Choose an audio file").setInputFiles({name:"synthetic.wav",mimeType:"audio/wav",buffer:clip});
  await page.getByRole("button",{name:"Transcribe with Whisper"}).click();
  const words=page.getByLabel("Review what you said");
  await words.fill("");assert.ok(await page.getByRole("button",{name:"Use these words"}).isDisabled());
  await words.fill("Paracetamol 500 mg next medicine Metformin 500 mg");
  await page.getByRole("button",{name:"Use these words"}).click();
  assert.equal(await page.locator(".rxQueue [aria-pressed]").count(),2);
  await page.goto(base+"/plan?pin="+pin);
  await page.getByLabel("Medicine as written").first().fill("Cofarin 5 mg");
  await page.getByLabel("Confirm exact pack, strength and release").first().selectOption("in:43455");
  await page.getByLabel("Quantity needed").first().fill("1");
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  const supply=page.locator(".publicSupply").first();
  await supply.getByText("Pharmacist review required").waitFor();
  await supply.getByText(/warfarin.*5\s*mg/i).waitFor();
  await page.getByRole("button",{name:"हिन्दी",exact:true}).click();
  await supply.getByText("फार्मासिस्ट की जाँच ज़रूरी है").waitFor();
  console.log("Bilingual enquiry, priced reply, hold, district map, Whisper review and narrow-index price warning passed");
}finally{await browser.close();}
