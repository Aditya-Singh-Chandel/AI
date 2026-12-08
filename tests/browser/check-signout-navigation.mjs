import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL;
assert.match(base??"",/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try{
  const page=await browser.newPage({viewport:{width:360,height:820},serviceWorkers:"block"});
  const ctx=page.context(),user="logout-"+randomUUID();
  assert.ok((await ctx.request.post(base+"/citizen-api/register",{data:{username:user,password:randomUUID()}})).ok());
  await page.goto(base+"/account");
  await page.getByText(user,{exact:true}).waitFor();
  let finish,started,fail=false;
  const delayed=new Promise(resolve=>{finish=resolve;});
  const sent=new Promise(resolve=>{started=resolve;});
  await ctx.route("**/citizen-api/logout",async route=>{
    started();await delayed;
    if(fail)await route.fulfill({status:503,json:{detail:"Offline"}});
    else await route.continue().catch(()=>{});
  });
  await page.getByRole("button",{name:"Sign out",exact:true}).click();await sent;
  await page.goto(base+"/refills");
  await page.getByText("Signing out…",{exact:true}).waitFor();
  assert.ok(!(await page.locator("main").innerText()).includes(user));
  fail=true;finish();
  await page.getByText("Sign-out is waiting for a connection.").waitFor();
  await page.reload();
  await page.getByText("Sign-out is waiting for a connection.").waitFor();
  fail=false;await page.getByRole("button",{name:"Try again"}).click();
  await page.getByLabel("Account ID").waitFor();
  assert.equal((await (await ctx.request.get(base+"/citizen-api/me")).json()).username,null);
  console.log("Sign-out survived immediate navigation, offline failure, reload and retry.");
}finally{await browser.close();}
