import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL;
assert.match(base??"",/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const page=await browser.newPage({viewport:{width:360,height:820},serviceWorkers:"block"});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(base);
  await page.getByRole("link",{name:"Try sample stock"}).click();
  await page.getByLabel("Area PIN code").fill("221001");
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  await page.getByRole("heading",{name:"Where each medicine is available"}).waitFor();
  const results=page.getByRole("region",{name:"Pharmacy results"});
  assert.match(await results.innerText(),/2 \/ 2 medicines covered in this example/);
  assert.equal(await results.locator('a[href^="tel:"],a[href*="maps"],a[href*="wa.me"]').count(),0);
  assert.equal(await results.getByRole("button",{name:/hold/}).count(),0);
  await page.getByLabel("Area PIN code").fill("999999");
  assert.equal(await results.count(),0);
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  await page.getByText(/outside the sample UP directory/).waitFor();
  await page.getByLabel("Area PIN code").fill("226001");
  await page.getByLabel("Live pharmacy reports").check();
  await page.getByRole("button",{name:"Compare pharmacies",exact:true}).click();
  await page.getByRole("heading",{name:"Jan Aushadhi centres"}).waitFor();
  assert.doesNotMatch(await results.innerText(),/Sample pharmacy [ABC]/);

  await page.getByRole("link",{name:"Health library"}).click();
  await page.getByLabel("Illness or symptom",{exact:true}).fill("बुखार");
  assert.equal(await page.locator(".topic").count(),0);
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await page.locator(".topic").first().waitFor();
  assert.equal(await page.locator(".topic").count(),2);
  await page.locator(".topic").first().click();
  assert.equal(await page.getByRole("link",{name:"Read the NHS patient guide"}).getAttribute("href"),"https://www.nhs.uk/symptoms/fever-in-adults/");
  await page.getByRole("link",{name:"Back to illness search"}).click();
  await page.getByLabel("Illness or symptom",{exact:true}).fill("unlisted topic");
  await page.getByLabel("Illness or symptom",{exact:true}).press("Enter");
  await page.getByText(/No matching topic/).waitFor();

  await page.getByRole("link",{name:"My cabinet"}).click();
  await page.getByRole("button",{name:"Register",exact:true}).click();
  await page.getByLabel("Account ID").fill("flow-"+randomUUID());
  await page.getByLabel(/Password/).fill(randomUUID());
  await page.getByRole("button",{name:"Create account"}).click();
  await page.getByRole("button",{name:"Add a prescription"}).click();
  await page.getByLabel("Confirmed name and strength").fill("Synthetic refill line");
  await page.getByRole("button",{name:"Save prescription",exact:true}).click();
  await page.getByRole("link",{name:"Open refill tracker"}).click();
  await page.getByRole("button",{name:"Update stock count"}).click();
  await page.getByLabel("Amount at home").fill("13");
  await page.getByLabel("Counted in").selectOption("tablet");
  await page.getByLabel(/Existing daily use/).fill("2");
  await page.getByRole("button",{name:"Save count"}).click();
  await page.getByText("6 full days left").waitFor();
  await page.reload();
  await page.getByText("6 full days left").waitFor();
  await page.getByRole("button",{name:"Find pharmacies"}).click();
  assert.equal(await page.getByLabel("Medicine as written").inputValue(),"Synthetic refill line");
  await page.goto(base+"/medicines");
  assert.equal(await page.getByRole("heading",{name:"Synthetic refill line"}).count(),0);
  await page.getByRole("link",{name:"Account",exact:true}).click();
  await page.getByRole("button",{name:"Sign out"}).click();
  await page.goto(base+"/refills");
  await page.getByLabel("Account ID").waitFor();
  assert.doesNotMatch(await page.locator("main").innerText(),/Synthetic refill line/);
  await page.getByRole("button",{name:"हिन्दी"}).click();
  for(const path of ["/","/plan","/records","/refills","/medicines","/account","/illness","/guide","/directory","/programmes"]){
    await page.goto(base+path);
    await page.locator("main").waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"),"hi");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path);
  }
  assert.deepEqual(errors,[]);
  await page.goto(base+"/partners.html");
  await page.locator("#publicLink").click();
  assert.equal(page.url(),base+"/");
  await page.locator("#medicineQuery").waitFor();
  console.log("Passed guest pharmacy comparison, bilingual illness navigation and private refill journey.");
} finally {
  await browser.close();
}
