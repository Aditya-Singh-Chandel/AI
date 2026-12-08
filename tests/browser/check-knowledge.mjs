import assert from "node:assert/strict";
import {chromium} from "playwright-core";

const base = process.env.DAWAGHAR_URL || "http://127.0.0.1:8766";
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXE});
try {
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  const page = await context.newPage();
  await page.goto(base + "/guide");
  await page.getByLabel("Medicine on the prescription").selectOption("paracetamol");
  await page.getByLabel("Patient age range").selectOption("2_to_3_months");
  await page.getByLabel("What would you like").fill("weight");
  await page.getByRole("button", {name: "Read medicine guide"}).click();
  await page.getByRole("heading", {name: "Ages 2 to under 3 months"}).waitFor();
  assert.equal(await page.getByRole("link", {name: "Paracetamol for children"}).getAttribute("href"),
    "https://www.nhs.uk/medicines/paracetamol-for-children/");
  await page.getByRole("button", {name: "हिन्दी"}).click();
  await page.getByRole("heading", {name: "2 से 3 महीने से कम उम्र"}).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.DAWAGHAR_GUIDE_SCREENSHOT) {
    await page.screenshot({path: process.env.DAWAGHAR_GUIDE_SCREENSHOT, fullPage: true});
  }
  await page.evaluate(async () => {await navigator.serviceWorker.ready;});
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.reload({waitUntil: "domcontentloaded"});
  await page.getByLabel("पर्चे पर लिखी दवा").selectOption("metformin");
  await page.getByLabel("मरीज़ की उम्र का दायरा").selectOption("18_to_65_years");
  const question = page.getByLabel("क्या समझना चाहते");
  await question.fill("रिलीज़");
  await page.getByRole("button", {name: "दवा की जानकारी पढ़ें"}).click();
  await page.getByText("सहेजी गई सार्वजनिक जानकारी के परिणाम।").waitFor();
  await page.getByRole("heading", {name: "सामान्य और धीरे दवा छोड़ने वाली गोलियाँ"}).waitFor();
  await question.fill("zzzzunknown");
  await page.getByRole("button", {name: "दवा की जानकारी पढ़ें"}).click();
  await page.getByText("चुनी हुई उम्र के लिए इस सवाल की जानकारी उपलब्ध नहीं है।", {exact: false}).waitFor();
  assert.equal(await page.locator(".finderPanel article").count(), 0);
  console.log("Medicine guide, cited age limits, Hindi narrow layout, offline ranking and abstention passed.");
} finally {
  await browser.close();
}
