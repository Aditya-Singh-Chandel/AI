import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.DAWAGHAR_URL || "http://127.0.0.1:8766";
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXE});
try {
  const page = await browser.newPage({serviceWorkers: "block"});
  await page.goto(base);
  const lines = [
    {text: "Xalatan 0.005%", confidence: "low"},
    {text: "Combigan 2 mg", confidence: "medium"},
    {text: "Paracetamol", confidence: "high"}
  ];
  await page.route("**/api/read-label?**", route => route.fulfill({json: {
    text: lines.map(line => line.text).join("\n"), lines
  }}));
  await page.locator(".photoButton").click();
  await page.locator("dialog input[type=file]").setInputFiles("samples/synthetic-label-500mg.png");
  await page.getByRole("button", {name: "Read label", exact: true}).click();
  for (const [index, level] of ["Low", "Medium", "High"].entries()) {
    await page.locator("dialog p").filter({hasText: lines[index].text})
      .filter({hasText: "Reading confidence · " + level}).waitFor();
  }
  await page.getByRole("button", {name: /Search reviewed medicines/}).click();
  await page.locator(".confidenceHelp").waitFor();
  assert.equal(await page.locator(".medicineRow").count(), 0);
  await page.locator(".rxQueue [aria-pressed]").nth(1).click();
  await page.locator(".medicineRow").filter({hasText: "Combigan"}).first().waitFor();
  await page.getByText("Catalogue match confidence · Partial").waitFor();
  await page.locator(".rxQueue [aria-pressed]").nth(2).click();
  await page.locator(".confidenceHelp").waitFor();
  assert.equal(await page.locator(".medicineRow").count(), 0, "Missing strength requires review even with high OCR confidence");
  await page.locator(".rxQueue > .textBtn").click();
  await page.locator("#medicineQuery").fill("Atorvastatin Tablets IP 10mg");
  await page.getByText("Catalogue match confidence · High").waitFor();

  await page.goto(base + "/?example=1");
  await page.evaluate(() => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;
  });
  await page.locator("#voice").click();
  await page.getByText("Voice unavailable. Type the medicine name.").waitFor();
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        window.recognitionLanguage = this.lang;
        this.onresult({results: [[{transcript: "Paracetamol 650 mg"}]]});
      }
    };
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, "speechSynthesis", {value: {
      cancel() {}, speak(message) { window.spokenQuote = {lang: message.lang, text: message.text}; }
    }});
  });
  await page.locator("#voice").click();
  assert.equal(await page.evaluate(() => window.recognitionLanguage), "hi-IN");
  await page.locator('#matches [data-add="2"]').waitFor();
  await page.locator("#sample").click();
  await page.locator("#listen").click();
  const quote = await page.evaluate(() => window.spokenQuote);
  assert.equal(quote.lang, "hi-IN");
  assert.match(quote.text, /76/);
  console.log("Passed per-line reading confidence, catalogue match confidence, Hindi voice controls and fallback.");
} finally {
  await browser.close();
}
