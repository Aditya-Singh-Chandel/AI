import assert from "node:assert/strict";
import { chromium } from "playwright-core";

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
  await judge.getByRole("link",{name:"Explore the architecture and APIs"}).click();
  await judge.locator("#routes summary").first().click();
  await judge.getByText("POST /api/{room}/quote",{exact:true}).waitFor();
  console.log("Passed local sample OCR, human review, two-tab stock reply, SSE repricing, strip mismatch, report, evidence download and architecture inspection.");
} finally { await browser.close(); }
