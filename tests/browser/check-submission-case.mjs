import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {chromium} from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pkg = path.join(root, "docs/hackathon/submission");
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE, headless:true});
const temp = fs.mkdtempSync(path.join(os.tmpdir(),"dawaghar-submission-"));

try {
  const extracted = path.join(temp, "case");
  execFileSync(process.env.PYTHON || "python", ["-m", "zipfile", "-e", path.join(pkg, "DawaGhar-demo-kit.zip"), extracted]);
  const urls = [pathToFileURL(path.join(extracted, "DawaGhar-demo.html")).href];
  if (process.env.DAWAGHAR_SUBMISSION_URL) urls.push(process.env.DAWAGHAR_SUBMISSION_URL);
  for (const url of urls) {
    const context = await browser.newContext({viewport:{width:390,height:844}});
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url);
    const select = page.locator("#chapters");
    assert.equal(await select.locator("option").count(),19);
    const go = async id => {await select.selectOption(id); await page.waitForFunction(id=>window.caseDemo.current===id,id)};
    const act = async id => {await page.locator('[data-do="'+id+'"]').click();await page.waitForFunction(()=>!window.caseDemo.busy,null,{timeout:90000})};
    const body = () => page.locator("#panel").innerText();
    await page.locator("#language").click();
    assert.match(await page.locator("h1").innerText(),/15 गोलियों/);
    const brandBox = await page.locator(".brand").boundingBox();
    const cityBox = await page.locator(".place").boundingBox();
    assert.ok(brandBox.x + brandBox.width <= cityBox.x || brandBox.y + brandBox.height <= cityBox.y);
    for (const id of await select.locator("option").evaluateAll(els=>els.map(e=>e.value))) {
      await go(id);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"horizontal scroll in "+id);
      assert.doesNotMatch(await page.locator("#stage").innerText(),/voiceover\.py|caption timing|replace the narration|record your (?:own|team) voice/i);
    }
    await go("composition");
    await act("check-composition");assert.match(await body(),/5\/5/);
    await act("rank-prices");
    assert.match(await body(),/Gomti Care[\s\S]*₹36[\s\S]*Neighbourhood Kendra[\s\S]*₹64[\s\S]*Vikas Pharmacy[\s\S]*₹72/);
    assert.match(await body(),/₹13\.12.+unconfirmed/);
    await page.locator("#rankUnits").fill("21");await act("rank-prices");assert.match(await body(),/₹54[\s\S]*₹96[\s\S]*₹108/);
    await page.locator("#rankUnits").fill("0");await act("rank-prices");assert.match(await page.locator("#notice").innerText(),/Check the entered quantity/);
    await page.locator("#rankUnits").fill("81");await act("rank-prices");assert.match(await body(),/Awaiting stock/);
    for (const [candidate, expected] of [["511",/4\/5.+Different strength/],["unknown",/Unverified/]]) {
      await page.locator("#candidatePack").selectOption(candidate);
      await act("check-composition");assert.match(await body(),expected);assert.match(await body(),/Excluded from prices/);
      assert.equal(await page.locator('[data-do="rank-prices"]').count(),0);
    }
    if (new URL(url).protocol !== "file:") {
      await page.locator("#candidatePack").selectOption("23");
      await page.route("**/citizen-api/alternatives?*", route=>route.fulfill({status:503,body:"Unavailable"}));
      await act("check-composition");assert.match(await page.locator("#notice").innerText(),/Request failed/);
      assert.equal(await page.locator('[data-do="rank-prices"]').count(),0);
      await page.unroute("**/citizen-api/alternatives?*");
      await act("check-composition");assert.match(await body(),/5\/5/);
    }
    await go("read");await act("read");
    const rx=page.locator("#rx0"),original=await rx.inputValue();
    assert.match(original,/Paracetamol.+500.+15/i);
    await rx.fill("Unclear medicine");await act("approve");assert.match(await body(),/needs review/);
    await rx.fill(original);await act("approve");assert.match(await body(),/2 lines confirmed/);
    await go("review");await act("review");assert.match(await body(),/0 lines added/);
    await go("privacy");await act("mask");
    assert.match(await body(),/2 identifiers masked/);assert.doesNotMatch(await body(),/meera@example\.org|Meera Sharma/);
    assert.match(await body(),/500 mg tablet. Qty 15/);
    await go("context");await act("flag-kidney");await act("flag-allergy");await act("scheme");
    assert.match(await body(),/PM-JAY/);assert.match(await body(),/जाँच सूची/);
    await go("stock");await act("ask");await act("yes");assert.match(await body(),/₹56/);
    assert.match(await body(),/12 घंटे/);
    await go("trip");assert.match(await body(),/₹60/);assert.match(await body(),/₹4 left/);
    await page.locator("#fare").fill("0");await act("fare");assert.match(await body(),/₹12 left/);
    await act("hold");assert.match(await body(),/पुष्टि बाक़ी/);await act("accept");await act("route");assert.match(await body(),/90 मिनट/);
    await go("sheet");await page.locator("#units").fill("11");await act("sheet");assert.match(await body(),/₹13\.12/);
    assert.match(await body(),/₹22\.88/);
    await page.evaluate(()=>{window.print=()=>{}});
    await act("print");assert.match(await page.locator("#printout").textContent(),/2 × ₹6\.56/);
    await page.locator("#brand").selectOption("unknown");await act("sheet");assert.match(await body(),/Unmatched/);
    const downloadPromise=page.waitForEvent("download");
    await page.locator('a[download]').click();
    const zip=await downloadPromise;assert.equal(zip.suggestedFilename(),"offline-brand-index.zip");
    await go("liquid");assert.match(await body(),/₹26\.82/);assert.match(await body(),/20 mL left/);
    await page.locator("#concentration").selectOption("10");await act("liquid");assert.match(await body(),/comparison blocked/);
    await go("bill");assert.match(await body(),/Strength differs/);await act("bill");
    assert.match(await body(),/₹19\.53/);assert.match(await body(),/₹2\.47/);
    await page.locator("#billDate").fill("2024-01-01");await act("checkbill");assert.match(await body(),/Unverified/);
    await go("batch");await act("watch");await page.reload();await go("batch");await act("bulletin");assert.match(await body(),/Saved batch found/);
    await page.locator("#maker").selectOption("other");await act("batch");assert.match(await body(),/No match in loaded notice/);
    await go("cabinet");await act("war");await act("cab");assert.match(await body(),/Paracetamol appears twice/);assert.match(await body(),/Interaction to review/);
    await go("refill");await act("refill");assert.match(await body(),/within supply/);
    await page.locator("#arrival").selectOption("13");await act("refill");assert.match(await body(),/Too late/);
    await go("restock");await act("restock");assert.match(await body(),/8 packs/);assert.match(await body(),/₹18/);
    await page.reload();await go("restock");assert.match(await body(),/8 packs/);
    await page.locator("#count").fill("14");await act("restock");assert.match(await body(),/0 packs/);
    await act("district");assert.match(await body(),/1 of 3/);assert.match(await body(),/2 shops/);
    await go("voice");await act("voice");assert.match(await page.locator("#transcript").inputValue(),/500|पाँच सौ/);
    await page.locator("#transcript").fill("पैरासिटामोल 500 मिलीग्राम");await act("playquery");
    assert.equal(await page.locator("#transcript").inputValue(),"पैरासिटामोल 500 मिलीग्राम");
    await page.locator("#restart").click();await go("stock");await act("ask");await act("no");assert.match(await body(),/Sold-out report saved/);
    await go("trip");assert.doesNotMatch(await body(),/₹56/);
    await go("scale");assert.match(await body(),/Follow the pickup/);
    await act("scale-evidence");assert.match(await body(),/replay/i);await act("scale-pilot");assert.match(await body(),/cost per fill/);
    await page.getByRole("button",{name:"Diagram / आरेख"}).click();await page.locator("#motionPlate svg").waitFor();
    await go("close");assert.equal(await page.locator("#motionPlate").count(),0);
    assert.deepEqual(errors,[]);
    console.log(new URL(url).protocol==="file:"?"Offline case passed":"Local server case passed");
    await context.close();
  }
  const index=path.join(temp,"DawaGhar-offline-brands.html");
  execFileSync(process.env.PYTHON || "python",["-c","import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); open(sys.argv[2],'wb').write(z.read('DawaGhar-offline-brands.html'))",path.join(pkg,"offline-brand-index.zip"),index]);
  const offline=await browser.newContext({offline:true});const page=await offline.newPage();
  await page.goto(pathToFileURL(index).href);
  assert.match(await page.locator("#message").innerText(),/2,53,973/);
  await page.locator("#query").fill("Calpol");await page.locator("form button").click();assert.ok(await page.locator("#results article").count()>0);
  assert.match(await page.locator("#results").innerText(),/Paracetamol/i);
  console.log("Downloaded Indian brand index passed offline search");
} finally {
  await browser.close();
  assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
  assert.ok(path.basename(temp).startsWith("dawaghar-submission-"));
  fs.rmSync(temp,{recursive:true,force:true});
}
