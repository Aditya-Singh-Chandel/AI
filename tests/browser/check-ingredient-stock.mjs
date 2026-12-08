import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL;
assert.match(base??"",/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
  await page.goto(base+"/illness");
  const query=page.getByLabel("Illness or symptom");
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await page.getByRole("alert").getByText(/Enter an illness/).waitFor();
  await query.fill("डेंगू");
  assert.equal(await page.locator(".topic").count(),0);
  await query.press("Enter");
  await page.locator(".topic").first().click();
  await page.getByRole("heading",{name:"Dengue"}).waitFor();
  assert.equal(await page.getByRole("link",{name:"Read the NHS patient guide"}).getAttribute("href"),
    "https://www.nhs.uk/conditions/dengue/");
  await page.getByText("Prepare a note for my clinic visit").click();
  await page.getByRole("textbox").fill("Synthetic question for my appointment");
  const [note]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Download my visit note"}).click()]);
  assert.equal(note.suggestedFilename(),"clinic-visit.txt");
  await page.goBack();
  await page.locator(".topic").first().waitFor();
  await query.fill("asthma");
  assert.equal(await page.locator(".topic").count(),0);
  await page.goto(base+"/illness?topic=unknown");
  await page.getByText(/This topic link is unavailable/).waitFor();

  await page.goto(base);
  await page.locator("#medicineQuery").fill("Solvin Cold");
  await page.getByRole("button",{name:/^Solvin Cold Tablet/}).click();
  const comparison=page.getByRole("region",{name:"Ingredient comparison"});
  await comparison.getByText(/phenylephrine hydrochloride 10 mg/i).first().waitFor();
  await comparison.getByText(/Jan Aushadhi pack to ask about #1753/).waitFor();
  await comparison.getByText("Government schemes for these ingredients").click();
  await comparison.getByRole("link",{name:"Check scheme eligibility and documents"}).click();
  assert.ok(await page.getByLabel("Ingredient or presentation (English)").inputValue());

  const headers={"X-Partner":process.env.DAWAGHAR_TEST_INVITE};
  assert.ok(headers["X-Partner"]);
  const api=page.request;
  const shopName="Synthetic "+randomUUID();
  const published=await api.post(base+"/partner-api/profile",{headers,data:{name:shopName,address:"QA lane",
    latitude:25.44,longitude:81.84,pin:"211001",opted_in:true,phone:"+919000000008"}});
  assert.ok(published.ok());
  await page.goto(base+"/plan?example=1&pin=211001");
  const substitution=page.getByRole("checkbox",{name:"Include matching Jan Aushadhi packs and other brands for pharmacist review"});
  assert.ok(await substitution.isVisible());
  assert.equal(await substitution.isChecked(),false);
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  await page.getByRole("button",{name:"Check live stock for this list"}).click();
  const results=page.getByRole("region",{name:"Pharmacy results"});
  const article=results.locator(":scope > article").last();
  const offer=article.locator(".shopOffer").filter({hasText:shopName});
  await offer.waitFor({state:"attached"});
  if(!await offer.isVisible())await article.getByText(/Other pharmacy reports/).click();
  const [enquiry]=await Promise.all([page.waitForResponse(r=>r.url().endsWith("/citizen-api/check")),
    offer.getByRole("button",{name:"Ask pharmacy to check stock"}).click()]);
  assert.equal(enquiry.status(),200);
  const inbox=await (await api.get(base+"/partner-api/inbox",{headers})).json();
  const refresh=page.waitForResponse(r=>r.url().endsWith("/citizen-api/basket/refresh")&&r.status()===200);
  assert.ok((await api.post(base+"/partner-api/inbox/"+inbox[0].id,{headers,data:{available:true}})).ok());
  await refresh;
  await offer.getByText(/Pharmacist confirmed this quantity/).waitFor();
  assert.doesNotMatch(await results.innerText(),/Sample pharmacy [ABC]/);
  console.log("Passed submitted illness search, visit note, salt comparison, scheme link and live pharmacy reply.");
} finally { await browser.close(); }
