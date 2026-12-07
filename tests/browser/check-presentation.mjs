import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";

const base = process.env.DAWAGHAR_URL || "http://127.0.0.1:8766";
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const context = await browser.newContext({serviceWorkers:"block"});
  // Rehearse under venue conditions with all non-local browser traffic blocked.
  await context.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort());
  const citizen = await context.newPage();
  await citizen.goto(base + "/?scan=1");
  await citizen.getByRole("button",{name:"Use a sample prescription"}).click();
  await citizen.locator("#modal img").waitFor();
  await citizen.locator("#read").click();
  await citizen.locator("#review").waitFor();
  assert.deepEqual(await citizen.locator("[data-count]").evaluateAll(inputs => inputs.map(el=>el.value)), ["15","10"]);
  await citizen.locator("#review").click();
  await citizen.locator("#compare").click();
  await citizen.waitForFunction(()=>document.querySelector(".summary .total")?.textContent==="₹76");
  const desk = await context.newPage();
  await desk.goto(new URL(await citizen.locator("#desk").getAttribute("href"), base).href);
  await citizen.locator('[data-check="0,1"]').click();
  await desk.getByRole("button",{name:"Can fill at this price"}).click();
  await citizen.waitForFunction(()=>document.querySelector(".summary .total")?.textContent==="₹56");

  const judge = await context.newPage();
  await judge.goto(base+"/judge.html");
  await judge.locator("#label").selectOption("650");
  await judge.locator("#read").click();
  await judge.waitForFunction(()=>document.querySelector("#reading")?.textContent.includes("Strength differs"));
  await judge.locator("#no").click();
  await judge.waitForFunction(()=>document.querySelector("#status")?.textContent.includes("saved"));
  const download = judge.waitForEvent("download");
  await judge.locator("#receipt").click();
  assert.equal((await download).suggestedFilename(),"DawaGhar-rehearsal.json");
  const district = await context.newPage();
  await district.goto(new URL(await judge.locator("#district").getAttribute("href"),base).href);
  await district.waitForFunction(()=>document.querySelector("#message")?.textContent.includes("1 / 3"));
  await district.locator("#followUp article").filter({hasText:"Cetirizine 10 mg"}).waitFor();
  await district.locator("#kind").selectOption("PHC");
  assert.equal(await district.locator("#followUp article").count(),0);
  await judge.getByRole("link",{name:"Explore the architecture and APIs"}).click();
  await judge.locator("#routes summary").first().click();
  await judge.getByText("POST /api/{room}/quote",{exact:true}).waitFor();
  // Finish an older read after the user has already reviewed a different image.
  await citizen.route("**/api/capabilities", route => route.fulfill({json:{gemini_configured:true}}));
  await citizen.locator("#strip").click();
  const file = citizen.locator("#photo");
  const label500 = await readFile(new URL("../../samples/synthetic-label-500mg.png", import.meta.url));
  const label650 = await readFile(new URL("../../samples/synthetic-label-650mg.png", import.meta.url));
  let releaseFirst, signalFirst;
  const firstStarted = new Promise(resolve => { signalFirst = resolve; });
  const firstMayFinish = new Promise(resolve => { releaseFirst = resolve; });
  await citizen.route("**/api/read-label?cloud=*", async route => {
    const first = route.request().postDataBuffer().equals(label500);
    if (first) { signalFirst(); await firstMayFinish; }
    await route.fulfill({json:{text:first ? "Paracetamol 500 mg tablets" : "Paracetamol 650 mg tablets"}});
  });
  await file.setInputFiles({name:"500.png", mimeType:"image/png", buffer:label500});
  await citizen.locator("#cloud").check();
  await citizen.locator("#read").click();
  await firstStarted;
  await file.setInputFiles({name:"650.png", mimeType:"image/png", buffer:label650});
  try {
    assert.ok(await citizen.locator("#read").isEnabled(), "A replacement image can be read immediately");
    assert.equal(await citizen.locator("#cloud").isChecked(), false, "Each image needs its own cloud opt-in");
    await citizen.locator("#read").click();
    await citizen.getByText(/Different presentation/).waitFor();
  } finally {
    const response = citizen.waitForResponse(r => r.url().includes("/api/read-label") && r.request().postDataBuffer().equals(label500));
    releaseFirst();
    await (await response).finished();
  }
  await citizen.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.match(await citizen.locator("#reading").innerText(), /650 mg/);
  assert.match(await citizen.locator("#photoresult").innerText(), /Different presentation/);
  console.log("Passed local OCR, human review, two-tab repricing, strip mismatch, report, evidence download, architecture inspection and replacement-image OCR ordering.");
} finally { await browser.close(); }
