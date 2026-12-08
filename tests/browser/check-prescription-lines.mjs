import assert from "node:assert/strict";
import {chromium} from "playwright-core";

const base = process.env.DAWAGHAR_URL;
assert.ok(base?.startsWith("http://127.0.0.1:"), "Use a disposable local server");
const rows = ["Synthetic Clinic", "Patient: Example Person", "Diagnosis: seasonal symptoms",
  "1. Paracetamol 500 mg tablets", "2. Cetirizine 10 mg tablets BD", "Follow up in 5 days"];
const expected = ["Paracetamol 500 mg tablets", "Cetirizine 10 mg tablets"];
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE});
try {
  const page = await browser.newPage({serviceWorkers:"block",viewport:{width:390,height:844}});
  const queries = [];
  page.on("request",request=>{
    const url = new URL(request.url());
    if (url.pathname === "/citizen-api/references") queries.push(url.searchParams.get("q"));
  });
  async function paste(locator,text) {
    await locator.evaluate((el,content)=>{
      const clipboardData = new DataTransfer();
      clipboardData.setData("text",content);
      el.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData}));
    },text);
  }
  await page.goto(base);
  await paste(page.locator("#medicineQuery"),rows.join("\n"));
  const queue = page.locator(".rxQueue [aria-pressed] strong");
  await queue.nth(1).waitFor();
  assert.deepEqual(await queue.allTextContents(),expected);
  await page.getByText("Read the printed abbreviations").click();
  await page.getByText("Twice a day",{exact:false}).waitFor();

  await page.goto(base);
  await page.locator(".photoButton").click();
  await paste(page.locator("dialog textarea"),rows.join("\n"));
  await page.getByRole("button",{name:"Search reviewed medicines (2)"}).waitFor();
  assert.equal(await page.locator("dialog textarea").inputValue(),expected.join("\n"));
  const png = await page.evaluate(lines=>{
    const canvas = document.createElement("canvas");
    canvas.width=1100;canvas.height=lines.length*65+30;
    const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle="black";ctx.font="36px Arial";
    lines.forEach((line,i)=>ctx.fillText(line,24,i*65+50));
    return canvas.toDataURL().split(",")[1];
  },rows);
  await page.locator("dialog input[type=file]").setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  assert.equal(await page.locator("dialog textarea").inputValue(),"");
  await page.getByRole("button",{name:"Read label",exact:true}).click();
  await page.getByRole("button",{name:"Search reviewed medicines (2)"}).click();
  assert.deepEqual(await queue.allTextContents(),expected);
  assert.ok(queries.length>0);
  assert.ok(queries.every(query=>!/example|synthetic|clinic|symptoms|follow up|patient/i.test(query)));
  console.log("Both paste controls and the photo review produced two individual medicine lookups. Personal details stayed out of the query URLs.");
} finally {
  await browser.close();
}
