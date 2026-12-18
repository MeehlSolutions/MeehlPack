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
  await pg.addInitScript(()=>{ localStorage.setItem("packPin",window.__pin||"1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2000);
  return pg;
}
async function W(path, body, pin){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env); return [r.status, await r.json()]; }
let [st,r]=await W("/api/x/staff",{action:"add",name:"Mary",role:"packer",pin:"4444"}); ok(st===200,"add packer");
const id=r.people[0].id;
async function as(pin){ const pg=await b.newPage({viewport:{width:1500,height:900}}); pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")})
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(p=>{ if(window!==window.top) return; localStorage.setItem("packPin",p); },pin);
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2500); return pg; }
const vis=pg=>pg.$$eval("#nav15 button",bs=>bs.filter(b=>!b.hidden&&getComputedStyle(b).display!=="none").map(b=>b.dataset.sec));
let pg=await as("4444"); let v=await vis(pg); ok(v.join()==="ship,inv,team","packer sees Ship + Inventory: "+v);
await pg.keyboard.press("Alt+3"); await pg.waitForTimeout(400); ok(await pg.evaluate(()=>document.querySelector("#nav15 button[aria-pressed=true]").dataset.sec)!=="cust","Alt+3 blocked");
[st,r]=await W("/api/x/staff",{action:"update",id,secs:["ship","cust"]}); ok(st===200&&r.people[0].secs.join()==="ship,cust","custom sections saved");
pg=await as("4444"); v=await vis(pg); ok(v.join()==="ship,cust,team","custom: "+v);
[st,r]=await W("/api/x/staff",{action:"update",id,secs:null}); ok(r.people[0].secs===null,"reset to default");
pg=await as("1234"); v=await vis(pg); ok(v.length===5,"owner sees all: "+v);
await pg.evaluate(()=>openStaff()); await pg.waitForTimeout(800); const t=await pg.$eval(".mc-modal-open",e=>e.innerText.replace(/\s+/g," ")); ok(/Sections they see/i.test(t)&&/Inventory/.test(t),"staff dialog column");
const cbs=await pg.$$eval(".mc-modal-open .x-secs input",x=>x.map(c=>c.checked)); ok(cbs.join()==="true,true,false,false","packer default ticks "+cbs);
await pg.click(".mc-modal-open .x-secs label:nth-child(3) input"); await pg.waitForTimeout(800);
[st,r]=await W("/api/x/staff"); ok(r.people[0].secs&&r.people[0].secs.join()==="ship,inv,cust","tick in dialog saves "+JSON.stringify(r.people[0].secs));
await pg.screenshot({path:"/mnt/project-files/pack-station/nav-proposal/staff-sections.png"});
ok(errs.length===0,"no page errors ("+errs.length+")"); console.log("FAILS",fails); await b.close();
