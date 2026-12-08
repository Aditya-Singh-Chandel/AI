import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL, token=process.env.DAWAGHAR_TEST_INVITE;
assert.ok(base?.startsWith("http://127.0.0.1:")&&token,"Use tests/verify.py with its disposable pharmacy");
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  const page=await context.newPage(), errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const headers={"X-Partner":token}, api=context.request;
  const profile={name:"Search regression counter",address:"Synthetic test lane",pin:"999789",
    latitude:25.3,longitude:83,phone:"+919000000006",opted_in:true,district:"Lucknow",facility_kind:"CHC"};
  async function post(path,data,requestHeaders={}) {
    const res=await api.post(base+path,{data,headers:requestHeaders});
    assert.ok(res.ok(),path+" "+res.status());
    return res.json();
  }
  await post("/partner-api/profile",profile,headers);
  await post("/partner-api/inventory",{csv_text:"code,tablets_per_pack,packs_available,pack_price_inr\n23,10,4,4.50",revision:0},headers);
  await page.goto(base+"/plan");
  await page.evaluate(()=>sessionStorage.setItem("dg.plan",'{"oldDraft":true}'));
  await page.reload();
  const field=page.getByLabel("Medicine as written"), select=page.getByLabel("Confirm exact pack, strength and release");
  const publicCodes=()=>select.locator("option").evaluateAll(opts=>opts.map(o=>o.value).filter(v=>/^\d+$/.test(v)));
  await field.fill("पैरासिटामोल ५०० मिलीग्राम");
  await select.locator('option[value="23"]').waitFor({state:"attached"});
  assert.ok(!(await publicCodes()).some(code=>code==="6"||code==="32"));
  await field.fill("Clonazepam .5 mg");
  await select.locator('option[value="319"]').waitFor({state:"attached"});
  await field.fill("23");
  await select.locator('option[value="23"]').waitFor({state:"attached"});
  assert.deepEqual(await publicCodes(),["23"]);
  await select.selectOption("23");
  await page.getByLabel("Quantity needed").fill("11");
  await page.getByLabel("Area PIN code").fill(profile.pin);
  await page.getByRole("button",{name:"Compare pharmacies"}).click();
  await page.clock.install();
  await page.getByRole("button",{name:"Ask for a 90-minute pickup hold"}).click();
  await page.getByText("Waiting for the pharmacist").waitFor();
  const inbox=await (await api.get(base+"/partner-api/inbox",{headers})).json();
  const request=inbox.find(r=>r.kind==="hold"&&r.units===11);
  assert.ok(request);
  await post("/partner-api/inbox/"+request.id,{available:true,hold:true},headers);
  await page.clock.fastForward(12050);
  await page.getByText("Set aside by the pharmacy").waitFor();
  const code=await page.locator('.shopOffer [role="status"] b').innerText();
  assert.match(code,/^[0-9A-F]+/);
  await page.clock.fastForward(91*60*1000);
  await page.getByText("Reply unavailable or expired.").waitFor();
  assert.equal(await page.getByText(code).count(),0);

  await page.goto(base+"/");
  const search=page.getByRole("searchbox");
  await search.fill("Paracetamol,Cetirizine");
  await search.press("Enter");
  await page.getByRole("heading",{name:"Your prescription"}).waitFor();
  await search.fill("264");
  await page.getByRole("button",{name:/Pack.*#264/}).click();
  await page.getByRole("button",{name:"Save to my medicines"}).click();
  await page.getByRole("button",{name:"Saved to my medicines"}).waitFor();
  await page.getByRole("button",{name:/Find pharmacies for this medicine/}).click();
  await page.waitForURL("**/plan");
  const draft=await page.evaluate(()=>JSON.parse(sessionStorage.getItem("dg.plan")));
  assert.deepEqual(draft.map(l=>l.product?.code),["23","264"]);
  assert.equal(draft[0].quantity,"11");

  await post("/citizen-api/register",{username:"audit-"+randomUUID(),password:randomUUID()});
  await page.goto(base+"/");
  await page.getByRole("link",{name:"Account",exact:true}).waitFor();
  await search.fill("264");
  await page.getByRole("button",{name:/Pack.*#264/}).click();
  await page.getByRole("button",{name:"Save to my medicines"}).click();
  await page.getByText("Saved to your account.").waitFor();
  assert.deepEqual((await (await api.get(base+"/citizen-api/me")).json()).medicines.map(m=>m.code),["264"]);
  await post("/citizen-api/medicines",{code:"327",name:"Published bottle"});
  await page.goto(base+"/medicines");
  const bottle=page.locator("article").filter({hasText:"Phenytoin Tablets IP 100 mg"});
  await bottle.getByText("Estimate pack cost").click();
  await bottle.getByRole("spinbutton").fill("101");
  await bottle.getByText(/2 whole packs at PMBI MRP/).waitFor();
  await post("/citizen-api/logout",{});
  await page.evaluate(()=>sessionStorage.setItem("dawaghar.visitMedicines","null"));
  await page.reload();
  await page.getByText(/Your list is empty/).waitFor();

  await page.goto(base+"/shortages.html");
  await page.locator("#kind").selectOption("CHC");
  await page.locator("#rows tr").filter({hasText:"Paracetamol"}).first().waitFor();
  await page.locator("#lang").click();
  assert.ok((await page.locator("#rows td").allTextContents()).includes("सामुदायिक स्वास्थ्य केंद्र"));
  await page.locator("#kind").selectOption("DH");
  assert.equal(await page.locator("#rows tr").count(),0);
  assert.equal(await page.locator("#kind option:checked").textContent(),"ज़िला अस्पताल");
  await page.goto(base+"/architecture.html");
  const citizenRoutes=page.locator("#routes details").filter({hasText:"POST /citizen-api/basket"});
  await citizenRoutes.locator("summary").click();
  await citizenRoutes.getByText("DELETE /citizen-api/medicines/{item}",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await context.close();

  const offline=await browser.newContext();
  const directory=await offline.newPage();
  await directory.goto(base+"/directory");
  await directory.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  function readDirectory(){
    return directory.evaluate(async()=>{
      const paths=["districts/Lucknow","districts/unknown-district","directory/226001","directory/999789","directory/000001"];
      return Promise.all(paths.map(async path=>{
        const res=await fetch("/citizen-api/"+path);
        return {status:res.status,data:await res.json()};
      }));
    });
  }
  const online=await readDirectory();
  assert.deepEqual(online.map(r=>r.status),[200,404,200,200,422]);
  await offline.setOffline(true);
  assert.deepEqual(await readDirectory(),online);
  console.log("Passed Hindi and decimal pack search, retained trip quantities, pickup expiry, account refill, district filters and online/offline directory parity.");
} finally {
  await browser.close();
}
