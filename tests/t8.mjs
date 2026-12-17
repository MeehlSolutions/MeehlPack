import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import("/tmp/recv/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV}; const calls=[];
const realFetch=globalThis.fetch;
globalThis.fetch=async(u,init={})=>{ u=String(u); calls.push([u,init.method||"GET",init.body||""]);
  if(u.includes("/adjustments")) return new Response(null,{status:204});
  if(u.includes("commerce/inventory")){ 
    const inv=[{variantId:"d289aac4-25d5-4d97-976f-7466eacebe45",sku:"SQ8103714",descriptor:"Berger",isUnlimited:false,quantity:5},{variantId:"5d73a63d-442c-4104-8287-2fd978c15c20",sku:"x",descriptor:"Botnia",isUnlimited:true},{variantId:"7766ea60-ae9f-43b1-a9fb-398350996190",sku:"MS-PLATEN-CLR",descriptor:"Platen",isUnlimited:false,quantity:1}];
    return new Response(JSON.stringify({inventory:inv,pagination:{hasNextPage:false}})); }
  return new Response("{}",{status:404}); };
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); window.print=()=>{ window.__printed=(window.__printed||0)+document.querySelectorAll("#mcPrint img").length; }; });
await pg.goto("http://t.local/receive"); await pg.waitForTimeout(1200);
// scanner burst while focus is on body
await pg.click("main"); 
const scan=async code=>{ for(const ch of code) await pg.keyboard.press(ch===" "?"Space":ch, {delay:0}); await pg.keyboard.press("Enter"); await pg.waitForTimeout(80); };
await scan("679459247856"); await scan("679459247856"); await scan("MS-PLATEN-CLR"); await scan("BOT-BRK-MIDI-34-223-SS");
await scan("999999999999"); // unknown
console.log("msg after unknown:", await pg.textContent("#msg"));
await pg.keyboard.type("transparent platen", {delay:120}); await pg.waitForTimeout(150);
console.log("sugg:", await pg.$$eval("#sugg button", bs=>bs.map(b=>b.textContent.slice(0,40))));
await pg.keyboard.press("ArrowDown"); await pg.keyboard.press("Enter"); await pg.waitForTimeout(300);
console.log("rows:", await pg.$$eval("tr.line", rs=>rs.map(r=>r.innerText.replace(/\s+/g," ").slice(0,120))));
await pg.screenshot({path:"/tmp/recv/r1.png"});
await pg.keyboard.press("F2"); await pg.waitForTimeout(900);
console.log("msg:", await pg.textContent("#msg"), "printed:", await pg.evaluate(()=>window.__printed));
console.log("adjust bodies:", calls.filter(c=>c[0].includes("adjust")).map(c=>c[2]));
console.log("kv keys:", [...kv.keys()], kv.get("codes"));
await pg.waitForTimeout(400);
await pg.screenshot({path:"/tmp/recv/r2.png", fullPage:true});
console.log("stats:", await pg.textContent("#stats"));
await b.close();
