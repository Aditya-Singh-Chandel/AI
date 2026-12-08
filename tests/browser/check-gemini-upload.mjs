import assert from "node:assert/strict";
import {chromium} from "playwright-core";
const base=process.env.DAWAGHAR_URL;
assert.ok(base?.startsWith("http://127.0.0.1:"),"Use the disposable local test server");
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try{
  const page=await browser.newPage({serviceWorkers:"block"});
  await page.goto(base);
  const png=await page.evaluate(()=>{
    const image=document.createElement("canvas");image.width=1200;image.height=340;
    const ctx=image.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,image.width,image.height);
    ctx.font="46px Arial";ctx.fillStyle="black";
    ctx.fillText("Paracetamol 500 mg tablets",36,96);ctx.fillText("Azithromycin 250 mg tablets",36,208);
    return image.toDataURL().split(",")[1];
  });
  await page.getByRole("button",{name:"Read a prescription photo"}).click();
  await page.locator('dialog input[type=file]').setInputFiles({name:"synthetic-prescription.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  const response=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().includes("/api/read-label?cloud=true"),{timeout:70000});
  await page.getByRole("button",{name:"Send this photo to Gemini"}).click();
  const r=await response;
  assert.equal(r.status(),200,await r.text());
  const draft=await r.json();
  assert.equal(draft.lines.length,2);
  assert.match(draft.lines[0].text,/Paracetamol\s+500\s*mg\s+tablets?/i);
  assert.match(draft.lines[1].text,/Azithromycin\s+250\s*mg\s+tablets?/i);
  await page.getByRole("button",{name:/Search reviewed medicines/}).click();
  assert.equal(await page.locator(".rxQueue [aria-pressed]").count(),2);
  console.log("One click sent the generated two-line photo to Gemini. 2/2 names, 2/2 strengths with units and 2/2 dosage forms matched; two independent review lines.");
}finally{await browser.close();}
