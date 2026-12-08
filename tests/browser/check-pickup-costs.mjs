import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL;
assert.match(base??"",/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const page=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:"block"});
  await page.goto(base+"/plan?example=1");
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  const section=page.getByRole("region",{name:"Medicine and travel comparison"});
  const first=section.locator(".pickupRoute").first();
  await first.getByRole("heading",{name:"Sample pharmacy A"}).waitFor();
  assert.deepEqual(await first.locator("dd").allTextContents(),["₹10.76","₹7.19","₹17.95"]);
  const rate=section.getByLabel("Your travel cost (₹ per km)");
  await rate.fill("0");
  await first.getByRole("heading",{name:"Sample pharmacy B"}).waitFor();
  assert.deepEqual(await first.locator("dd").allTextContents(),["₹8.78","₹0","₹8.78"]);
  await rate.fill("-1");
  await section.getByRole("alert").waitFor();
  assert.equal(await first.getByRole("button",{name:"Save this trip"}).isDisabled(),true);
  await rate.fill("5");
  const downloaded=page.waitForEvent("download");
  await first.getByRole("button",{name:"Save this trip"}).click();
  const slip=await readFile(await (await downloaded).path(),"utf8");
  assert.match(slip,/Fictional example/);
  assert.match(slip,/Sample pharmacy A → PIN centre/);
  assert.match(slip,/₹10.76 \+ return travel ₹7.19 = ₹17.95/);
  await page.getByRole("button",{name:"हिन्दी"}).click();
  const hindi=page.getByRole("region",{name:"दवा और आने-जाने की तुलना"});
  await hindi.getByRole("heading",{name:"दवा और आने-जाने का खर्च"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.DAWAGHAR_PICKUP_SCREENSHOT){
    await hindi.scrollIntoViewIfNeeded();
    await hindi.screenshot({path:process.env.DAWAGHAR_PICKUP_SCREENSHOT});
  }
  await page.getByRole("button",{name:"English",exact:true}).click();
  await page.getByRole("button",{name:"Check live stock for this list"}).click();
  await section.getByRole("heading",{name:"Jan Aushadhi centre estimates"}).waitFor();
  assert.match(await section.locator(".catalogueTrips").innerText(),/Call the centre to confirm stock/);
  assert.equal(await section.locator(".catalogueTrips dd").first().textContent(),"₹12.24");
  assert.ok(await section.getByRole("link",{name:"Directions to centre"}).first().getAttribute("href"));
  assert.ok(!/Sample pharmacy/.test(await section.innerText()));
  const brand=(await (await page.request.get(base+"/citizen-api/references?q=Dolo%20500")).json()).matches.find(p=>p.reference==="in:58333");
  assert.ok(brand);
  await page.evaluate(p=>sessionStorage.setItem("dg.plan",JSON.stringify([{text:p.name,product:p,quantity:"1",whole:true}])),brand);
  await page.goto(base+"/plan?pin=226001");
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  await section.getByRole("button",{name:"Compare these pack sizes"}).click();
  await section.getByRole("heading",{name:"Jan Aushadhi centre estimates"}).waitFor();
  assert.equal(await page.getByLabel("Quantity needed").inputValue(),"15");
  assert.equal(await section.locator(".catalogueTrips dd").first().textContent(),"₹13.12");
  assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem("dg.plan")).map(l=>[l.quantity,l.whole])),[["15",false]]);
  console.log("Verified fare-sensitive pickup ranking, bilingual totals, return legs, saved slip and public centre estimates.");
} finally {
  await browser.close();
}
