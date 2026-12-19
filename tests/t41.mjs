// Phase 20: Inventory > All items. API (list, adjust, history, /api/stock/adjust logging) + UI (desktop + phone).
// Run from the repo root: node tests/t41.mjs   (screens to /tmp/inv41)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const V={trk:"fcf42a62-c896-4e03-a0d3-6cccc95c9756", cvr:"71c40c99-6788-44b2-9fe0-86a0aaa456dc", combo:"e9b8fc74-2fa1-4f10-80e8-6d532448a82f", bot:"5d73a63d-442c-4104-8287-2fd978c15c20", alp:"47751504-8c18-4bbd-b554-dcd6ff836aaa", odd:"11111111-2222-4333-8444-555555555555"};
const INV={ [V.trk]:{q:12,u:false,sku:"MS-TRK"}, [V.cvr]:{q:1,u:false,sku:"MS-TRK-COVER-BLK"}, [V.combo]:{q:null,u:true,sku:"MS-TRK-CVR"}, [V.bot]:{q:null,u:true,sku:"BOT-BRK-MIDI-34-223-SS"}, [V.alp]:{q:0,u:false,sku:"ALP-BRASS-6GT-SRP-100"}, [V.odd]:{q:null,u:true,sku:"SQ9999999",d:"Old hidden product [Red]"} };
const adj=[]; const seenKeys=new Set();
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("squarespace.com")){
    if(u.endsWith("/adjustments")){ const b=JSON.parse(init.body); adj.push(b); const ik=(init.headers||{})["idempotency-key"]; if(ik&&seenKeys.has(ik)) return new Response(null,{status:204}); if(ik) seenKeys.add(ik);
      for(const o of b.decrementOperations||[]){ if(INV[o.variantId].u || INV[o.variantId].q<o.quantity) return J({type:"CONFLICT",subtype:"INSUFFICIENT_STOCK"},409); }
      for(const o of b.incrementOperations||[]) INV[o.variantId].q+=o.quantity;
      for(const o of b.decrementOperations||[]) INV[o.variantId].q-=o.quantity;
      for(const o of b.setFiniteOperations||[]) { INV[o.variantId].q=o.quantity; INV[o.variantId].u=false; }
      for(const v of b.setUnlimitedOperations||[]) { INV[v].q=null; INV[v].u=true; }
      return new Response(null,{status:204}); }
    return J({inventory:Object.entries(INV).map(([v,x])=>({variantId:v,sku:x.sku,descriptor:x.d||x.sku,isUnlimited:x.u,quantity:x.q})),pagination:{hasNextPage:false}}); }
  if(u.includes("shipstation")){ if(u.includes("shipment_status=pending")) return J({shipments:[{items:[{sku:"MS-TRK",quantity:2,unit_price:300}]},{items:[{sku:"SQ9999999",quantity:1,unit_price:5}]}],pages:1}); return J({shipments:[],orders:[],labels:[],total:0,pages:0}); }
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
async function W(path, body, pin){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>({}))]; }
let st,r;
[st,r]=await W("/api/x/staff",{action:"add",name:"Mary",role:"packer",pin:"4444"});
[st,r]=await W("/api/supplies",{action:"save",items:[{name:"Tape",count:10,low:2},{name:"Boxes 12x9x6",count:40,low:10}]});
[st,r]=await W("/api/x/inv/all"); ok(st===200 && r.inventory.length===6,"all: "+st+" "+(r.inventory||[]).length+" store items");
ok(r.pending["MS-TRK"]===2,"pending units from ShipStation"); ok(r.supplies.length===2 && r.reasons.damaged,"supplies + reasons");
[st,r]=await W("/api/x/inv/all","", "0000"); ok(st===401,"bad PIN refused");
[st,r]=await W("/api/x/inv/adjust",{reason:"damaged",lines:[{kind:"store",vid:V.trk,op:"dec",qty:2,before:12,sku:"MS-TRK",name:"Trickler"}]},"4444");
ok(st===200 && INV[V.trk].q===10 && r.entries[0].after===10 && r.entries[0].who==="Mary","packer removes 2 damaged: "+st+" "+JSON.stringify(r).slice(0,120));
[st,r]=await W("/api/x/inv/adjust",{reason:"",lines:[{kind:"store",vid:V.trk,op:"inc",qty:1}]}); ok(st===400,"reason required");
[st,r]=await W("/api/x/inv/adjust",{reason:"other",lines:[{kind:"store",vid:V.trk,op:"inc",qty:1}]}); ok(st===400,"Other needs a note");
[st,r]=await W("/api/x/inv/adjust",{reason:"received",lines:[{kind:"store",vid:V.trk,op:"inc",qty:1.5}]}); ok(st===400,"whole numbers for store");
[st,r]=await W("/api/x/inv/adjust",{reason:"lost",lines:[{kind:"store",vid:V.alp,op:"dec",qty:1,before:0}]}); ok(st===502 && /refused/.test(r.message),"Squarespace conflict explained");
[st,r]=await W("/api/x/inv/adjust",{reason:"track",lines:[{kind:"store",vid:V.bot,op:"set",qty:3}]}); ok(st===200 && INV[V.bot].u===false && INV[V.bot].q===3 && r.entries[0].reason==="track","start tracking an Unlimited item");
[st,r]=await W("/api/x/inv/adjust",{reason:"count",lines:[{kind:"store",vid:V.bot,op:"unlimited"}]}); ok(st===200 && INV[V.bot].u===true && r.entries[0].reason==="unlimited","make Unlimited");
const tape=(await W("/api/x/inv/all"))[1].supplies.find(s=>s.name==="Tape");
[st,r]=await W("/api/x/inv/adjust",{reason:"count",note:"year end",lines:[{kind:"sup",id:tape.id,op:"set",qty:7.5},{kind:"pp",id:"MS-PK-STD",op:"set",qty:4},{kind:"store",vid:V.cvr,op:"set",qty:5,before:1}]});
ok(st===200 && r.entries.length===3,"count mode: supply + kit + store in one save");
[st,r]=await W("/api/x/inv/all"); ok(r.supplies.find(s=>s.id===tape.id).count===7.5 && r.prepack.counts["MS-PK-STD"]===4 && INV[V.cvr].q===5,"station counts saved");
ok(r.last[V.cvr] && r.last[V.cvr].reason==="count","last change per item");
[st,r]=await W("/api/stock/adjust",{key:"recv-abcdef12",inc:[{variantId:V.trk,quantity:6}]},"4444"); ok(st===200 && INV[V.trk].q===16,"receive page push");
[st,r]=await W("/api/stock/adjust",{key:"recv-abcdef12",inc:[{variantId:V.trk,quantity:6}]},"4444");
[st,r]=await W("/api/x/inv/log?k="+V.trk); ok(r.log.length===2 && r.log[0].reason==="received" && r.log[0].who==="Mary" && r.log[0].sku==="MS-TRK","receive logged once with who + sku: "+r.log.length);
[st,r]=await W("/api/x/inv/log"); ok(r.log.length===7,"full history: "+r.log.length);
[st,r]=await W("/api/x/inv/adjust",{key:"replay-abcdef12",reason:"received",lines:[{kind:"sup",id:tape.id,op:"inc",qty:1}]});
const t1=(await W("/api/x/inv/all"))[1].supplies.find(s=>s.id===tape.id).count;
[st,r]=await W("/api/x/inv/adjust",{key:"replay-abcdef12",reason:"received",lines:[{kind:"sup",id:tape.id,op:"inc",qty:1}]});
ok(r.already && (await W("/api/x/inv/all"))[1].supplies.find(s=>s.id===tape.id).count===t1,"replayed key changes nothing");
[st,r]=await W("/api/stock/adjust",{key:"rma-55",inc:[{variantId:V.trk,quantity:1}]}); [st,r]=await W("/api/x/inv/log?k="+V.trk); ok(r.log[0].reason==="returned","return restock logged as Customer return");
const aud=[...kv.keys()].find(k=>k.startsWith("audit:")); ok(aud && JSON.parse(kv.get(aud)).some(e=>e.what==="Adjusted inventory"),"audit log entry");

// ----- UI -----
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
async function page(vp){
  const pg=await b.newPage({viewport:vp, deviceScaleFactor:1});
  pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const h=Object.assign({},q.headers(),{cookie:ck});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:h,body:q.postData()||undefined}),env,{waitUntil(){}});
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2200); return pg;
}
const D="/tmp/inv41/"; fs.mkdirSync(D,{recursive:true});
let pg=await page({width:1500,height:950});
await pg.click('#nav15 button[data-sec="inv"]'); await pg.waitForTimeout(300);
ok(await pg.locator('#nav15sub button[data-for="tabInv"]').count()===1,"All items tab in Inventory section");
await pg.click('#nav15sub button[data-for="tabInv"]'); await pg.waitForTimeout(1200);
await pg.evaluate(()=>{ store.set("ivSec","stock"); IV.sec="stock"; renderBoard(); }); await pg.waitForTimeout(300);
ok(await pg.locator(".iv-sec").count()===3, "three lists: Stocked parts, Custom order, Shipping supplies");
const rows=await pg.locator(".iv-r:not(.iv-h)").count(); ok(rows===3+2,"Stocked parts: 3 counted store items + 2 pre-built kits (Trickler listing and the old bundle left off) = "+rows);
await pg.click('.iv-sec:has-text("Custom order")'); await pg.waitForTimeout(300);
{ const n=await pg.locator(".iv-r:not(.iv-h)").count(); const t=await pg.locator(".iv-t").innerText(); const hd=await pg.locator(".iv-card .order-head").innerText(); ok(n===2 && /Backorder/i.test(t) && /Not counted/i.test(t) && !/Count mode/.test(hd),"Custom order: 2 not-counted items, no Count mode ("+n+" "+t.replace(/\n/g," | ").slice(0,200)+" // "+hd.replace(/\n/g," ")+")"); }
{ const t=await pg.locator('.iv-r[data-k="s:'+V.odd+'"]').innerText(); ok(!/Not in station catalog/i.test(t) && /Old hidden product/.test(t),"store item outside CAT joins the catalog: "+t.replace(/\n/g," | ")); }
await pg.click('.iv-sec:has-text("Shipping supplies")'); await pg.waitForTimeout(300);
ok(await pg.locator(".iv-r:not(.iv-h)").count()===2,"Shipping supplies: 2");
await pg.click('.iv-sec:has-text("Stocked parts")'); await pg.waitForTimeout(300);
const trk=pg.locator('.iv-r[data-k="s:'+V.trk+'"]'); const txt=await trk.innerText(); ok(/17/.test(txt) && /19/.test(txt),"Trickler: store 17, waiting 2, on shelf 19");
await pg.screenshot({path:D+"desktop.png", fullPage:true});
await pg.click('.iv-chips button:has-text("Out")'); await pg.waitForTimeout(200); ok(await pg.locator(".iv-r:not(.iv-h)").count()===1,"Out filter");
await pg.click('.iv-chips button:has-text("All")'); await pg.fill("#ivQ","trickler cover"); await pg.waitForTimeout(500); ok(await pg.locator(".iv-r:not(.iv-h)").count()>=1 && await pg.locator('.iv-r[data-k="s:'+V.cvr+'"]').count()===1,"search");
await pg.fill("#ivQ",""); await pg.waitForTimeout(500);
// adjust: set shelf count 20 -> store 18
await trk.locator("button:has-text('Adjust')").click(); await pg.waitForTimeout(400);
await pg.fill("#ivQty","20"); await pg.waitForTimeout(100); const prev=await pg.locator(".iv-prev").innerText(); ok(/17 → 18/.test(prev),"preview subtracts waiting: "+prev);
await pg.screenshot({path:D+"adjust.png"});
await pg.click(".mc-modal-open button:has-text('Save')"); await pg.waitForTimeout(600); ok(INV[V.trk].q===18,"saved set count via UI: "+INV[V.trk].q);
// remove 1 damaged via "−"
await pg.locator('.iv-r[data-k="s:'+V.trk+'"] button.iv-pm').first().click(); await pg.waitForTimeout(300);
await pg.selectOption("#ivWhy","damaged"); await pg.click(".mc-modal-open button:has-text('Save')"); await pg.waitForTimeout(600); ok(INV[V.trk].q===17,"remove 1 via −");
// count mode + scan
await pg.click("button:has-text('Count mode')"); await pg.waitForTimeout(300);
await pg.fill('.iv-cnt[data-k="s:'+V.cvr+'"]',"8"); await pg.waitForTimeout(100);
await pg.fill("#scanInput","MS-TRK"); await pg.press("#scanInput","Enter"); await pg.waitForTimeout(300);
ok(await pg.locator('.iv-cnt[data-k="s:'+V.trk+'"]').inputValue()==="1","scan adds 1 in Count mode");
await pg.screenshot({path:D+"count.png", fullPage:true});
await pg.click(".iv-save button:has-text('Save counts')"); await pg.waitForTimeout(300); await pg.screenshot({path:D+"count-save.png"});
await pg.click(".mc-modal-open button:has-text('Save 2')"); await pg.waitForTimeout(700);
ok(INV[V.cvr].q===8 && INV[V.trk].q===0,"counts saved (trk counted 1 minus 2 waiting = 0): "+INV[V.cvr].q+"/"+INV[V.trk].q);
await pg.locator('.iv-r[data-k="s:'+V.cvr+'"] button:has-text("Adjust")').click(); await pg.waitForTimeout(300); await pg.click('.mc-modal-open .qchip:has-text("Make Unlimited")'); await pg.waitForTimeout(100);
await pg.click('.mc-modal-open button:has-text("Make Unlimited"):not(.qchip)'); await pg.waitForTimeout(600); ok(INV[V.cvr].u===true,"Make Unlimited via UI");
ok(await pg.locator('.iv-r[data-k="s:'+V.combo+'"]').count()===0,"Trickler listing made from parts is not listed as stock");
await pg.click("button:has-text('History')"); await pg.waitForTimeout(600); ok(await pg.locator(".iv-hlist .iv-hr:not(.iv-h)").count()>=9,"history modal lists changes"); await pg.screenshot({path:D+"history.png"});
await pg.keyboard.press("Escape"); await pg.close();
// Stock tab link + phone
pg=await page({width:390,height:844}); await pg.evaluate(()=>$("tabInv").click()); await pg.waitForTimeout(1200);
const ov=await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2); ok(!ov,"phone: no sideways scroll");
await pg.screenshot({path:D+"phone.png", fullPage:true});
await pg.evaluate(()=>$("tabStock").click()); await pg.waitForTimeout(500); ok(await pg.locator(".iv-link").count()===1,"Stock tab links to All items");
await pg.evaluate(()=>$("tabInv").click()); await pg.waitForTimeout(800);
ok(await pg.locator(".sc-btn").count()===1,"All items has a Shipped stock check button");
await pg.locator(".sc-btn").click(); await pg.waitForTimeout(1500);
ok(await pg.evaluate(()=>!!document.querySelector(".sc-list")),"Shipped stock check opens");
await pg.screenshot({path:D+"shipcheck.png"});
await b.close();
ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
