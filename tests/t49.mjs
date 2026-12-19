// Phase 27 (page): stock tags say Last one / Short, the queue says Short, Inventory shelf counts go below 0 with the library.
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
const ADDR={name:"Aaron V",address_line1:"1 Main",city_locality:"X",state_province:"OR",postal_code:"97124",country_code:"US"};
const mk=(id,n,sku,qty)=>({shipment_id:id,shipment_number:n,external_shipment_id:"e"+n,shipment_status:"pending",order_date:"2026-12-18T17:57:01Z",created_at:"2026-12-18T21:50:05Z",carrier_id:"se-1",service_code:"ups_ground_saver",
  ship_to:ADDR,store_id:"se-3992297",packages:[{package_code:"package",weight:{value:32,unit:"ounce"},dimensions:{unit:"inch",length:17,width:10,height:2}}],items:[{sku,name:sku,quantity:qty||1,unit_price:20}],amount_paid:{amount:20},shipping_paid:{amount:0}});
const SHIPS=[mk("se-2001","4300","MS-TRK-COVER-BLK"), mk("se-2002","4301","MS-TRK-COVER-BLK"), mk("se-2003","4302","26714")];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); const m=(init.method||"GET");
  const INV="https://api.squarespace.com/1.0/commerce/inventory";
  if(u.startsWith(INV)){ const p=u.slice(INV.length);
    if(p==="/adjustments") return new Response(null,{status:204});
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
// start the library (no cover fix: it was counted since)
kv.set("lib:coverfix27", JSON.stringify({t:1, skip:"test"})); kv.set("lib:trackfix1", JSON.stringify({t:1})); kv.set("shipfix27:cron", JSON.stringify({done:{}, at:Date.now(), idle:true}));
{ const ps=[]; await worker.scheduled({}, env, {waitUntil(p){ ps.push(p); }}); await Promise.allSettled(ps); }
const setQ=(v,q)=>{ lib.m.items[v].q=q; lib.m.items[v].t=true; };
setQ(CVR,0); setQ(BER,-2); setQ(TRK,4);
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
// tags
const tags=await pg.evaluate(()=>{ const t=s=>{ const x=stockBadge([s],{need:1}); return x?x.className+" | "+x.textContent:""; }; return {cvr:t("MS-TRK-COVER-BLK"), ber:t("26714"), trk:t("MS-TRK")}; });
console.log(JSON.stringify(tags));
ok(/warn/.test(tags.cvr) && /Last one · none spare after open orders/.test(tags.cvr) && !/In stock/.test(tags.cvr), "count 0: Last one, none spare ("+tags.cvr+")");
ok(/bad/.test(tags.ber) && /Short 2/.test(tags.ber) && !/In stock/.test(tags.ber), "count -2: Short 2 in red ("+tags.ber+")");
ok(/ok/.test(tags.trk) && /In stock · 4 spare after open orders/.test(tags.trk), "count 4: In stock, 4 spare ("+tags.trk+")");
const os=await pg.evaluate(()=>Q.list.map(x=>x.number+"="+orderStock(x)));
ok(os.includes("4302=short") && os.includes("4300=ready"), "queue: Berger order Short, cover order In stock ("+os.join(" ")+")");
await pg.evaluate(()=>$("tabBatch").click()); await pg.waitForTimeout(800);
const boardTxt=await pg.locator(".g-row").allInnerTexts().catch(()=>[]);
ok(boardTxt.some(t=>/4302/.test(t) && /Short/i.test(t)), "board stock column says Short");
await pg.screenshot({path:D+"board.png"});
// Inventory: set shelf count 0 with 2 covers waiting -> -2
await pg.click('#nav15 button[data-sec="inv"]'); await pg.waitForTimeout(300);
await pg.click('#nav15sub button[data-for="tabInv"]'); await pg.waitForTimeout(1500);
ok(await pg.evaluate(()=>IV.data && IV.data.lib===true), "Inventory knows the library is on");
await pg.evaluate(()=>{ const r=ivRows().find(x=>x.sku==="MS-TRK-COVER-BLK"); ivAdjust(r,"set"); }); await pg.waitForTimeout(300);
await pg.fill("#ivQty","0"); await pg.waitForTimeout(100);
const msg=await pg.locator(".mc-modal-open").innerText(); console.log(msg.split("\n").filter(l=>/Store stock/.test(l)).join(" | "));
ok(/Store stock: 0 → -2 \(0 on the shelf minus 2 waiting to ship, backorders included\)/.test(msg), "dialog: 0 on the shelf minus 2 waiting = -2");
await pg.screenshot({path:D+"adjust.png"});
await pg.locator(".mc-modal-open button:has-text('Save')").click(); await pg.waitForTimeout(800);
ok(lib.m.items[CVR].q===-2, "saved: cover count -2 ("+lib.m.items[CVR].q+")");
ok(!errs.length, "no page errors ("+errs.join("; ")+")");
await b.close();
console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
