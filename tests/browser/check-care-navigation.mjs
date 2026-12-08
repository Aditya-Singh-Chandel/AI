import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base = process.env.DAWAGHAR_URL;
assert.match(base ?? "", /^http:\/\/127\.0\.0\.1:\d+$/, "Run against a disposable local server");
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXE});
try {
  const page = await browser.newPage({viewport: {width: 360, height: 800}, serviceWorkers: "block"});
  const account = await page.request.post(base + "/citizen-api/register", {
    data: {username: "care-" + randomUUID(), password: randomUUID()}
  });
  assert.ok(account.ok());
  await page.goto(base);
  const download = page.getByRole("link", {name: "Android app"});
  assert.equal(await download.getAttribute("href"), "/downloads/DawaGhar.apk");
  const text = "Example Clinic\nPatient: Example Person\nTab. Paracetamol 500 mg\nTab. Cetirizine 10 mg";
  await page.locator("#medicineQuery").evaluate((input, prescription) => {
    const data = new DataTransfer();
    data.setData("text", prescription);
    input.dispatchEvent(new ClipboardEvent("paste", {clipboardData: data, bubbles: true, cancelable: true}));
  }, text);
  await page.getByRole("button", {name: "Save reviewed prescription"}).click();
  assert.equal(page.url(), base + "/records");
  const fields = page.getByLabel("Confirmed name and strength");
  await fields.nth(1).waitFor();
  const names = await fields.evaluateAll(nodes => nodes.map(node => node.value));
  assert.match(names[0], /Paracetamol 500 mg/i);
  assert.match(names[1], /Cetirizine 10 mg/i);
  assert.doesNotMatch(names.join(" "), /clinic|patient|example/i);
  const current = async () => (await (await page.request.get(base + "/citizen-api/records")).json()).records;
  assert.deepEqual(await current(), []);
  await page.getByRole("button", {name: "Save prescription", exact: true}).click();
  await page.getByText("Prescription saved.", {exact: true}).waitFor();
  const records = await current();
  assert.equal(records.length, 1);
  assert.deepEqual(records[0].medicines.map(row => row.name), names);
  await page.goBack();
  await page.getByRole("link", {name: "Health library"}).click();
  await page.getByRole("link", {name: "Medicine guide",exact:true}).click();
  await page.getByLabel("Medicine on the prescription").waitFor();
  assert.equal(page.url(), base + "/guide");
  console.log("Verified Android installer link, medicine-only handoff, explicit save and guide navigation.");
} finally {
  await browser.close();
}
