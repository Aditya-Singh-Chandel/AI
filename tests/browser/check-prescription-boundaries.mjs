import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base = process.env.DAWAGHAR_URL;
assert.ok(base?.startsWith("http://127.0.0.1:"), "Use the verifier's disposable server");
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const page = await browser.newPage({serviceWorkers:"block"});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const query of ["Clonazepam 0,5 mg", "Clonazepam ०,५ मिलीग्राम"]) {
    await page.goto(base);
    const search = page.getByRole("searchbox");
    await search.fill(query);
    await search.press("Enter");
    const pack = page.getByRole("button", {name:/Pack.*#319\b/});
    await pack.waitFor();
    assert.match(await pack.innerText(), /0\.5\s*mg/i);
    assert.equal(await page.getByRole("heading", {name:"Your prescription"}).count(), 0);
  }
  await page.getByRole("searchbox").fill("701");
  await page.getByRole("button", {name:/Pack.*#701\b/}).click();
  await page.getByText(/PMBI price pending/).waitFor();
  assert.doesNotMatch(await page.getByRole("region", {name:"Selected medicine"}).innerText(), /₹0(?:\D|$)/);
  await page.getByRole("button", {name:"हिन्दी"}).click();
  await page.getByText(/पीएमबीआई एमआरपी लंबित/).waitFor();
  await page.getByRole("button", {name:"English"}).click();

  await page.goto(base);
  await page.locator(".photoButton").click();
  const draft = "Amoxicillin 125 mg per 5 ml oral suspension Qty 30 mL";
  await page.locator("dialog textarea").evaluate((field, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text", text);
    field.dispatchEvent(new ClipboardEvent("paste", {bubbles:true, cancelable:true, clipboardData}));
  }, "Rx:\n" + draft);
  const review = page.getByRole("button", {name:"Search reviewed medicines (1)", exact:true});
  await review.waitFor();
  assert.equal(await page.locator("dialog textarea").inputValue(), draft);
  const lookup = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === "/citizen-api/references" && /amoxicillin/i.test(url.searchParams.get("q"));
  });
  await review.click();
  const query = new URL((await lookup).url()).searchParams.get("q");
  assert.match(query, /125/);
  assert.doesNotMatch(query, /qty|30/i);

  const account = {username:"audit-" + randomUUID(), password:randomUUID()};
  const api = page.context().request;
  const signedIn = await api.post(base + "/citizen-api/register", {data:account});
  assert.equal(signedIn.status(), 201);
  const id = randomUUID();
  const url = base + "/citizen-api/records/" + id;
  const created = await api.post(base + "/citizen-api/records", {data:{
    id, medicines:[{name:"Synthetic counted medicine", unit:"tablet", stock_units:"12", daily_use:"2"}]
  }});
  assert.equal(created.status(), 201);
  await page.goto(base + "/records");
  await page.getByRole("button", {name:"Edit or update stock"}).click();
  const daily = page.getByLabel(/Your existing daily use/);
  assert.equal(await daily.inputValue(), "2");
  await page.getByLabel("Counted in", {exact:true}).selectOption("pack");
  assert.equal(await daily.inputValue(), "");
  await page.getByRole("button", {name:"Save prescription",exact:true}).click();
  await page.getByRole("button", {name:"Edit or update stock"}).waitFor();
  const updated = await (await api.get(url)).json();
  assert.equal(updated.revision, 2);
  assert.equal(updated.medicines[0].unit, "pack");
  assert.equal(updated.medicines[0].daily_use, null);
  assert.equal(updated.medicines[0].estimate, null);
  assert.deepEqual(errors, []);
  console.log("Verified decimal-comma searches, pending prices in both languages, and persisted rate clearing after a unit change.");
} finally {
  await browser.close();
}

