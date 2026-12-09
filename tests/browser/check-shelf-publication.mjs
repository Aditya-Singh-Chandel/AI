import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright-core";

const base = process.env.DAWAGHAR_URL;
const card = fileURLToPath(new URL("../../samples/synthetic-shelf-count.png", import.meta.url));
const shopName = "Gomti Care worked example";
const pin = "226010";
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE, headless:true});
const mobile = {viewport:{width:390,height:844}, isMobile:true, hasTouch:true};

async function openBuyer() {
  const context = await browser.newContext(mobile);
  const page = await context.newPage();
  await page.goto(base);
  const search = page.getByRole("button", {name:"Search", exact:true});
  await search.locator("..").locator("input").fill("Calpol 500mg Tablet");
  await search.click();
  const result = page.locator("button.medicineRow").filter({has:page.getByText("Calpol 500mg Tablet", {exact:true})});
  await result.first().click();
  const selected = page.getByRole("region", {name:"Selected medicine"});
  await selected.getByText(/India brand index/).waitFor();
  const availability = selected.locator(".availability");
  await availability.getByLabel("Area PIN code").fill(pin);
  return {page, availability};
}

async function readOffer(buyer) {
  const response = buyer.page.waitForResponse(r => r.url().includes("/citizen-api/nearby?"));
  await buyer.availability.getByRole("button", {name:"Check pharmacies"}).click();
  const reply = await response;
  assert.equal(new URL(reply.url()).searchParams.get("reference"), "in:33928");
  const stores = await reply.json();
  return stores.find(s => s.name === shopName);
}

try {
  const desk = await browser.newPage();
  await desk.goto(`${base}/partners.html#${process.env.DAWAGHAR_TEST_SHOP}`);
  const profile = desk.locator("#profile");
  const listing = {name:shopName, address:"Demo counter, Gomti Nagar", pin, phone:"+919000000001", latitude:"26.8560", longitude:"81.0110"};
  for (const [field,value] of Object.entries(listing)) {
    await profile.locator(`[name=${field}]`).fill(value);
  }
  await profile.locator("[name=consent]").check();
  await profile.getByRole("button", {name:"Save listing"}).click();
  await desk.waitForFunction(() => document.querySelector("#feedback").textContent.includes("Listing saved"));
  const buyer = await openBuyer();
  assert.equal((await readOffer(buyer)).status, "unconfirmed");
  const shelf = desk.locator("section").filter({has:desk.getByRole("heading", {name:"Photograph a shelf count"})}).last();
  await shelf.locator('input[type=file]').setInputFiles(card);
  await shelf.getByRole("button", {name:"Read locally"}).click();
  const rows = shelf.locator("article");
  await rows.first().waitFor({timeout:30000});
  const raw = await rows.locator("strong").allTextContents();
  assert.ok(raw.some(value => /calpol|33928/i.test(value)), "The local reader produced a recognizable piece of the card.");
  for (let i = await rows.count() - 1; i > 0; i--) {
    await rows.nth(i).getByRole("button", {name:"Exclude this row"}).click();
  }
  const row = rows.first();
  await row.getByLabel("Exact PMBI code or in: reference").fill("in:33928");
  await row.getByLabel("Units per pack").fill("15");
  await row.getByLabel("Available packs").fill("4");
  await row.getByLabel("Rupees per pack").fill("36.00");
  const publish = shelf.getByRole("button", {name:"Publish checked rows together"});
  await publish.click();
  await desk.waitForFunction(() => document.querySelector("#feedback").textContent.includes("check each row"));
  assert.equal((await readOffer(buyer)).status, "unconfirmed");
  await row.getByRole("checkbox").check();
  await publish.click();
  await desk.waitForFunction(() => document.querySelector("#feedback").textContent.includes("Reviewed stock published"));
  const observation = desk.locator("#results article").first();
  assert.match(await observation.innerText(), /4\s*×\s*15.*₹36/s);
  for (const viewer of [buyer, await openBuyer()]) {
    const offer = await readOffer(viewer);
    assert.deepEqual([offer.status, offer.price], ["available", 3600]);
    const listing = viewer.availability.locator("article").filter({hasText:shopName});
    await listing.getByRole("button", {name:/90-minute pickup hold/}).waitFor();
    assert.match(await listing.innerText(), /₹36 per pack/);
  }
  console.log("The unchecked shelf stayed unreported. A reviewed 4 × 15 update at 3600 paise reached the buyer and a fresh mobile session.");
} finally {
  await browser.close();
}
