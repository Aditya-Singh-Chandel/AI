import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.DAWAGHAR_URL || "http://127.0.0.1:8766";
const pin = process.env.DAWAGHAR_TEST_PIN || "226010";
const browser = await chromium.launch({headless:false, executablePath:process.env.BROWSER_EXE});
const context = await browser.newContext({viewport:{width:1280,height:840},deviceScaleFactor:2});
const page = await context.newPage();
const errors = [];
const sessions = [];
page.on("pageerror", e => errors.push(e.message));
context.on("request", req => {if(new URL(req.url()).pathname==="/api/rooms") sessions.push(req.method());});
const results = [];
async function check(name, work) {
  try {results.push([name,"PASS",await work()]);}
  catch(e) {results.push([name,"FAIL",String(e.message).split("\n")[0]]);}
}
let product, source, crop, flags;
try {
  await check("Public catalogue", async()=>{
    await page.goto(base+"/partners.html");
    await page.locator("#publicLink").click();
    await page.getByRole("searchbox").fill("23");
    await page.getByRole("button",{name:/Pack.*#23\b/}).waitFor();
    await page.goto(base+"/?public=1");
    const snapshot=await page.evaluate(async()=>(await fetch("/pmbjp.json")).json());
    source=snapshot.source; product=snapshot.products.find(p=>p.code==="23");
    await page.locator("#official").fill(product.name);
    await page.locator("#officialRows .entry").filter({hasText:"#23"}).waitFor();
    return snapshot.products.length+" records; "+product.name+", "+product.pack+"; "+snapshot.as_of;
  });
  await check("Hindi catalogue and facility selector",async()=>{
    await page.locator("#language").click();
    assert.equal(await page.locator("html").getAttribute("lang"),"hi");
    await page.locator("#official").fill("पैरासिटामोल ५०० मि.ग्रा.");
    await page.locator("#officialRows .entry").first().waitFor();
    const facility=page.locator("select").last();
    await facility.selectOption("CHC");
    await page.locator('a[href*="lucknow.nic.in/state-government"]').first().waitFor();
    return "Hindi search and CHC directory link rendered";
  });
  await check("Published source comparison",async()=>{
    const origin=await context.newPage();
    try {
      await origin.goto(source,{waitUntil:"domcontentloaded",timeout:45000});
      const cell=origin.locator("td").filter({hasText:/^\s*Paracetamol Tablets IP 500 mg\s*$/i}).first();
      await cell.waitFor({timeout:20000});
      const cells=(await cell.locator("..").locator("td").allTextContents()).map(v=>v.trim());
      assert.equal(cells[1],product.code);assert.equal(cells[3],product.pack);
      crop=await cell.screenshot({timeout:15000});
      return "Matched product, code and pack in the live PIB annexure";
    } finally {await origin.close();}
  });
  for(const cloud of [false,true]){
    if(cloud && process.env.DAWAGHAR_TEST_CLOUD!=="1") {
      results.push(["Gemini public-text OCR","SKIPPED","Set DAWAGHAR_TEST_CLOUD=1 to send the public crop"]);
      continue;
    }
    await check(cloud?"Gemini public-text OCR":"Local public-text OCR",async()=>{
      assert.ok(crop,"Source image unavailable");
      await page.locator("#readPublic").click();
      try {
        await page.locator("#photo").setInputFiles({name:"published-product.png",mimeType:"image/png",buffer:crop});
        if(cloud) await page.locator("#cloud").check({timeout:5000});
        const pending=page.waitForResponse(r=>r.url().endsWith("/api/read-label?cloud="+cloud));
        await page.locator("#read").click();
        const r=await pending;assert.equal(r.status(),200, "OCR endpoint returned HTTP " + r.status());
        if (cloud) {
          const reading = await r.json();
          assert.ok(reading.lines.length > 0);
          assert.ok(reading.lines.every(line => ["high","medium","low"].includes(line.confidence)));
          assert.equal(reading.lines.map(line => line.text).join("\n"), reading.text);
        }
        await page.waitForFunction(()=>/paracetamol/i.test(document.querySelector("#reading")?.textContent));
        const text=await page.locator("#reading").innerText();
        assert.match(text,/500\s*mg/i);
        return text;
      } finally {await page.locator("#close").click();}
    });
  }
  await check("Partner stock lookup",async()=>{
    await page.goto(base+"/partners.html");await page.locator("#finder").waitFor();
    if(await page.locator("html").getAttribute("lang")==="hi")await page.locator("#language").click();
    await page.locator("[name=pin]").fill(pin);
    const pending=page.waitForResponse(r=>r.url().includes("/partner-api/nearby?"));
    await page.locator("#finder .primary").click();
    const response=await pending;assert.equal(response.status(),200);
    const rows=await response.json();
    if(!rows.length)await page.getByText(/No participating pharmacy in this PIN/).waitFor();
    else assert.equal(await page.locator("#results article").count(),rows.length);
    return pin+"; "+rows.length+" participating listings";
  });
  await check("Partner basket lookup",async()=>{
    await page.getByRole("button",{name:"Add another medicine"}).click();
    const pending=page.waitForResponse(r=>r.url().endsWith("/partner-api/trip"));
    await page.locator("#finder .primary").click();
    const response=await pending;assert.equal(response.status(),200);
    const result=await response.json();
    if(!result.fewest)await page.getByText(/No complete recently confirmed basket/).waitFor();
    return result.fewest?"A confirmed basket was returned":"No complete confirmed basket";
  });
  await check("API and isolation",async()=>{
    await page.goto(base+"/architecture.html");await page.locator("#routes summary").first().click();
    await page.getByText("POST /api/{room}/quote",{exact:true}).waitFor();
    flags=await page.evaluate(async()=>(await fetch("/api/capabilities")).json());
    assert.deepEqual(sessions,[]);assert.deepEqual(errors,[]);
    return "No rehearsal rooms created; no local page errors; "+JSON.stringify(flags);
  });
} finally {await browser.close();}
console.table(results.map(([check,status,evidence])=>({check,status,evidence})));
if(results.some(r=>r[1]==="FAIL"))process.exitCode=1;
