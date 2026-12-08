import assert from "node:assert/strict";
import path from "node:path";
import {mkdir} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL||"http://127.0.0.1:8766";
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const page=await browser.newPage({viewport:{width:360,height:800},serviceWorkers:"block"});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(base+"/records");
  const authTab=page.waitForEvent("popup");
  await page.getByRole("link",{name:"Open account in a new tab, then return here"}).click();
  const login=await authTab;
  await login.getByRole("button",{name:"Register",exact:true}).click();
  const username="check-"+randomUUID();
  await login.getByLabel("Account ID").fill(username);
  await login.getByLabel(/Password/).fill("synthetic-test-password");
  await login.getByRole("button",{name:"Create account"}).click();
  await login.getByRole("button",{name:"Sign out"}).waitFor();
  await login.close();
  await page.bringToFront();
  await page.getByRole("button",{name:"Add a prescription",exact:true}).click({timeout:12000});
  await page.getByLabel("Confirmed name and strength").fill("Synthetic tablet");
  await page.getByText("Track medicine left at home",{exact:true}).click();
  await page.getByLabel("Amount counted").fill("20");
  await page.getByLabel("Counted in",{exact:true}).selectOption("tablet");
  await page.getByLabel(/Your existing daily use/).fill("2");
  await page.getByRole("button",{name:"Add another medicine"}).click();
  await page.getByLabel("Confirmed name and strength").last().fill("Synthetic capsule");
  await page.getByText("Patient details (optional)",{exact:true}).click();
  await page.getByLabel(/Age range when prescribed/).selectOption("65_plus");
  await page.getByLabel("What problem did you report?").fill("बुखार");
  await page.getByRole("button",{name:"Save prescription",exact:true}).click();
  const record=page.locator("article").filter({hasText:"Synthetic capsule"});
  await record.waitFor();
  assert.match(await record.innerText(),/10 full days/);
  await page.getByText("Find a past medicine or problem",{exact:true}).click();
  await page.getByLabel("Search your own records",{exact:true}).fill("fever");
  await page.getByLabel("Age range",{exact:true}).selectOption("65_plus");
  await page.getByRole("button",{name:"Search records"}).click();
  await page.getByRole("link",{name:"Synthetic capsule"}).waitFor();
  await page.getByRole("button",{name:"हिन्दी"}).click();
  await page.getByRole("heading",{name:"मेरे पर्चे"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.DAWAGHAR_SCREENSHOT_DIR){
    await mkdir(process.env.DAWAGHAR_SCREENSHOT_DIR,{recursive:true});
    await page.screenshot({path:path.join(process.env.DAWAGHAR_SCREENSHOT_DIR,"records-hi-360.png"),fullPage:true});
  }
  await record.getByRole("button",{name:"पर्चा हटाएँ"}).click();
  await record.getByRole("button",{name:"हटाने की पुष्टि करें"}).click();
  await record.waitFor({state:"detached"});
  assert.deepEqual(errors,[]);
  console.log("Passed new-tab registration, two saved medicines, refill estimate, age-filtered bilingual recall, narrow Hindi layout and deletion.");
} finally {await browser.close();}
