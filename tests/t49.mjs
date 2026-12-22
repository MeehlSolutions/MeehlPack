// Phase 27 (page): on-hand counts. Tags say what's on the shelf (Backordered when not enough), Inventory shows On hand /
// Waiting / Available, a count sets on hand as counted, Update Squarespace button.
// node tests/t49.mjs [worker path]   (screens to /tmp/t49)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const mod=await import(process.argv[2]||process.cwd()+"/dist/_worker.js?"+Date.now()); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const store=new Map(); const lib=new mod.StockLib({storage:{ async get(k){ return store.has(k)?structuredClone(store.get(k)):undefined; }, async put(k,v){ store.set(k,structuredClone(v)); } }});
const STOCKLIB={ idFromName(){ return "main"; }, get(){ return { fetch:(u,init)=>lib.fetch(new Request(u,init)) }; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV,STOCKLIB};
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const CVR="71c40c99-6788-44b2-9fe0-86a0aaa456dc", BER="d14cbd73-e249-497f-933c-6bdd5c5eee99", TRK="fcf42a62-c896-4e03-a0d3-6cccc95c9756";
const sqs={[CVR]:{sku:"MS-TRK-COVER-BLK",q:0,u:false},[BER]:{sku:"26714",q:3,u:false},[TRK]:{sku:"MS-TRK",q:5,u:false}};
const pushed=[];
const ADDR={name:"Aaron V",address_line1:"1 Main",city_locality:"X",state_province:"OR",postal_code:"97124",country_code:"US"};
const mk=(id,n,sku,qty)=>({shipment_id:id,shipment_number:n,external_shipment_id:"e"+n,shipment_status:"pending",order_date:"2026-12-18T17:57:01Z",created_at:"2026-12-18T21:50:05Z",carrier_id:"se-1",service_code:"ups_ground_saver",
  ship_to:ADDR,store_id:"se-3992297",packages:[{package_code:"package",weight:{value:32,unit:"ounce"},dimensions:{unit:"inch",length:17,width:10,height:2}}],items:[{sku,name:sku,quantity:qty||1,unit_price:20}],amount_paid:{amount:20},shipping_paid:{amount:0}});
const SHIPS=[mk("se-2001","4300","MS-TRK-COVER-BLK"), mk("se-2002","4301","MS-TRK-COVER-BLK"), mk("se-2003","4302","26714",2), mk("se-2004","4303","MS-TRK")];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); const m=(init.method||"GET");
  const INV="https://api.squarespace.com/1.0/commerce/inventory";
  if(u.startsWith(INV)){ const p=u.slice(INV.length);
    if(p==="/adjustments"){ pushed.push(JSON.parse(init.body)); return new Response(null,{status:204}); }
    const rows=Object.entries(sqs).map(([variantId,s])=>({variantId, sku:s.sku, descriptor:s.sku, isUnlimited:s.u, quantity:s.u?null:s.q}));
    if(p===""||p.startsWith("?")) return J({inventory:rows, pagination:{hasNextPage:false}});
    const ids=p.slice(1).split(","); return J({inventory:rows.filter(r=>ids.includes(r.variantId))}); }
  if(u.includes("squarespace.com")) return J({result:[],pagination:{hasNextPage:false},products:[]});
  if(u.includes("shipstation")){
    if(/\/shipments\/se-\d+/.test(u)){ const id=u.match(/se-\d+/)[0]; return J(SHIPS.find(x=>x.shipment_id===id)); }
    if(u.includes("/shipments?shipment_number=")){ const n=decodeURIComponent(u.split("shipment_number=")[1].split("&")[0]); return J({shipments:SHIPS.filter(s=>s.shipment_number===n),pages:1}); }
    if(u.includes("/shipments?")) return J({shipments:SHIPS,pages:1,total:SHIPS.length});
    return J({shipments:[],orders:[],labels:[],total:0,pages:0}); }
  return J({},404); };
// the switch already ran: counts are on hand
kv.set("lib:onhand1", JSON.stringify({t:1, done:2})); kv.set("lib:trackfix1", JSON.stringify({t:1})); kv.set("lib:kitfix1", JSON.stringify({t:1})); kv.set("lib:bundlefix1", JSON.stringify({t:1}));
{ const ps=[]; await worker.scheduled({}, env, {waitUntil(p){ ps.push(p); }}); await Promise.allSettled(ps); }
const setQ=(v,q)=>{ lib.m.items[v].q=q; lib.m.items[v].t=true; };
setQ(CVR,0); setQ(BER,1); setQ(TRK,4);
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const pg=await b.newPage({viewport:{width:1500,height:1000}, deviceScaleFactor:1});
pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
  rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(2500);
const D="/tmp/t49/"; fs.mkdirSync(D,{recursive:true});
ok(await pg.evaluate(()=>ONHAND27===true), "the station knows counts are on hand");
// tags
const tags=await pg.evaluate(()=>{ const t=(s,n)=>{ const x=stockBadge([s],{need:n}); return x?x.className+" | "+x.textContent:""; }; return {cvr:t("MS-TRK-COVER-BLK",1), ber:t("26714",2), trk:t("MS-TRK",1)}; });
console.log(JSON.stringify(tags));
ok(/warn/.test(tags.cvr) && /Backordered · none on the shelf/.test(tags.cvr), "on hand 0: Backordered · none on the shelf ("+tags.cvr+")");
ok(/warn/.test(tags.ber) && /Backordered · 1 on the shelf, needs 2/.test(tags.ber) && !/Short/.test(tags.ber), "on hand 1, order needs 2: Backordered ("+tags.ber+")");
ok(/ok/.test(tags.trk) && /On shelf · 4/.test(tags.trk) && !/spare/.test(tags.trk), "on hand 4: On shelf · 4 ("+tags.trk+")");
const os=await pg.evaluate(()=>Q.list.map(x=>x.number+"="+orderStock(x)));
ok(os.includes("4302=back") && os.includes("4300=back") && os.includes("4303=ready") && !os.some(o=>/short/.test(o)), "queue: Berger x2 and cover Backorder, Trickler In stock ("+os.join(" ")+")");
const bi=await pg.evaluate(()=>{ const f=n=>boItems(Q.list.find(x=>String(x.number)===n)).map(i=>i.key).join(","); return {b:f("4302"), t:f("4303")}; });
ok(/26714|BER-HT-264/.test(bi.b) && bi.t==="", "Backorders tab lists the short Berger line and nothing for the in-stock Trickler ("+JSON.stringify(bi)+")");
await pg.evaluate(()=>$("tabBatch").click()); await pg.waitForTimeout(800);
const boardTxt=await pg.locator(".g-row").allInnerTexts().catch(()=>[]);
ok(boardTxt.some(t=>/4302/.test(t) && /Backorder/i.test(t)) && !boardTxt.some(t=>/\bShort\b/.test(t)), "board stock column says Backorder, never Short");
ok(await pg.evaluate(()=>!/"Short"|Short · /.test(document.documentElement.innerHTML)), "no Short tag anywhere on the page");
await pg.screenshot({path:D+"board.png"});
// Inventory: On hand / Waiting / Available
await pg.click('#nav15 button[data-sec="inv"]'); await pg.waitForTimeout(300);
await pg.click('#nav15sub button[data-for="tabInv"]'); await pg.waitForTimeout(1500);
ok(await pg.evaluate(()=>IV.data && IV.data.onhand===true), "Inventory knows counts are on hand");
const hdr=await pg.locator(".iv-r.iv-h").first().innerText(); ok(/On hand/i.test(hdr) && /Available/i.test(hdr) && !/On shelf/i.test(hdr), "columns: On hand, Waiting, Available ("+hdr.replace(/\n/g," | ")+")");
const cvRow=await pg.locator('.iv-r[data-k="s:'+CVR+'"]').innerText(); ok(/-2/.test(cvRow) && /backordered/.test(cvRow), "cover: 0 on hand, 2 waiting, -2 available, backordered ("+cvRow.replace(/\n/g," | ")+")");
await pg.screenshot({path:D+"inventory.png"});
await pg.evaluate(()=>{ const r=ivRows().find(x=>x.sku==="MS-TRK-COVER-BLK"); ivAdjust(r,"set"); }); await pg.waitForTimeout(300);
await pg.fill("#ivQty","3"); await pg.waitForTimeout(100);
const msg=await pg.locator(".mc-modal-open").innerText(); console.log(msg.split("\n").filter(l=>/On hand/.test(l)).join(" | "));
ok(/On hand: 0 → 3 · available 1 after 2 waiting to ship/.test(msg), "dialog: on hand 0 → 3, available 1");
await pg.screenshot({path:D+"adjust.png"});
await pg.locator(".mc-modal-open button:has-text('Save')").click(); await pg.waitForTimeout(800);
ok(lib.m.items[CVR].q===3, "saved: cover on hand 3, not minus waiting ("+lib.m.items[CVR].q+")");
// phase 28: Berger's "Squarespace tracks stock" box (default unticked = Unlimited)
{ const bx=pg.locator('.iv-r[data-k="s:'+BER+'"] .iv-sq input').first(); ok(await bx.count()>0 && !(await bx.isChecked()), "Berger has a Squarespace box, unticked by default");
  await bx.check(); await pg.waitForTimeout(1500); ok(JSON.parse(kv.get("sqtrack1")||"{}").v?.[BER]===true, "ticking it saves"); }
// Update Squarespace
const btn=pg.locator("button:has-text('Update Squarespace')").first(); ok(await btn.count()>0, "Update Squarespace button for an Admin");
pushed.length=0; await btn.click(); await pg.waitForTimeout(300);
await pg.locator(".mc-modal-open button:has-text('Update Squarespace now')").click(); await pg.waitForTimeout(1200);
const pm=await pg.locator(".mc-modal-open").innerText();
ok(/Updated \d+ listing/.test(pm) && /26714/.test(pm), "result lists what changed ("+pm.split("\n").slice(0,4).join(" | ")+")");
const sent=pushed.flatMap(x=>x.setFiniteOperations||[]); ok(sent.some(o=>o.variantId===BER && o.quantity===0), "Berger: 1 on hand, 2 waiting -> 0 on the site");
ok(pushed.some(x=>(x.setUnlimitedOperations||[]).includes(TRK)), "Trickler stays Unlimited on the site");
await pg.screenshot({path:D+"push.png"});
// phase 28 filters: Backordered shows Berger; Squarespace "tracks stock" shows only Berger
await pg.locator(".mc-modal-open button:has-text('Close'), .mc-modal-open button:has-text('Cancel')").first().click().catch(()=>{}); await pg.waitForTimeout(300);
await pg.evaluate(()=>{ IV.fst="backordered"; renderBoard(); }); await pg.waitForTimeout(300);
let shown=await pg.locator(".iv-t .iv-r:not(.iv-h)").evaluateAll(a=>a.map(x=>x.dataset.k));
ok(shown.includes("s:"+BER) && !shown.includes("s:"+TRK) && !shown.includes("s:"+CVR), "Backordered filter: Berger (1 on hand, 2 waiting) yes; Trickler and cover (3 on hand now) no ("+shown.length+")");
ok(await pg.locator(".iv-filt select").count()>=2, "filter row has status and Squarespace selects");
await pg.evaluate(()=>{ IV.fst="any"; IV.fsq="on"; renderBoard(); }); await pg.waitForTimeout(300);
shown=await pg.locator(".iv-t .iv-r:not(.iv-h)").evaluateAll(a=>a.map(x=>x.dataset.k));
ok(shown.length===1 && shown[0]==="s:"+BER, "Squarespace tracks stock filter: only Berger ("+shown.join(",")+")");
await pg.evaluate(()=>{ IV.fsq="any"; renderBoard(); }); await pg.waitForTimeout(300);
// order-in part: the cover moves to Order-in parts, Squarespace can't track it, its count stays
await pg.locator('.iv-r[data-k="s:'+CVR+'"] .iv-sq:has-text("Order-in part") input').check(); await pg.waitForTimeout(2000);
ok(JSON.parse(kv.get("orderin1")||"{}").v?.[CVR]===true, "Order-in part box saves");
ok(await pg.locator('.iv-r[data-k="s:'+CVR+'"]').count()===0, "the cover left Stocked parts");
await pg.evaluate(()=>{ IV.sec="custom"; renderBoard(); }); await pg.waitForTimeout(300);
const oiRow=pg.locator('.iv-r[data-k="s:'+CVR+'"]'); ok(await oiRow.count()===1 && !(await oiRow.locator('.iv-sq:has-text("Squarespace")').count()), "it's under Order-in parts, with no Squarespace box");
ok(lib.m.items[CVR].q===3 && lib.m.items[CVR].t, "its count stays (3)");
const rf=await pg.evaluate(async(v)=>{ try{ await apiJ("/api/x/inv/sqtrack",{vids:[v],on:true}); return "ok"; }catch(e){ return String(e.status||e.message); } }, CVR);
ok(/409|Order-in/.test(rf), "Squarespace tracking is refused for an order-in part ("+rf+")");
await pg.evaluate(()=>{ IV.sec="stock"; renderBoard(); });
// a backorder mark clears itself when the order is covered and a part was checked in after the mark
{ const r1=await pg.evaluate(async(v)=>{ await apiJ("/api/bomark",{orders:["4303","4302"], on:true, who:"t"}); await loadBoMarks();
    await apiJ("/api/x/inv/adjust",{reason:"received", lines:[{kind:"store", vid:v, op:"inc", qty:1, sku:"MS-TRK", name:"Trickler"}]});
    boAuto28At=0; await boAuto28(); await new Promise(r=>setTimeout(r,800)); return Object.keys(BOM).sort().join(","); }, TRK);
  ok(r1==="4302", "mark on #4303 (Trickler in stock, received after the mark) cleared; #4302 (Berger short) stays ("+r1+")"); }
// ===== phase 29 (page) =====
// allocation: 1 cover on the shelf, #4300 and #4301 each need one: the older order gets it
lib.m.items[CVR].q=1; await pg.evaluate(async()=>{ await loadStock(); A29.at=0; });
await pg.waitForTimeout(500);
const al=await pg.evaluate(()=>{ A29.at=0; return ["4300","4301"].map(n=>n+"="+orderStock(Q.list.find(x=>String(x.number)===n))).join(" "); });
ok(/4300=(ready|untracked)/.test(al) && /4301=back/.test(al), "oldest order gets the 1 cover, the newer one is Backordered ("+al+")");
const bi2=await pg.evaluate(()=>boItems(Q.list.find(x=>String(x.number)==="4301")).map(i=>i.key).join(","));
ok(/COVER/.test(bi2), "Backorders tab lists the cover for #4301 ("+bi2+")");
// sections
await pg.evaluate(()=>{ IV.sec="stock"; IV.fsq="any"; IV.fst="any"; IV.fbr=""; IV.f="all"; IV.q=""; ivLoad(true); }); await pg.waitForTimeout(2500);
ok(await pg.locator('.iv-sec:has-text("To order")').count()===1 && await pg.locator('.iv-sec:has-text("Purchase orders")').count()===1 && await pg.locator('.iv-sec:has-text("Reports")').count()===1, "Inventory has To order, Purchase orders and Reports");
// item settings on Berger
await pg.locator('.iv-r[data-k="s:'+BER+'"] button:has-text("Settings")').click(); await pg.waitForTimeout(300);
const fz=pg.locator(".mc-modal-open .i29-f input"); await fz.nth(0).fill("3"); await fz.nth(1).fill("10"); await fz.nth(2).fill("Berger Bullets"); await fz.nth(4).fill("B2");
await pg.locator(".mc-modal-open button:has-text('Save')").click(); await pg.waitForTimeout(1200);
ok(await pg.evaluate(()=>I29.cfg["BER-HT-264-140-500"]&&I29.cfg["BER-HT-264-140-500"].rp===3&&I29.cfg["BER-HT-264-140-500"].loc==="B2"&&I29.cfg["BER-HT-264-140-500"].sq==="26714"), "Berger settings saved from the dialog");
ok(await pg.locator('.iv-r[data-k="s:'+BER+'"] .tag:has-text("Shelf B2")').count()===1, "row shows its shelf");
// To order: Berger (available -1 with reorder point 3) under its vendor, make a PO
await pg.evaluate(()=>{ IV.sec="reorder"; renderBoard(); }); await pg.waitForTimeout(500);
ok(await pg.locator('.i29-group:has-text("Berger Bullets")').count()===1, "To order groups Berger under its vendor");
await pg.locator('.i29-group:has-text("Berger Bullets") button:has-text("Make purchase order")').click(); await pg.waitForTimeout(300);
await pg.locator(".mc-modal-open button:has-text('Save as sent')").click(); await pg.waitForTimeout(2000);
let pos=await pg.evaluate(()=>I29.po.map(p=>p.vendor+":"+p.st+":"+p.lines.map(l=>l.sku+"x"+l.qty).join("|")));
ok(pos.some(x=>/^Berger Bullets:open:BER-HT-264-140-500x\d+/.test(x)), "PO made from To order and sent ("+pos.join(" ; ")+")");
await pg.evaluate(()=>{ IV.sec="stock"; renderBoard(); }); await pg.waitForTimeout(300);
ok(await pg.locator('.iv-r[data-k="s:'+BER+'"] .tag:has-text("on order")').count()===1, "Berger shows units on order");
// receive part of it on the PO screen
await pg.evaluate(()=>{ IV.sec="po"; renderBoard(); }); await pg.waitForTimeout(300);
const ber0=lib.m.items[BER].q;
await pg.locator('.i29-group button:has-text("Receive")').first().click(); await pg.waitForTimeout(300);
await pg.locator(".mc-modal-open .qin").first().fill("2"); await pg.locator(".mc-modal-open button:has-text('Receive')").last().click(); await pg.waitForTimeout(2500);
ok(lib.m.items[BER].q===ber0+2, "received 2 against the PO: Berger "+ber0+" -> "+lib.m.items[BER].q);
pos=await pg.evaluate(()=>I29.po.map(p=>p.st)); ok(pos.includes("partial"), "PO partly received ("+pos.join(",")+")");
// reports + snapshot
await pg.evaluate(()=>{ IV.sec="rep"; renderBoard(); }); await pg.waitForTimeout(1500);
ok(await pg.locator('.i29-group:has-text("Movement")').count()===1 && await pg.locator('.i29-group:has-text("Not selling")').count()===1, "Reports shows movement and not-selling lists");
pg.once("dialog", d=>d.accept("Year-end 2026"));
await pg.locator('button:has-text("Take snapshot now")').click(); await pg.waitForTimeout(2000);
ok(await pg.locator('.i29-group:has-text("Year-end 2026")').count()===1, "snapshot taken and listed");
// due to count filter exists
await pg.evaluate(()=>{ IV.sec="stock"; renderBoard(); }); await pg.waitForTimeout(300);
ok(await pg.locator('.iv-filt select option[value="due"]').count()===1, "Stock status has Due to count");
await pg.screenshot({path:D+"phase29.png"});
// ===== phase 30 =====
// To order shows the sales pace column; PO editor spreads freight into a landed cost
await pg.evaluate(()=>{ IV.sec="reorder"; renderBoard(); }); await pg.waitForTimeout(400);
ok(await pg.locator('.iv-sec:has-text("Holds")').count()===1 && await pg.locator('.iv-sec:has-text("Pick list")').count()===1, "Inventory has Holds and Pick list");
await pg.evaluate(()=>{ IV.sec="po"; renderBoard(); }); await pg.waitForTimeout(300);
await pg.locator('button:has-text("New purchase order")').click(); await pg.waitForTimeout(300);
await pg.locator('.mc-modal-open input[placeholder^="Add item"]').fill("BER-HT-264-140-500"); await pg.locator('.mc-modal-open input[placeholder^="Add item"]').press("Enter"); await pg.waitForTimeout(200);
await pg.locator(".mc-modal-open .i29-t .qin").nth(0).fill("10"); await pg.locator(".mc-modal-open .i29-t .qin").nth(1).fill("100");
await pg.locator('.mc-modal-open input[placeholder="Freight $"]').fill("50"); await pg.waitForTimeout(200);
const ld=await pg.locator(".mc-modal-open .i29-land").first().textContent();
ok(/105\.00/.test(ld), "PO editor shows landed cost while typing (100 + 50/10 = "+ld+")");
await pg.locator(".mc-modal-open button:has-text('Save as sent')").click(); await pg.waitForTimeout(2000);
ok(await pg.evaluate(()=>I29.po.some(p=>p.extra&&p.extra.freight===50&&p.lines[0].landed===105)), "PO saved with freight and landed cost");
ok(await pg.locator('.i29-group:has-text("landed")').count()>=1, "PO list shows the landed total");
// receive it with the cost box on: Pricing cost changes
await pg.locator('.i29-group:has-text("landed") button:has-text("Receive")').first().click(); await pg.waitForTimeout(300);
ok(await pg.locator(".mc-modal-open #i29CostBox").isChecked(), "Receive offers to update costs");
await pg.locator(".mc-modal-open .qin").first().fill("10"); await pg.locator(".mc-modal-open button:has-text('Receive')").last().click(); await pg.waitForTimeout(2500);
const cst=await pg.evaluate(()=>(IV.data.costs||{})["BER-HT-264-140-500"]);
ok(cst>0, "Berger cost set from the landed cost ("+cst+")");
// hold 1 Berger for a dealer: row shows it, available drops, Holds lists it, release
await pg.evaluate(()=>{ IV.sec="stock"; renderBoard(); }); await pg.waitForTimeout(400);
const av0=await pg.evaluate(v=>ivRows().find(r=>r.vid===v).avail, BER);
await pg.locator('.iv-r[data-k="s:'+BER+'"] button:has-text("Hold")').click(); await pg.waitForTimeout(300);
const hz=pg.locator(".mc-modal-open .i29-f input"); await hz.nth(0).fill("1"); await hz.nth(2).fill("Dealer X");
await pg.locator(".mc-modal-open button:has-text('Hold')").last().click(); await pg.waitForTimeout(1500);
const av1=await pg.evaluate(v=>ivRows().find(r=>r.vid===v).avail, BER);
ok(av1===av0-1, "a hold takes the unit off Available ("+av0+" -> "+av1+")");
ok(await pg.locator('.iv-r[data-k="s:'+BER+'"] .i30-held:has-text("1 held for Dealer X")').count()===1, "row shows what's held and for whom");
await pg.evaluate(()=>{ IV.sec="hold"; renderBoard(); }); await pg.waitForTimeout(400);
ok(await pg.locator('.i29-r:has-text("Dealer X")').count()===1, "Holds lists it");
pg.once("dialog", d=>d.accept()); await pg.locator('.i29-r:has-text("Dealer X") button:has-text("Release")').click(); await pg.waitForTimeout(1500);
ok(await pg.evaluate(()=>I29.holds.length===0), "released");
// pick list in shelf order
await pg.evaluate(()=>{ IV.sec="pick"; renderBoard(); }); await pg.waitForTimeout(500);
const pk=await pg.evaluate(()=>{ const p=i30PickRows(); return {o:p.orders, locs:p.rows.map(r=>r.loc), n:p.rows.length}; });
ok(pk.n>0 && pk.locs.join("|")===pk.locs.slice().sort((a,b)=>(a?0:1)-(b?0:1)||a.localeCompare(b)).join("|"), "pick list adds up ready orders, shelf order, no-shelf last ("+JSON.stringify(pk)+")");
ok(await pg.locator('button:has-text("Print pick list")').count()===1, "pick list can print");
// sales-based suggestion
const sg=await pg.evaluate(()=>{ I29.span=30; return i29Sug({mv:{out30:30,out90:30}, cfg:{lead:10}, avail:12, qty:12, inc:0}); });
ok(sg && sg.rp===15 && sg.days===12 && sg.upTo===45, "suggestion: 1 a day, 10 day lead -> reorder at 15, order up to 45 ("+JSON.stringify(sg)+")");
await pg.evaluate(()=>{ IV.sec="stock"; renderBoard(); }); await pg.waitForTimeout(300);
ok(await pg.locator('.iv-filt select option[value="noloc"]').count()===1 && await pg.locator('.iv-filt button:has-text("Shelf labels for")').count()===1, "No shelf location filter and shelf labels button");
await pg.screenshot({path:D+"phase30.png"});
// pre-built kits: a kit order waiting to ship comes off the kit's Available; below 0 is Backordered
const kr=await pg.evaluate(()=>{ const save=IV.data.pending, c=IV.data.prepack.counts; const k=ivRows().find(r=>r.kind==="pp"); if(!k) return null; const old=c[k.id]; c[k.id]=1;
  IV.data.pending=Object.assign({}, save, {[k.id.replace("PK","KIT")]:3}); const r=ivRows().find(x=>x.key===k.key); const cell=ivRow(r).textContent; const bo=(IV.fst="backordered", ivExtraOk(r)); IV.fst="any"; IV.data.pending=save; c[k.id]=old; return {pend:r.pend, avail:r.avail, cell, bo}; });
ok(kr && kr.pend===3 && kr.avail===-2 && kr.bo && /backorder/i.test(kr.cell), "a kit with 1 on the shelf and 3 waiting shows 2 backordered ("+JSON.stringify(kr)+")");
// Count due: a fresh history flags nothing; an item is due only once its schedule has passed since its last count
const du=await pg.evaluate(()=>{ const n0=ivRows().filter(r=>r.due).length; const r=ivRows().find(x=>x.kind==="store"&&x.tracked&&!x.combo); const k=r.key.slice(2);
  const save=I29.log, sc=I29.counted; I29.counted={}; I29.log=[{t:Date.now()-100*864e5, kind:"store", vid:k, op:"set", qty:5, key:"c1"}]; const d1=ivRows().find(x=>x.key===r.key).due;
  I29.log=[{t:Date.now()-2*864e5, kind:"store", vid:k, op:"set", qty:5, key:"c2"}]; const d2=ivRows().find(x=>x.key===r.key).due; I29.log=save; I29.counted=sc; return {n0,d1,d2}; });
ok(du.n0===0 && du.d1===true && du.d2===false, "Count due: none on a new history, due 100 days after a count, not 2 days after ("+JSON.stringify(du)+")");
// split orders: only the package with the short part is Backordered; the other package ships
const sp=await pg.evaluate(async()=>{ const keepQ=Q.list, keepB=BOM; const trk=ivRows().find(r=>r.sku==="MS-TRK"), ber=ivRows().find(r=>/^BER-/.test(r.sku||""));
  const mk=(sid,sku,qty,t)=>({shipment_id:sid, number:"7700", order_date:t, items:[{sku, qty, name:sku}], ship_to:{name:"Split Test"}});
  const A=mk("se-9001","MS-TRK",1,"2026-12-01T00:00:00Z"), B=mk("se-9002",ber.sqSku||ber.sku,9999,"2026-12-01T00:00:00Z");
  Q.list=[A,B]; BOM={}; A29.at=0; A29.list=null; const s1=[orderStock(A), orderStock(B)];
  BOM={"7700":{t:Date.now()}}; A29.at=0; const s2=[boMarked(A), boMarked(B)];
  BOM={"se-9002":{t:Date.now()}}; const s3=[boMarked(A), boMarked(B)], key=[boKey(A), boKey(B)];
  const C=mk("se-9003","ZZ-NOT-A-SKU",1,"2026-12-01T00:00:00Z"); Q.list=[A,B,C]; BOM={"7700":{t:Date.now()}}; A29.at=0; const s5=boMarked(C);
  Q.list=[B]; BOM={"7700":{t:Date.now()}}; const s4=boMarked(B), k4=boKey(B);
  Q.list=keepQ; BOM=keepB; A29.at=0; A29.list=null; return {s1,s2,s3,key,s4,k4,s5,trk:trk&&trk.qty}; });
ok(sp.s1[0]==="ready" && sp.s1[1]==="back", "split order: the package with stock is ready, the short one is Backordered ("+sp.s1.join(", ")+")");
ok(sp.s2[0]===false && sp.s2[1]===true, "a mark on the whole order holds only the short package ("+sp.s2.join(", ")+")");
ok(sp.s3[0]===false && sp.s3[1]===true && sp.key.join(",")==="se-9001,se-9002", "marking one package marks that package only ("+sp.key.join(", ")+")");
ok(sp.s4===true && sp.k4==="7700", "an order in one package keeps its mark by order number");
ok(sp.s5===false, "a package with no known shortage doesn't inherit the whole-order mark");
// receive page reads on-hand too
// a counted item that matched in Count mode still counts as counted (clears Count due)
const cm=await pg.evaluate(async()=>{ const r=ivRows().find(x=>x.kind==="store"&&x.tracked&&!x.combo); const res=await apiJ("/api/x/inv2/counted",{keys:[r.vid]}); I29.counted=res.counted;
  const save=I29.log; I29.log=[{t:Date.now()-100*864e5, kind:"store", vid:r.vid, op:"set", qty:5, key:"c1"}]; const d=ivRows().find(x=>x.key===r.key).due; I29.log=save; return {d, c:!!(res.counted[r.vid]&&res.counted[r.vid].c)}; });
ok(cm.c && cm.d===false, "a matching count is remembered and clears Count due ("+JSON.stringify(cm)+")");
const UV=Object.keys(lib.m.items).find(v=>/COVER/.test(lib.m.items[v].s)); lib.m.items[UV].t=false; lib.m.items[UV].q=0; // not counted before the Receive page loads
// Phase 33: low supplies sit behind a warning badge (no pop-up per label); a click off the order panel closes it
const w33=await pg.evaluate(async()=>{ const out={};
  warn33Low([{name:"Small box",count:3},{name:"Packing tape",count:1}]); const b=document.getElementById("warnBadge");
  out.badge=b&&b.textContent; out.left=!!b && b.parentNode.firstChild===b; b.click(); await new Promise(r=>setTimeout(r,100));
  const mo=document.querySelector(".mc-modal-open"); out.list=!!mo && /Small box/.test(mo.textContent) && /3 left/.test(mo.textContent); if(mo) mo.remove();
  warn33Low([]); out.gone=!document.getElementById("warnBadge");
  setMode("batch"); BT.view="list"; renderBoard(); await new Promise(r=>setTimeout(r,300));
  const x=Q.list[0]; if(!x){ out.noOrder=true; return out; }
  openDrawer(x); await new Promise(r=>setTimeout(r,200)); out.open=!!G.open;
  document.querySelector(".g-drawer").click(); await new Promise(r=>setTimeout(r,80)); out.stayIn=!!G.open;
  const hdr=document.querySelector("header")||document.body; hdr.click(); await new Promise(r=>setTimeout(r,120)); out.closed=!G.open;
  return out; });
ok(w33.badge==="⚠ 2" && w33.left && w33.list && w33.gone, "low supplies show as a ⚠ badge at the left of the header with a list behind it ("+JSON.stringify(w33)+")");
ok(w33.noOrder || (w33.open && w33.stayIn && w33.closed), "a click inside the order panel keeps it; a click off it closes it ("+JSON.stringify(w33)+")");
await pg.goto("http://t.local/receive"); await pg.waitForTimeout(1500);
ok(await pg.evaluate(()=>typeof onhand!=="undefined" && onhand===true), "Receive page knows counts are on hand");
// Receive page: an item the station wasn't counting is counted with what was received (no box to tick)
const rv=await pg.evaluate(async vid=>{ if(!items.get(vid)) return {none:true}; addOne(items.get(vid), 3); for(let i=0;i<30 && !live.get(vid);i++) await new Promise(r=>setTimeout(r,100));
  if(!live.get(vid)){ const r=await call("/api/stock?ids="+vid); applyInventory(r.inventory); } renderBatch();
  const was=live.get(vid).unlimited, cell=document.body.textContent.includes("Not counted yet"), box=!!document.querySelector(".trk input");
  await receiveAll(false); await new Promise(r=>setTimeout(r,800)); return {vid, was, cell, box, after:live.get(vid)}; }, UV);
ok(!rv.none && rv.was && rv.cell && !rv.box && rv.after && rv.after.unlimited===false && rv.after.qty===3 && lib.m.items[UV].t===true && lib.m.items[UV].q===3, "Receive 3 of a not-counted item: counted 3, no Switch to count box ("+JSON.stringify(rv)+")");
ok(!errs.length, "no page errors ("+errs.join("; ")+")");
await b.close();
console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
