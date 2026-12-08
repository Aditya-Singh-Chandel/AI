import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.DAWAGHAR_URL || "http://127.0.0.1:8766";
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXE});
let screens = 0;
async function inspect(page, name) {
  const problems = await page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push("page wider than viewport");
    const host = document.querySelector("dialog[open]") || document;
    const controls = [...host.querySelectorAll("a[href],button,input,select,summary")]
      .filter(el => el.checkVisibility() && el.getBoundingClientRect().width > 0)
      .map(el => ({name: el.id || el.textContent.trim(), rect: el.getBoundingClientRect()}));
    for (const [index, {name, rect}] of controls.entries()) {
      if (rect.left < -1 || rect.right > innerWidth + 1) problems.push(name + " outside viewport");
      for (const other of controls.slice(index + 1)) {
        if (Math.min(rect.right,other.rect.right)-Math.max(rect.left,other.rect.left)>2 &&
            Math.min(rect.bottom,other.rect.bottom)-Math.max(rect.top,other.rect.top)>2)
          problems.push(name + " overlaps " + other.name);
      }
    }
    return problems;
  });
  assert.deepEqual(problems, [], name);
  screens++;
}
try {
  for (const width of [320,390,768,1440]) {
    for (const lang of ["en","hi"]) {
      const page = await browser.newPage({viewport:{width,height:900},serviceWorkers:"block"});
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.addInitScript(lang => {localStorage.lang = lang;}, lang);
      const check = name => inspect(page, [width,lang,name].join(" "));
      await page.goto(base);
      await page.locator("#medicineQuery").waitFor();
      assert.equal(await page.locator(".medicineRow").count(),0);
      assert.doesNotMatch(await page.locator("body").innerText(),/paracetamol|cetirizine|पैरासिटामोल|सेटिरिज़िन/i);
      await check("new visitor homepage");
      if(lang==="hi" && width===390 && process.env.DAWAGHAR_HOME_SCREENSHOT)
        await page.screenshot({path:process.env.DAWAGHAR_HOME_SCREENSHOT});
      if(width===390){
        const draft="Xalatan 0.005%";
        await page.route("**/api/read-label?**",route=>route.fulfill({json:{text:draft,lines:[{text:draft,confidence:"low"}]}}));
        await page.locator(".photoButton").click();
        await page.locator("dialog input[type=file]").setInputFiles("samples/synthetic-label-500mg.png");
        await page.locator("dialog button").filter({hasText:/^Read label$|^लेबल पढ़ें$/}).click();
        await page.locator("dialog .solid").click();
        await page.locator(".confidenceHelp").waitFor();
        assert.equal(await page.locator(".medicineRow").count(),0);
        if(lang==="hi"&&process.env.DAWAGHAR_RX_SCREENSHOT)
          await page.locator(".confidenceHelp").screenshot({path:"docs/hackathon/confidence-hi-390.png"});
        await page.locator('[name="corrected"]').fill(draft);
        await page.locator(".confidenceHelp form > .solid").first().click();
        await page.locator(".medicineRow").filter({hasText:"Xalatan Eye Drop"}).waitFor();
        await page.locator(".rxQueue > .textBtn").click();
        await page.unroute("**/api/read-label?**");
      }
      await page.locator(".photoButton").click();
      await page.locator("dialog textarea").fill("G. Azopt 5 mg G. Combigan 2 mg G. Xalatan 0.005%");
      await page.locator("dialog .solid").click();
      const lines = page.locator(".rxQueue [aria-pressed]");
      assert.equal(await lines.count(),3);
      await lines.nth(0).getByText(lang==="hi"?"शक्ति जाँचें":"Verify strength").waitFor();
      await lines.nth(1).click();
      await page.locator(".medicineRow").filter({hasText:"Combigan Ophthalmic Solution"}).waitFor();
      await lines.nth(2).click();
      await page.locator(".medicineRow").filter({hasText:"Xalatan Eye Drop"}).waitFor();
      await check("reviewed prescription");
      if(lang==="hi" && width===390 && process.env.DAWAGHAR_RX_SCREENSHOT)
        await page.screenshot({path:process.env.DAWAGHAR_RX_SCREENSHOT});
      await page.locator(".rxQueue > .textBtn").click();
      await page.locator("#medicineQuery").fill("Xalatan ?");
      await page.locator(".medicineInput button").click();
      await page.locator(".confidenceHelp").waitFor();
      assert.equal(await page.locator(".medicineRow").count(),0);
      await page.locator(".confidenceHelp summary").click();
      await page.locator(".confidenceHelp .availability input").waitFor();
      await page.locator('[name="corrected"]').fill("Xalatan Eye Drop");
      await page.locator(".confidenceHelp form > .solid").first().click();
      await page.locator(".medicineRow").filter({hasText:"Xalatan Eye Drop"}).waitFor();
      assert.equal(await page.locator(".confidenceHelp").count(),0);
      await page.locator("#medicineQuery").fill("atorvastatin 10mg");
      await page.locator(".medicineRow").filter({hasText:"#266"}).click();
      assert.equal(await page.getByRole("button",{name:/sign in|साइन इन/i}).count(),0);
      await page.getByRole("button",{name:lang==="hi"?"मेरी सूची में सहेजें":"Save to my medicines",exact:true}).click();
      await page.reload();
      await page.getByRole("link",{name:lang==="hi"?"मेरी अलमारी":"My cabinet",exact:true}).click();
      await page.getByRole("link",{name:lang==="hi"?"मेरी दवाएँ":"My medicines",exact:true}).click();
      const savedName=page.locator("article").filter({hasText:/Atorvastatin/i});
      await savedName.getByRole("button",{name:lang==="hi"?"दुकानें खोजें":"Find pharmacies"}).click();
      await page.getByLabel(lang==="hi"?"लिखा हुआ दवा का नाम":"Medicine as written").first().waitFor();
      await page.goto(base+"/medicines");
      await savedName.getByRole("button",{name:lang==="hi"?"हटाएँ":"Remove"}).click();
      await savedName.waitFor({state:"detached"});
      await page.goto(base);
      await page.locator("#medicineQuery").fill("266");
      await page.locator(".medicineRow").filter({hasText:"#266"}).click();
      await page.locator(".availability input").fill("226010");
      await page.locator(".availability button").click();
      await page.locator(".availability [aria-live] > *").first().waitFor();
      await check("personal medicine search");
      await page.goto(base+'/?example=1');
      await page.locator("#sample").waitFor();
      await check("finder");
      await page.locator("#search").fill("पैरासिटामोल ५०० मि.ग्रा.");
      assert.equal(await page.locator("#matches [data-add]").count(), 1);
      await page.locator("#search").fill("Paracetamol 50 mg");
      assert.equal(await page.locator("#matches [data-add]").count(), 0);
      await page.locator("#sample").click();
      await page.locator(".decision h3").waitFor();
      await check("basket");
      await page.locator("#schemes").click();
      await page.locator("#officialRows").waitFor();
      await page.locator("#official").fill("पैरासिटामोल ५०० मि.ग्रा.");
      await page.locator("#officialRows .entry").filter({hasText:"#23"}).waitFor();
      await check("programmes");
      await page.locator("#close").click();
      for (const tool of ["scan","strip"]) {
        await page.locator("#" + tool).click();
        await page.locator("#photo").waitFor();
        await check(tool);
        if (tool === "scan") {
          await page.locator("#photo").setInputFiles("samples/synthetic-label-500mg.png");
          await page.locator(".scanFrame + details summary").click();
          await page.locator(".scanFrame + details input[type=range]").first().fill("15");
          await check("handwriting region");
          if (lang === "hi" && width === 390 && process.env.DAWAGHAR_LAYOUT_SCREENSHOT) {
            await page.locator(".scanFrame").scrollIntoViewIfNeeded();
            await page.screenshot({path:process.env.DAWAGHAR_LAYOUT_SCREENSHOT});
          }
          await page.locator("#manualPhoto").click();
          await check("manual photo review");
        }
        await page.locator("#close").click();
      }
      await page.locator("[data-first]").fill("16");
      await page.locator("[data-extra]").fill("12");
      await page.locator("[data-budget]").fill("70");
      await page.waitForFunction(()=>document.querySelector(".decision strong")?.textContent.includes("₹6"));
      await page.locator(".summary button").filter({hasText:/public counter|सरकारी केंद्र/}).click();
      const form=page.locator(".counterForm");
      assert.equal(await form.locator("[name=first]").inputValue(),"16");
      assert.equal(await form.locator("[name=extra]").inputValue(),"12");
      await form.locator(".counterRow input").nth(1).fill("5");
      for(const [field,value] of Object.entries({charge:"0",first:"16",extra:"12",counterFare:"8"}))
        await form.locator("[name="+field+"]").fill(value);
      await form.locator(".primary").click();
      await page.locator(".comparisonDelta").filter({hasText:"₹10"}).waitFor();
      assert.equal(await page.locator(".routeAmount").last().textContent(),"₹66");
      const downloaded=page.waitForEvent("download");
      await page.locator(".routeCard button").last().click();
      const stream=await (await downloaded).createReadStream();
      const chunks=[];
      for await(const chunk of stream)chunks.push(chunk);
      assert.match(Buffer.concat(chunks).toString("utf8"), /₹66/);
      await check("public counter comparison");
      if(lang==="hi" && width===390 && process.env.DAWAGHAR_COUNTER_SCREENSHOT)
        await page.locator(".comparisonDelta").locator("..").screenshot({path:process.env.DAWAGHAR_COUNTER_SCREENSHOT});
      await form.locator("[name=counterFare]").fill("50");
      assert.equal(await page.locator(".routeAmount").count(),0,"Changing fare invalidates the old comparison");
      await page.goBack();
      await page.locator(".decision h3").waitFor();
      const desk = await page.locator("#desk").getAttribute("href");
      await page.goto(base + desk);
      await page.locator("#main h1").waitFor();
      await check("chemist desk");
      await page.goto(base + "/judge.html");
      await page.locator(".decision h3").waitFor();
      await page.locator("[data-extra]").fill("28");
      await page.locator("[data-budget]").fill("100");
      await page.waitForFunction(() => document.querySelector(".decision strong")?.textContent.includes("24"));
      await page.locator(".trip summary").click();
      await check("walkthrough");
      await page.locator("#yes").click();
      await page.waitForFunction(() => document.querySelector("#impact").textContent.includes("56"));
      await page.locator("#reset").click();
      await page.waitForFunction(() => document.querySelector("[data-extra]")?.value === "0");
      const district = await page.locator("#district").getAttribute("href");
      await page.goto(base + district);
      await page.locator("#head th").first().waitFor();
      await check("district");
      await page.goto(base + "/partners.html");
      await page.locator("#content button").first().waitFor();
      await check("partners");
      await page.locator("[name=pin]").fill("226010");
      await page.locator("#finder select").selectOption("4");
      await page.locator("#language").click();
      assert.equal(await page.locator("[name=pin]").inputValue(),"226010");
      assert.equal(await page.locator("#finder select").inputValue(),"4");
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  console.log(screens + " bilingual layout checks passed, including basket repricing and reset.");
} finally { await browser.close(); }
