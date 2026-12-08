import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.env.DAWAGHAR_URL || "http://127.0.0.1:8766";
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const page = await browser.newPage({serviceWorkers:"block"});
  await page.goto(base + "/?scan=1");
  const sourceDir = process.env.DAWAGHAR_HANDWRITING_DIR;
  if (sourceDir) {
    const names = (await readdir(sourceDir)).filter(name => name.endsWith(".png")).sort();
    assert.equal(names.length,13,"Supply the published crops prepared by handwriting_check.py");
    let drafts = 0;
    for (const name of names) {
      await page.locator("#photo").setInputFiles(join(sourceDir,name));
      const pending = page.waitForResponse(r => r.url().includes("/api/read-label?"));
      await page.locator("#read").click();
      const response = await pending;
      if (response.status() === 200) {
        await page.locator("#review").waitFor();
        assert.match(await page.locator("#reading").innerText(),/Unverified OCR text/);
        const values = await page.locator("[data-pick],[data-count]").evaluateAll(nodes => nodes.map(n=>n.value));
        assert.ok(values.length && values.every(value => value === ""),name + " was preselected");
        drafts++;
      } else {
        assert.equal(response.status(),422,name);
        await page.getByText(/No readable medicine line/).waitFor();
      }
      assert.equal(await page.locator("#basket [data-qty]").count(),0);
    }
    console.log(names.length + " published Indian crops reviewed through the browser; " + drafts + " returned draft text. No line entered the basket automatically.");
    const finder=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
    await finder.goto(base+"/");
    await finder.getByRole("button",{name:"Read a prescription photo"}).click();
    const dialog=finder.getByRole("dialog"), draft=dialog.locator("textarea");
    let citizenDrafts=0;
    for(const name of names){
      await dialog.locator('input[type="file"]').setInputFiles(join(sourceDir,name));
      const reading=finder.waitForResponse(r=>new URL(r.url()).pathname==="/api/read-label");
      await dialog.getByRole("button",{name:"Read label"}).click();
      const response=await reading;
      assert.equal(new URL(response.url()).searchParams.get("cloud"),"false");
      if(response.ok()){
        await finder.waitForFunction(()=>document.querySelector("dialog textarea")?.value.trim().length>0);
        citizenDrafts++;
      }else{
        assert.equal(response.status(),422,name);
        await dialog.getByText(/No usable reading/).waitFor();
        assert.equal(await draft.inputValue(),"");
        assert.ok(await dialog.getByRole("button",{name:/Search reviewed medicines/}).isDisabled());
      }
      assert.ok(await draft.isEditable());
      assert.ok(await dialog.isVisible());
      assert.equal(await finder.evaluate(()=>sessionStorage.getItem("dg.plan")),null);
    }
    await finder.close();
    console.log("Citizen finder: "+citizenDrafts+"/"+names.length+" actual handwriting crops produced editable drafts; all stayed in review.");
  }
  // A controlled transcript tests the review rules, independently of provider variability.
  await page.locator("#photo").setInputFiles("samples/synthetic-label-500mg.png");
  const transcript = ["Tab. Metformin SR 500mg Qty: 15", "Metformin 500 mcg tablets Qty 10", "1-0-1 x 5 days"].join("\n");
  await page.route("**/api/read-label?*",r=>r.fulfill({json:{text:transcript}}));
  await page.locator(".scanFrame + details summary").click();
  const edges = page.locator(".scanFrame + details input[type=range]");
  await edges.first().fill("20"); await edges.last().fill("80");
  await page.locator(".scanFrame + details input[type=checkbox]").check();
  const request = page.waitForRequest(r=>r.url().includes("/api/read-label?"));
  await page.locator("#read").click();
  const params = new URL((await request).url()).searchParams;
  assert.equal(params.get("top"),"20");assert.equal(params.get("bottom"),"80");assert.equal(params.get("enhance"),"true");
  await page.locator("#review").waitFor();
  assert.equal(await page.getByRole("button",{name:/Use after checking/}).count(),1);
  await page.getByRole("button",{name:/Use after checking/}).click();
  assert.equal(await page.locator("[data-pick='0']").inputValue(),"4");
  assert.equal(await page.locator("[data-count='0']").inputValue(),"15");
  assert.equal(await page.locator("[data-pick='1']").inputValue(),"");
  assert.equal(await page.locator("[data-count='2']").inputValue(),"");
  await page.locator("#review").click();
  await page.getByText(/Resolve each remaining line/).waitFor();
  await page.locator("#omitUnresolved").check();await page.locator("#review").click();
  await page.locator("#compare").click();
  await page.getByText(/Price for reviewed lines only/).waitFor();
  assert.equal(await page.locator("#basket [data-qty]").count(),1);

  await page.locator("#scan").click();
  await page.unroute("**/api/read-label?*");
  await page.route("**/api/read-label?*",r=>r.fulfill({status:422,json:{detail:"No legible text"}}));
  await page.locator("#photo").setInputFiles("samples/synthetic-label-650mg.png");
  await page.locator("#read").click();await page.getByText(/No readable medicine line/).waitFor();
  await page.getByRole("button",{name:/Enter a pharmacist-verified/}).click();
  await page.locator("[data-pick='0']").selectOption("0");
  await page.locator("[data-count='0']").fill("6");
  await page.locator("#review").click();
  assert.equal(await page.locator("#basket [data-qty='0']").inputValue(),"6");
  console.log("Passed crop settings, exact release form, unknown strength, dosing schedule, partial basket labelling and manual recovery.");

  // Two separate browser contexts communicate through the running server.
  const desk = await browser.newPage({serviceWorkers:"block"});
  await desk.goto(new URL(await page.locator("#desk").getAttribute("href"),base).href);
  async function shareFirstLine() {
    await page.locator("#scan").click();
    await page.locator("#photo").setInputFiles("web/sample-prescription.png");
    await page.locator(".scanFrame + details summary").click();
    await page.locator(".scanFrame + details input[type=range]").last().fill("55");
    await page.locator("#shareLine").click();
    await desk.locator("#lineReview img").waitFor();
    await desk.waitForFunction(()=>document.querySelector("#lineReview img")?.naturalWidth>0);
  }
  await shareFirstLine();
  await desk.getByRole("button",{name:"Ask for prescriber clarification"}).click();
  await page.getByText(/could not verify this line/).waitFor();
  assert.equal(await page.locator("#basket [data-qty='0']").inputValue(),"6");
  await page.getByRole("button",{name:"Dismiss reply"}).click();
  await page.locator("#lineReview").waitFor({state:"hidden"});
  await shareFirstLine();
  await desk.locator("#reviewMedicine").selectOption("0");await desk.locator("#reviewUnits").fill("15");
  await desk.getByRole("button",{name:"Send reviewed line"}).click();
  const accept = page.getByRole("button",{name:"Use this reviewed quantity"});
  await accept.waitFor();
  assert.equal(await page.locator("#basket [data-qty='0']").inputValue(),"6");
  await accept.click();
  await page.waitForFunction(()=>document.querySelector("#basket [data-qty='0']")?.value==="15");
  await page.locator("#compare").click();await page.locator(".summary .total").waitFor();
  console.log("Passed separate citizen and chemist contexts, crop handoff, prescriber clarification, explicit acceptance and repricing.");
  await page.locator("#language").click();await desk.locator("#language").click();
  await desk.setViewportSize({width:390,height:850});
  await shareFirstLine();
  await desk.getByRole("button",{name:"डॉक्टर से स्पष्टीकरण माँगें"}).waitFor();
  const overflow=await desk.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  assert.equal(overflow,false,"Hindi pharmacist desk fits a narrow phone");
  if(process.env.DAWAGHAR_REVIEW_SCREENSHOT)
    await desk.locator("#lineReview").screenshot({path:process.env.DAWAGHAR_REVIEW_SCREENSHOT});
  await page.getByRole("button",{name:"जाँच रद्द करें"}).click();
  await desk.locator("#lineReview").waitFor({state:"hidden"});
  console.log("Passed Hindi mobile desk and cancellation across both screens.");
} finally { await browser.close(); }

