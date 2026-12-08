import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.DAWAGHAR_URL || "http://127.0.0.1:8766";
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXE});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.goto(base + "/partners.html");
  await page.getByText("Connection unavailable").waitFor();
  const catalogue = await page.evaluate(async () => (await fetch("/pmbjp.json")).json());
  assert.ok(catalogue.products.some(product => product.code === "23"));
  await page.goto(base+"/illness");
  await page.getByLabel("Illness or symptom",{exact:true}).fill("fever");
  assert.equal(await page.locator(".topic").count(),0);
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await page.locator(".topic").first().waitFor();
  assert.deepEqual(await page.locator(".topic strong").allTextContents(),["Fever in adults","Fever in children","Dengue","Typhoid fever"]);
  await page.locator(".topic").first().click();
  await page.getByRole("heading",{name:"Fever in adults"}).waitFor();
  const cached = await page.evaluate(async () => {
    const entries = await Promise.all((await caches.keys()).map(async key => (await caches.open(key)).keys()));
    return entries.flat().map(request => new URL(request.url).pathname);
  });
  assert.ok(cached.every(path => !path.includes("-api/") && !path.startsWith("/api/")));
  const shell=await page.evaluate(()=>[...document.querySelectorAll('script[src*="finder.js"], link[href*="finder.css"]')].map(el=>el.src||el.href));
  assert.equal(shell.length,2);
  for(const asset of shell){
    assert.ok(new URL(asset).searchParams.has("v"));
    assert.ok(await page.evaluate(async url=>Boolean(await caches.match(url)),asset));
  }
  console.log("Offline navigation and public catalogue passed.");
} finally {
  await browser.close();
}
