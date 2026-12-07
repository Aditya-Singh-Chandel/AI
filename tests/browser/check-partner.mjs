import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.DAWAGHAR_URL;
const token = process.env.DAWAGHAR_TEST_INVITE;
assert.ok(base && token, "Use tests/verify.py to provision the disposable pharmacy");
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXE});
try {
  const desk = await browser.newPage();
  await desk.goto(base + "/partners.html#" + token);
  const profile = desk.locator("#profile");
  for (const [key, value] of Object.entries({
    name: "Browser fixture pharmacy", address: "Example street", pin: "226019",
    phone: "+919000000001", latitude: "26.85", longitude: "81.01"
  })) await profile.locator(`[name="${key}"]`).fill(value);
  await profile.locator("[name=consent]").check();
  await profile.getByRole("button").click();
  await desk.getByText("Listing saved.").waitFor();
  const csv = "product_id,tablets_per_pack,packs_available,pack_price_inr\n0,6,5,13.25\n1,10,2,8.50";
  await desk.locator("#file").setInputFiles({name: "stock.csv", mimeType: "text/csv", buffer: Buffer.from(csv)});
  await desk.locator("#upload").click();
  await desk.getByText("Stock observations saved · 2").waitFor();

  const buyer = await browser.newContext({permissions: ["geolocation"],
    geolocation: {latitude: 26.85, longitude: 81.01}});
  const page = await buyer.newPage();
  await page.goto(base + "/partners.html");
  await page.locator("[name=pin]").fill("226019");
  await page.locator("[name=units]").fill("7");
  await page.locator("#geo").click();
  await page.getByText(/Location ready/).waitFor();
  const search = page.locator("#finder .primary");
  await search.click();
  await page.getByRole("heading", {name: "Browser fixture pharmacy"}).waitFor();
  await page.locator("#results .total").filter({hasText: "₹26.5"}).waitFor();
  await page.locator("#results").getByText("Example street · 0 km").waitFor();
  assert.equal(await page.locator('#results a[href^="tel:"]').getAttribute("href"), "tel:+919000000001");
  await page.getByRole("button", {name: "Add another medicine"}).click();
  await search.click();
  await page.getByRole("heading", {name: "Fewest stops · ₹35"}).waitFor();
  await page.getByRole("heading", {name: "Lowest total · ₹35"}).waitFor();
  await profile.locator("[name=consent]").uncheck();
  await profile.getByRole("button").click();
  await desk.getByText("Listing saved.").waitFor();
  await search.click();
  await page.getByText("No complete recently confirmed basket in this PIN.").waitFor();
  assert.equal(await page.getByRole("heading", {name: "Browser fixture pharmacy"}).count(), 0);
  console.log("Passed private partner desk, public consent, CSV upload, geolocation, whole-pack quote, basket and withdrawal.");
} finally {
  await browser.close();
}
