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
      await page.locator("#sample").waitFor();
      await check("finder");
      await page.locator("#sample").click();
      await page.locator(".decision h3").waitFor();
      await check("basket");
      await page.locator("#schemes").click();
      await page.locator("#officialRows").waitFor();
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
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  console.log(screens + " bilingual layout checks passed, including basket repricing and reset.");
} finally { await browser.close(); }
