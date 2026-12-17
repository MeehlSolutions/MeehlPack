import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright");
const worker = (await import("/tmp/recv/_worker.js")).default;
const env={PACK_PIN:"1234",SHIPSTATION_API_KEY:"x",SQUARESPACE_API_KEY:"k"};
const calls=[];
// mock Squarespace upstream
globalThis.fetch = async (u, init={})=>{ u=String(u); calls.push([u, init.method||"GET", init.body||""]);
  if(u.includes("/adjustments")) return new Response(null,{status:204});
  if(u.includes("cursor=")) return new Response(JSON.stringify({inventory:[{variantId:"11111111-2222-3333-4444-555555555555",sku:"SQ0000001",descriptor:"Brand New Widget [Color: Red]",isUnlimited:false,quantity:2}],pagination:{hasNextPage:false}}));
  return new Response(JSON.stringify({inventory:[{variantId:"d289aac4-25d5-4d97-976f-7466eacebe45",sku:"SQ8103714",descriptor:"Berger",isUnlimited:false,quantity:5},{variantId:"5d73a63d-442c-4104-8287-2fd978c15c20",sku:"x",descriptor:"Botnia",isUnlimited:true}],pagination:{hasNextPage:true,nextPageCursor:"abc"}}));
};
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:800,height:1000}});
pg.on("console",m=>{ if(m.type()==="error") console.log("CONSOLE",m.text()); }); pg.on("pageerror",e=>console.log("PAGEERR",e.message));
await pg.route("http://t.local/**", async r=>{ const q=r.request(); const res=await worker.fetch(new Request(q.url(),{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  await r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.goto("http://t.local/receive"); await pg.waitForTimeout(2500);
await pg.fill("#pinIn","1234"); await pg.click("#pinForm button"); await pg.waitForTimeout(1500);
await pg.fill("#find","berger 109"); await pg.waitForTimeout(300);
console.log("sugg:", await pg.$$eval("#sugg button", bs=>bs.map(b=>b.textContent)));
await pg.click("#sugg button"); await pg.waitForTimeout(300);
console.log("stock:", await pg.textContent(".stockline"));
await pg.fill("#qtyIn","3"); await pg.dispatchEvent("#qtyIn","input");
console.log("labels:", await pg.inputValue("#labIn"));
await pg.screenshot({path:"/tmp/recv/shot1.png"});
await pg.evaluate(()=>{ window.print=()=>{ window.__printed=document.querySelectorAll("#printArea .lab").length; }; });
await pg.click("#goBtn"); await pg.waitForTimeout(800);
console.log("msg:", await pg.textContent("#msg"), "printed:", await pg.evaluate(()=>window.__printed));
console.log("adjust:", calls.filter(c=>c[0].includes("adjust")).map(c=>c[2]));
// new store-only item + unlimited
await pg.fill("#find","widget"); await pg.waitForTimeout(200); console.log("sugg2:", await pg.$$eval("#sugg button", bs=>bs.map(b=>b.textContent)));
await pg.fill("#find","BOT-BRK-MIDI-34-223-SS"); await pg.press("#find","Enter"); await pg.waitForTimeout(200);
console.log("stock2:", await pg.textContent(".stockline"));
await pg.screenshot({path:"/tmp/recv/shot2.png", fullPage:true});
// label print emulation + decode
await pg.emulateMedia({media:"print"});
await pg.evaluate(()=>{ const a=document.getElementById("printArea"); a.textContent=""; for(const s of ["MS-PLATEN-CLR","BER-LRHT-243-109-500","AND-FX123"]){ const it=[...document.querySelectorAll("x")]; } });
await b.close();
