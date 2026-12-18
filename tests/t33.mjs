import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",RESEND_API_KEY:"re_test",PACK_KV};
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("squarespace.com")) return J({result:[],inventory:[],products:[],pagination:{hasNextPage:false}});
  if(u.includes("shipstation")) return J({shipments:[],orders:[],labels:[],total:0,pages:0});
  return J({},404); };
const errs=[]; let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const b=await chromium.launch();
async function page(vp){
  const pg=await b.newPage({viewport:vp, deviceScaleFactor:2});
  pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2000);
  return pg;
}
const pg=await page({width:1600,height:1000});
ok(await pg.$eval("nav.tabs",e=>getComputedStyle(e).display==="none"),"old nav hidden");
const secs=await pg.$$eval("#nav15 button",bs=>bs.map(b=>b.dataset.sec)); console.log("sections",secs);
const state=()=>pg.evaluate(()=>({mode, view:BT.view, sec:document.querySelector("#nav15 button[aria-pressed=true]")?.dataset.sec, sub:document.querySelector("#nav15sub button[aria-pressed=true]")?.dataset.for, old:[...document.querySelectorAll("nav.tabs [aria-pressed=true]")].map(x=>x.id)}));
for(const sec of secs){
  await pg.click(`#nav15 button[data-sec=${sec}]`); await pg.waitForTimeout(400);
  const ids=await pg.$$eval("#nav15sub button",bs=>bs.map(b=>b.dataset.for));
  for(const id of ids){ if(id==="tabRecv") continue;
    await pg.click(`#nav15sub button[data-for=${id}]`); await pg.waitForTimeout(700);
    const s=await state(); ok(s.sub===id && s.old.includes(id) && s.old.length===1 && s.sec===sec, `${sec}/${id} -> ${JSON.stringify(s)}`);
  }
}
// keyboard
await pg.keyboard.press("Alt+2"); await pg.waitForTimeout(500); let s=await state(); ok(s.sec==="inv","Alt+2 -> inventory "+s.sub);
await pg.keyboard.press("Alt+1"); await pg.waitForTimeout(500); s=await state(); ok(s.sec==="ship","Alt+1 -> ship "+s.sub);
await pg.keyboard.press("Alt+ArrowRight"); await pg.waitForTimeout(500); s=await state(); console.log("alt-right",s.sub);
await pg.keyboard.press("F3"); await pg.waitForTimeout(500); s=await state(); ok(s.sub==="tabId"&&s.sec==="inv","F3 syncs to Identify");
await pg.keyboard.press("F2"); await pg.waitForTimeout(700); s=await state(); console.log("F2",JSON.stringify(s));
await pg.click(`#nav15 button[data-sec=ship]`); await pg.waitForTimeout(300); await pg.click(`#nav15sub button[data-for=tabBatch]`); await pg.waitForTimeout(1500);
s=await state(); ok(s.sub==="tabBatch","back to Orders");
await pg.screenshot({path:"/mnt/project-files/pack-station/nav-proposal/desktop.png"});
await pg.click(`#nav15 button[data-sec=inv]`); await pg.waitForTimeout(300); await pg.click(`#nav15sub button[data-for=tabStock]`); await pg.waitForTimeout(800);
await pg.screenshot({path:"/tmp/nav15/shots/desktop-inv.png"});
// Receive navigates
await pg.click(`#nav15sub button[data-for=tabRecv]`); await pg.waitForTimeout(2500);
ok(!pg.url().endsWith("/receive"),"Receive stays on the station page "+pg.url());
s=await state(); ok(s.sub==="tabRecv"&&s.sec==="inv","Receive tab highlighted "+JSON.stringify(s));
ok(await pg.evaluate(()=>!document.getElementById("recvView").hidden && getComputedStyle(document.querySelector("main")).display==="none"),"receive view shown, station hidden");
const fr=pg.frame({url:/\/receive$/}); ok(!!fr,"receive frame loaded");
ok(fr && await fr.evaluate(()=>getComputedStyle(document.querySelector("header.top nav.tabs")).display==="none" && !!document.getElementById("find")),"frame header links hidden, receive UI present");
await pg.screenshot({path:"/mnt/project-files/pack-station/nav-proposal/receive-tab.png"});
await pg.click(`#nav15sub button[data-for=tabStock]`); await pg.waitForTimeout(800); s=await state();
ok(s.sub==="tabStock" && await pg.evaluate(()=>document.getElementById("recvView").hidden),"Stock closes Receive "+s.sub);
await pg.keyboard.press("F4"); await pg.waitForTimeout(800); s=await state(); ok(s.sub==="tabRecv","F4 opens Receive tab");
await pg.keyboard.press("F4"); await pg.waitForTimeout(800); s=await state(); ok(s.sub==="tabStock","F4 again goes back to Stock "+s.sub);
const ph=await page({width:390,height:844});
await ph.screenshot({path:"/mnt/project-files/pack-station/nav-proposal/phone.png"}); ok(await ph.evaluate(()=>document.documentElement.scrollWidth<=390),"phone: no horizontal page scroll on Orders");
await ph.click(`#nav15 button[data-sec=cust]`); await ph.waitForTimeout(800); await ph.screenshot({path:"/tmp/nav15/shots/phone-cust.png"});

ok(errs.length===0,"no page errors ("+errs.length+")"); console.log("FAILS",fails);
await b.close();
