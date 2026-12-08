import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base=process.env.DAWAGHAR_URL;
assert.match(base??"",/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
try{
  const ctx=await browser.newContext({viewport:{width:360,height:820},serviceWorkers:"block"});
  const page=await ctx.newPage(),user="logout-"+randomUUID();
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
  await ctx.unroute("**/citizen-api/logout");

  const user2="private-"+randomUUID();
  const call=(path,data)=>ctx.request.post(base+"/citizen-api/"+path,{data});
  assert.ok((await call("register",{username:user2,password:randomUUID()})).ok());
  const privateName="Synthetic private record";
  assert.ok((await call("records",{id:randomUUID(),medicines:[{name:privateName}]})).ok());
  for(const name of ["Synthetic first saved item","Synthetic remaining saved item"]){
    assert.ok((await call("medicines",{name})).ok());
  }
  const records=await ctx.newPage(),medicines=await ctx.newPage();
  await records.goto(base+"/records");
  await records.getByText(privateName,{exact:true}).waitFor();
  await medicines.goto(base+"/medicines");
  await medicines.getByText("Synthetic remaining saved item",{exact:true}).waitFor();
  let releaseList,listReady;
  const delayedList=new Promise(resolve=>{releaseList=resolve;});
  const pendingList=new Promise(resolve=>{listReady=resolve;});
  await medicines.route("**/citizen-api/medicines/*",async route=>{
    const result=await route.fetch();
    listReady();await delayedList;await route.fulfill({response:result});
  });
  await medicines.getByRole("article").filter({hasText:"Synthetic first saved item"}).getByRole("button",{name:"Remove"}).click();
  await pendingList;
  await page.goto(base+"/account");await page.getByText(user2,{exact:true}).waitFor();
  await ctx.route("**/citizen-api/logout",route=>route.fulfill({status:503,json:{detail:"Offline"}}));
  await page.getByRole("button",{name:"Sign out",exact:true}).click();
  await records.getByText("Sign-out is waiting for a connection.").waitFor();
  assert.equal(await records.getByText(privateName,{exact:true}).count(),0);
  const reads=[];
  records.on("request",r=>{if(/\/citizen-api\/(me|records)$/.test(r.url()))reads.push(r.url());});
  await records.reload();
  await records.getByText("Sign-out is waiting for a connection.").waitFor();
  assert.deepEqual(reads,[]);
  await ctx.unroute("**/citizen-api/logout");
  await page.getByRole("button",{name:"Try again"}).click();
  await medicines.getByRole("link",{name:"Sign in to keep my list"}).waitFor();
  const received=medicines.waitForResponse(r=>r.request().method()==="DELETE");
  releaseList();await (await received).finished();
  await medicines.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await medicines.getByText("Synthetic remaining saved item",{exact:true}).count(),0);
  assert.equal((await (await ctx.request.get(base+"/citizen-api/me")).json()).username,null);
  console.log("Private prescription tabs stayed closed and a delayed medicine update could not restore a signed-out account.");
}finally{await browser.close();}
