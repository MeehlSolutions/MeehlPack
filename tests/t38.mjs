// Phase 18: shared print queue. Phone sends, station PC (QZ mocked) prints, phone sees "Printed on".
import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const mod=await import("/mnt/project-files/pack-station/_worker.js?"+Date.now()); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const mem=new Map(); const storage={ async get(k){ return mem.has(k)?structuredClone(mem.get(k)):undefined; }, async put(k,v){ mem.set(k,structuredClone(v)); }, async delete(k){ mem.delete(k); } };
const inst=new mod.PrintQueue({storage});
const PRINTQ={ idFromName:n=>n, get:()=>({ fetch:(u,init)=>inst.fetch(new Request(u,init)) }) };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV,PRINTQ};
globalThis.fetch=async(u)=>new Response(JSON.stringify({shipments:[],result:[],inventory:[],pagination:{}}),{status:200});
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
async function W(path, body, pin){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env); return [r.status, await r.json()]; }
let [st,r]=await W("/api/x/pq/list",{},"9999"); ok(st===401,"needs a PIN");
[st,r]=await W("/api/x/pq/add",{kind:"pdf",data:"x".repeat(2000000),desc:"big"}); ok(st===200&&r.id,"add (chunked 2 MB)"); const big=r.id;
[st,r]=await W("/api/x/pq/next",{name:"Shop PC",qz:true}); ok(r.job&&r.job.id===big&&r.job.data.length===2000000,"station gets the whole job");
[st,r]=await W("/api/x/pq/done",{id:big,ok:true}); [st,r]=await W("/api/x/pq/status",{ids:[big]}); ok(r.jobs[0].st==="done"&&r.station.online,"done + station online");
ok(![...mem.keys()].some(k=>k.startsWith("d:"+big)),"job data deleted after printing");
// browser: phone + station
const b=await chromium.launch(); const ctx=await b.newContext();
await ctx.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  rt.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
const station=await ctx.newPage(); station.on("pageerror",e=>console.log("STATION ERR",e.message));
await station.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("pqStation","1"); localStorage.setItem("pqName","Shop PC");
  localStorage.setItem("mcCfg",JSON.stringify({mode:"qz",itemPrinter:"Zebra",shipPrinter:"Rollo",labH:"1.5",dpi:"203",who:"Patrick"}));
  window.__printed=[]; window.qz={websocket:{isActive:()=>true}, configs:{create:(p,o)=>({p,o})}, print:async(c,d)=>{ window.__printed.push([c.p,d.length,d[0].format]); }}; });
await station.goto("http://t.local/"); await station.waitForTimeout(2500);
ok(/Print station/.test(await station.$eval("#pqBadge",e=>e.textContent).catch(()=>"")),"station badge shows");
const phone=await (await b.newContext({viewport:{width:390,height:844},isMobile:true})).newPage(); phone.on("pageerror",e=>console.log("PHONE ERR",e.message));
await phone.context().route("**/*", async rt=>{ const q=rt.request(), u=q.url(); if(!u.startsWith("http://t.local")) return rt.fulfill({body:""}); const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env); rt.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await phone.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); window.__ban=[]; setInterval(()=>{ const b=document.getElementById("pqBanner"); if(b && window.__ban[window.__ban.length-1]!==b.textContent) window.__ban.push(b.textContent); },100); });
await phone.goto("http://t.local/receive"); await phone.waitForTimeout(1500);
await phone.evaluate(()=>{ window.__dlg=0; window.print=()=>{ window.__dlg++; }; MC.printItems([[{sku:"MS-TRK",n:"Meehl Trickler",o:""},2]]); });
await phone.waitForTimeout(6000);
const ban=(await phone.evaluate(()=>window.__ban)).join(" | "); ok(/Printed on Shop PC/.test(ban),"phone sees printed: "+ban);
const pr=await station.evaluate(()=>window.__printed); ok(pr.length===1&&pr[0][0]==="Zebra"&&pr[0][1]===2,"station printed 2 item labels on Zebra: "+JSON.stringify(pr));
ok(await phone.evaluate(()=>window.__dlg)===0,"phone did not open its own print dialog");
// a 4x6 PDF
await phone.evaluate(()=>MC.printShipPdf(new Uint8Array([37,80,68,70,45,49]).buffer,"Label #4204")); await phone.waitForTimeout(6000);
ok((await station.evaluate(()=>window.__printed)).some(x=>x[0]==="Rollo"&&x[2]==="pdf"),"station printed the PDF on Rollo");
// station offline -> phone prints itself
await station.close(); mem.set("meta", Object.assign(mem.get("meta"),{station:Object.assign(mem.get("meta").station,{seen:Date.now()-60000})}));
await phone.evaluate(()=>{ MC.pq.infoAt=0; MC.printItems([[{sku:"MS-TRK",n:"Meehl Trickler"},1]]); }); await phone.waitForTimeout(1500);
ok(await phone.evaluate(()=>window.__dlg)===1,"station offline: phone prints with its own dialog");
// settings has the shared printing box
console.log(await phone.evaluate(async()=>{ try{ await MC.openSettings(); return "ok "+document.querySelectorAll(".mc-modal-open").length; }catch(e){ return "ERR "+e.message; } })); await phone.waitForTimeout(800); ok(/Shared printing/i.test(await phone.$eval(".mc-modal-open",e=>e.innerText)),"settings shows Shared printing");
await phone.screenshot({path:"/tmp/t38-settings.png"});
console.log("FAILS",fails); await b.close();
