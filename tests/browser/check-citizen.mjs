import assert from "node:assert/strict";
import {chromium} from "playwright-core";
const base=process.env.DAWAGHAR_URL;
const first=process.env.DAWAGHAR_TEST_SHOP_A,second=process.env.DAWAGHAR_TEST_SHOP_B;
assert.ok(base?.startsWith("http://127.0.0.1:")&&first&&second,"Run tests/verify_citizen.py to create a disposable deployment");
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try{
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  async function profile(token,name,longitude){
    const r=await context.request.post(base+"/partner-api/profile",{headers:{"X-Partner":token},data:{name,address:"Synthetic training address",pin:"226001",phone:"+919000000000",latitude:26.85,longitude,opted_in:true}});
    assert.ok(r.ok());
  }
  await profile(first,"Training Pharmacy A",80.92);await profile(second,"Training Pharmacy B",80.93);
  await page.goto(base+"/partners.html#"+first);
  const heading=page.getByRole("heading",{name:"Photograph a shelf count"});
  const card=heading.locator("..");
  const image=await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=800;c.height=120;const ctx=c.getContext("2d");
    ctx.fillStyle="white";ctx.fillRect(0,0,800,120);ctx.font="40px Arial";ctx.fillStyle="black";ctx.fillText("23   10   2   4.50",20,75);
    return c.toDataURL().split(",")[1];
  });
  await card.locator('input[type=file]').setInputFiles({name:"training-shelf.png",mimeType:"image/png",buffer:Buffer.from(image,"base64")});
  await card.getByRole("button",{name:"Read locally"}).click();
  const row=card.locator("article").first();
  await row.waitFor();
  await card.getByRole("button",{name:"Publish checked rows together"}).click();
  await page.getByText("Resolve all four fields and check each row first.").waitFor();
  await row.getByLabel("Exact PMBI code or in: reference").fill("23");
  await row.getByLabel("Units per pack",{exact:true}).fill("10");
  await row.getByLabel("Available packs",{exact:true}).fill("2");
  await row.getByLabel("Rupees per pack",{exact:true}).fill("4.50");
  await row.getByRole("checkbox").check();
  await card.getByRole("button",{name:"Publish checked rows together"}).click();
  await page.getByText("Reviewed stock published.").waitFor();
  await page.locator("#results").getByText(/Paracetamol Tablets IP 500 mg/).waitFor();
  assert.ok((await context.request.post(base+"/partner-api/inventory",{headers:{"X-Partner":second},data:{revision:0,csv_text:"code,tablets_per_pack,packs_available,pack_price_inr\n72,3,2,30.00"}})).ok());

  await page.goto(base+"/");
  await page.evaluate(()=>Object.defineProperty(window,"SpeechRecognition",{configurable:true,value:class{
    start(){window.testLocale=this.lang;this.onresult({results:[[{transcript:"Paracetamol 500 mg next medicine Azithromycin 500 mg"}]]});this.onend();}abort(){}
  }}));
  await page.getByRole("button",{name:"Voice search"}).click();
  assert.equal(await page.locator(".rxQueue [aria-pressed]").count(),2);
  assert.equal(await page.evaluate(()=>window.testLocale),"en-IN");
  await page.getByRole("button",{name:"Compare shops for these medicines"}).click();
  await page.getByLabel("Confirm exact pack, strength and release").first().selectOption("23");
  await page.getByLabel("Confirm exact pack, strength and release").first().selectOption("72");
  await page.getByLabel("Quantity needed").nth(0).fill("12");await page.getByLabel("Quantity needed").nth(1).fill("3");
  await page.getByLabel("Area PIN code").fill("226001");await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  await page.locator(".decision h3").filter({hasText:/Training Pharmacy (A \+ Training Pharmacy B|B \+ Training Pharmacy A)/}).waitFor();
  assert.match(await page.locator(".decision").innerText(),/₹39/);
  await page.getByRole("button",{name:"हिन्दी"}).click();
  await page.getByRole("heading",{name:"हर दवा कहाँ उपलब्ध है"}).scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.DAWAGHAR_NEW_SCREENSHOT)await page.screenshot({path:process.env.DAWAGHAR_NEW_SCREENSHOT});
  await page.getByRole("button",{name:"English",exact:true}).click();
  await page.goto(base+"/programmes");
  await page.getByLabel("What care do you need?").selectOption("hospital");await page.getByLabel("Is the patient aged 70 or above?").selectOption("yes");
  await page.getByRole("link",{name:/Vaya Vandana/}).waitFor();
  await page.goto(base+"/medicines");
  await page.getByRole("link",{name:"Sign in to keep my list"}).click();await page.getByRole("button",{name:"Register",exact:true}).click();
  await page.getByLabel("Account ID").fill("refill-fixture");await page.getByLabel(/Password/).fill("training-password");
  await page.getByRole("button",{name:"Create account"}).click();await page.getByRole("link",{name:"Account",exact:true}).waitFor();
  await page.goto(base+"/");await page.locator("#medicineQuery").fill("266");await page.locator(".medicineRow").filter({hasText:"#266"}).first().click();
  await page.getByRole("button",{name:"Save to my medicines",exact:true}).click();await page.getByText("Saved to your account.").waitFor();
  await page.goto(base+"/medicines");await page.getByText("Estimate pack cost").click();await page.getByLabel("Units needed for your next 30 days").fill("30");await page.getByText(/₹27.24/).waitFor();

  await page.goto(base+"/directory");await page.evaluate(()=>navigator.serviceWorker.ready);await context.setOffline(true);await page.reload();
  await page.getByLabel("UP PIN code").fill("221001");await page.getByRole("button",{name:"Find centres"}).click();
  await page.locator(".kendraList article").first().waitFor();await page.getByText("Nearby map",{exact:true}).click();await page.locator("svg.proximityMap").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Reviewed shelf photo, atomic publication, voice, split-store trip, mobile Hindi, schemes, account refill and offline map passed.");
}finally{await browser.close();}
