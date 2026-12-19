// Phase 25: pricing & margin. API (sheet copied once, Lead/Admin only, cost edits, packers get no costs) + UI.
// Run from the repo root: node tests/t47.mjs   (screens to /tmp/pr47)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const V={trk:"fcf42a62-c896-4e03-a0d3-6cccc95c9756", std:"0de173b4-8219-4b45-abe5-bad277c02e1a", hk:"76751a7b-83e3-4f2e-9f22-38c2e9bfb4f2", ht:"da005a51-e896-47b3-affa-9f0ba1ad59f6", hb:"3a1b9cf5-3d50-40ad-83e0-c032948c05e0", ber:"d14cbd73-e249-497f-933c-6bdd5c5eee99", fx120:"aaaaaaaa-1111-4222-8333-444444444444"};
const INV={ [V.trk]:{q:12,u:false,sku:"MS-TRK"}, [V.std]:{q:null,u:true,sku:"MS-TRK-STD"}, [V.hk]:{q:5,u:false,sku:"MS-CATCH-HEND-KIT"}, [V.ht]:{q:5,u:false,sku:"MS-CATCH-HEND"}, [V.hb]:{q:null,u:true,sku:"MS-BRKT-HEND-BIN"}, [V.ber]:{q:4,u:false,sku:"BER-HT-264-140-500"}, [V.fx120]:{q:0,u:false,sku:"AND-FX120I"} };
let prodCalls=0, prodFail=false;
const PRODUCTS=[{name:"Meehl Trickler",variants:[{id:V.trk,sku:"MS-TRK",pricing:{basePrice:{value:"549.00"},salePrice:{value:"0.00"},onSale:false}},{id:V.std,sku:"MS-TRK-STD",pricing:{basePrice:{value:"599.00"},salePrice:{value:"0.00"},onSale:false}}]},
  {name:"Henderson",variants:[{id:V.hk,sku:"MS-CATCH-HEND-KIT",pricing:{basePrice:{value:"69.99"},salePrice:{value:"0.00"},onSale:false}},{id:V.ht,sku:"MS-CATCH-HEND",pricing:{basePrice:{value:"39.99"},salePrice:{value:"34.99"},onSale:true}}]}];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("/1.1/commerce/products")){ prodCalls++; if(prodFail) return J({message:"forbidden"},403); return J({products:PRODUCTS,pagination:{hasNextPage:false}}); }
  if(u.includes("squarespace.com")){ if(u.endsWith("/adjustments")) return new Response(null,{status:204});
    return J({inventory:Object.entries(INV).map(([v,x])=>({variantId:v,sku:x.sku,descriptor:x.sku,isUnlimited:x.u,quantity:x.q})),pagination:{hasNextPage:false}}); }
  if(u.includes("shipstation")) return J({shipments:[],orders:[],labels:[],total:0,pages:1});
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
async function W(path, body, pin){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; }
let st,r;
kv.set("costs",JSON.stringify({items:{"MS-TRK":300,"OLD-ONLY":9},fee:{pct:2.9,fixed:0.3}}));
await W("/api/x/staff",{action:"add",name:"Mary",role:"packer",pin:"4444"}); await W("/api/x/staff",{action:"add",name:"Lee",role:"lead",pin:"5555"});
[st,r]=await W("/api/x/inv/price",null,"4444"); ok(st===403,"packer can't open pricing ("+st+")");
[st,r]=await W("/api/x/inv/all",null,"4444"); ok(st===200 && Object.keys(r.costs).length===0,"packer gets no costs in Inventory");
[st,r]=await W("/api/x/inv/price",null,"5555");
ok(st===200 && r.seeded && r.seeded.n>=130 && r.costs["MS-TRK"]===305.27 && r.costs["OLD-ONLY"]===9,"Lead opens it: pricing sheet copied in once ("+(r.seeded&&r.seeded.n)+" costs, MS-TRK 300 -> 305.27, other costs kept)");
ok(r.costs["BER-LRHT-243-120-500"]===249.72 && r.meta["MS-TRK-COVER-BLK"].sup==="KLIK Precision","sheet details: Berger 120 landed 249.72, cover supplier KLIK");
ok(r.prices["MS-TRK"].p===549 && r.prices["MS-CATCH-HEND"].p===34.99 && r.prices["MS-CATCH-HEND"].base===39.99,"live prices read (sale price used)");
ok(r.costs["MS-CATCH-HEND-KIT"]===undefined && r.costs["MS-TRK-STD"]===undefined,"listings made from parts get no own cost (they add up their parts)");
[st,r]=await W("/api/x/inv/price",null,"5555"); ok(!r.seeded && prodCalls===1,"second open: no new copy, prices cached");
[st,r]=await W("/api/x/inv/price",{sku:"ms-catch-hend",cost:24.5,sup:"Henderson",note:"Invoice 1182"},"5555");
ok(st===200 && r.cost===24.5 && r.before===25.39 && r.meta.note==="Invoice 1182" && r.meta.who==="Lee","Lead changes a cost with a note");
[st,r]=await W("/api/x/inv/price",{sku:"MS-CATCH-HEND",cost:-3},"5555"); ok(st===400,"negative cost refused");
[st,r]=await W("/api/x/inv/price",{sku:"MS-CATCH-HEND",cost:1},"4444"); ok(st===403,"packer can't change costs");
[st,r]=await W("/api/x/inv/log"); ok(r.log.some(e=>e.op==="cost" && e.sku==="MS-CATCH-HEND" && e.after===24.5),"cost change in history");
prodFail=true; [st,r]=await W("/api/x/inv/price",{action:"refresh"}); ok(st===200 && /Products read/.test(r.priceErr) && r.prices["MS-TRK"].p===549 && r.sheet["MS-TRK-STD"]===599,"products refused: keeps last prices, says why; sheet prices still there");
prodFail=false;
// ----- UI -----
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
async function page(vp,pin){
  const pg=await b.newPage({viewport:vp, deviceScaleFactor:1});
  pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const h=Object.assign({},q.headers(),{cookie:ck});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:h,body:q.postData()||undefined}),env,{waitUntil(){}});
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(p=>{ if(window!==window.top) return; localStorage.setItem("packPin",p); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); localStorage.setItem("ivSec",JSON.stringify("stock")); }, pin||"1234");
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2200);
  await pg.evaluate(()=>$("tabInv").click()); await pg.waitForTimeout(1200); return pg;
}
const D="/tmp/pr47/"; fs.mkdirSync(D,{recursive:true});
let pg=await page({width:1500,height:950});
ok(await pg.locator('.iv-sec:has-text("Pricing")').count()===1,"Admin sees the Pricing & margin list");
{ const t=await pg.locator('.iv-r[data-k="s:'+V.ber+'"]').innerText(); ok(/\$267\.68 ea/.test(t) && /\$1,?070\.72|\$1070\.72/.test(t),"Stocked parts row shows cost each and value (4 × 267.68): "+t.replace(/\n/g," | ")); }
await pg.click('.iv-sec:has-text("Pricing")'); await pg.waitForTimeout(1200);
const rowT=async sku=>{ const rs=pg.locator(".pr-r:not(.iv-h)"); const n=await rs.count(); for(let i=0;i<n;i++){ const t=await rs.nth(i).innerText(); if(t.includes(sku)) return t.replace(/\n/g," | "); } return ""; };
{ const t=await rowT("MS-TRK-STD"); ok(/\$599\.00/.test(t) && /\$320\.27/.test(t) && /From parts/i.test(t),"Standard Kit listing: price 599, cost 305.27 + 15 kit = 320.27 from parts: "+t); }
{ const t=await rowT("MS-CATCH-HEND-KIT"); ok(/\$40\.90/.test(t),"Henderson with bracket = 24.50 tray + 16.40 bracket = 40.90: "+t); }
{ const t=await rowT("AND-FX120I"); ok(/−|-\$|\(/.test(t) || /-/.test(t),"FX-120i loses money (sheet price 499 < cost 551.05): "+t); }
await pg.screenshot({path:D+"pricing.png", fullPage:true});
await pg.click('.iv-chips button:has-text("Losing money")'); await pg.waitForTimeout(300); ok(await pg.locator(".pr-r:not(.iv-h)").count()===1,"Losing money filter shows 1");
await pg.click('.iv-chips button:has-text("All")'); await pg.waitForTimeout(300);
// edit a cost from the list
await pg.locator('.pr-r:has-text("BER-HT-264-140-500") .iv-cost').click(); await pg.waitForTimeout(300);
await pg.fill('.mc-modal-open input[type=number]',"260"); await pg.waitForTimeout(100); ok(/margin/.test(await pg.locator(".mc-modal-open .iv-prev").innerText()),"edit shows new margin");
await pg.click(".mc-modal-open button:has-text('Save')"); await pg.waitForTimeout(700);
ok(JSON.parse(kv.get("costs")).items["BER-HT-264-140-500"]===260,"cost saved from the pricing list");
ok(/\$260\.00/.test(await rowT("BER-HT-264-140-500")),"row updates");
await pg.close();
pg=await page({width:390,height:844}); await pg.click('.iv-sec:has-text("Pricing")'); await pg.waitForTimeout(1000);
ok(!(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)),"phone: no sideways scroll"); await pg.screenshot({path:D+"phone.png", fullPage:true}); await pg.close();
// packer: no pricing list, no costs
const ck2=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"4444"})}),env)).headers.get("set-cookie");
pg=await page({width:1400,height:900},"4444");
ok(await pg.locator('.iv-sec:has-text("Pricing")').count()===0 && await pg.locator(".iv-cost").count()===0,"packer sees no Pricing list and no costs");
await pg.close(); await b.close();
ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
