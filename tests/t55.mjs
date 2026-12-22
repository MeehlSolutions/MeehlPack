// Phase 35: the Receive page only offers things that are really on the shelf. Trickler listings (kits with/without scale,
// cover, pre-orders) can't be searched, scanned, received or counted; the pre-built kits can.
// node tests/t55.mjs [worker path]   (screens to /tmp/t55; needs /tmp/recvbuild like t49)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const mod=await import(process.argv[2]||process.cwd()+"/dist/_worker.js?"+Date.now()); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const store=new Map(); const lib=new mod.StockLib({storage:{ async get(k){ return store.has(k)?structuredClone(store.get(k)):undefined; }, async put(k,v){ store.set(k,structuredClone(v)); } }});
const STOCKLIB={ idFromName(){ return "main"; }, get(){ return { fetch:(u,init)=>lib.fetch(new Request(u,init)) }; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV,STOCKLIB};
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const TRK="fcf42a62-c896-4e03-a0d3-6cccc95c9756", CVR="71c40c99-6788-44b2-9fe0-86a0aaa456dc", ULT="555a7cf0-7b6a-422d-b85d-0cd8a90c65ff", FXC="a026e61e-08eb-412a-8a65-d239a5ffa5c8", B2="4ff2d6b9-ef00-41f9-aae1-6acc3f753d4a";
const NEWV="11111111-2222-4333-8444-555555555555"; // a listing the station catalog doesn't have
const sqs={[TRK]:"MS-TRK",[CVR]:"MS-TRK-COVER-BLK",[ULT]:"MS-TRK-ULT",[FXC]:"MS-TRK-FX123-CVR",[B2]:"MS-BRIDGE-ACCE-BRASS-RAW-2PK",[NEWV]:"MS-TRK-STD-CVR"};
const SHIPS=[["se-1","4300","MS-TRK-ULT",2],["se-2","4301","MS-TRK-STD",1],["se-3","4302","SQ5678124",1]].map(([id,n,sku,q])=>({shipment_id:id,shipment_number:n,shipment_status:"pending",created_at:"2026-12-18T21:50:05Z",ship_to:{name:"A",country_code:"US"},packages:[],items:[{sku,name:sku,quantity:q,unit_price:20}]}));
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); const INV="https://api.squarespace.com/1.0/commerce/inventory";
  if(u.startsWith(INV)){ const p=u.slice(INV.length); if(p==="/adjustments") return new Response(null,{status:204});
    const rows=Object.entries(sqs).map(([variantId,sku])=>({variantId,sku,descriptor:sku,isUnlimited:false,quantity:5}));
    if(p===""||p.startsWith("?")) return J({inventory:rows,pagination:{hasNextPage:false}}); const ids=p.slice(1).split(","); return J({inventory:rows.filter(r=>ids.includes(r.variantId))}); }
  if(u.includes("squarespace.com")) return J({result:[],pagination:{hasNextPage:false},products:[]});
  if(u.includes("shipstation")) return J(u.includes("/shipments?")?{shipments:SHIPS,pages:1,total:2}:{shipments:[],orders:[],labels:[],total:0,pages:0});
  return J({},404); };
for(const k of ["trackfix1","kitfix1","bundlefix1"]) kv.set("lib:"+k, JSON.stringify({t:1})); kv.set("lib:onhand1", JSON.stringify({t:1,done:2}));
kv.set("prepack", JSON.stringify({defs:null,counts:{"MS-PK-STD":22,"MS-PK-ULT":8},log:[],used:{},kitfix1:{t:1},bundlefix1:{t:1},onhand1:{t:1}}));
{ const ps=[]; await worker.scheduled({}, env, {waitUntil(p){ ps.push(p); }}); await Promise.allSettled(ps); }
const q=v=>lib.m.items[v].q; lib.m.items[TRK].q=5; lib.m.items[TRK].t=true; lib.m.items[CVR].q=5; lib.m.items[CVR].t=true;
const kits=()=>store.get("doc:prepack").counts;
const b=await chromium.launch();
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const D="/tmp/t55/"; fs.mkdirSync(D,{recursive:true}); let failAdjust=false;
async function open(vp, seed){ const pg=await b.newPage({viewport:vp});
  pg.on("pageerror",e=>ok(false,"page error "+e.message)); pg.on("dialog",d=>d.accept());
  await pg.route("**/*", async rt=>{ const r0=rt.request(), u=r0.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    if(failAdjust && u.endsWith("/api/stock/adjust")){ failAdjust=false; return rt.fulfill({status:502,contentType:"application/json",body:'{"error":"x","message":"Test outage."}'}); }
    const r=await worker.fetch(new Request(u,{method:r0.method(),headers:Object.assign({},r0.headers(),{cookie:ck}),body:r0.postData()||undefined}),env,{waitUntil(){}});
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(s=>{ localStorage.setItem("packPin","1234"); window.print=()=>{}; if(s && !localStorage.getItem("seeded")){ localStorage.setItem("seeded","1"); for(const k in s) localStorage.setItem(k,s[k]); } }, seed||null);
  await pg.goto("http://t.local/receive"); await pg.waitForTimeout(1500); return pg; }
const line=(vid,qty)=>({vid,qty,labels:0,lt:true,track:true,total:0,tt:false});
const pg=await open({width:1400,height:900},{recvBatch:JSON.stringify({ref:"",sel:ULT,lines:[line(ULT,3),line(CVR,1)]})});
const lines=()=>pg.evaluate(()=>B.lines.map(l=>itemFor(l.vid).sku+"x"+l.qty)); const msg=()=>pg.locator("#msg").innerText();
ok((await lines()).join()==="MS-TRK-COVER-BLKx1" && /taken off/.test(await msg()), "a saved batch loses its listing and says so: "+await msg());
await pg.evaluate(()=>{ B={ref:"",lines:[],sel:null}; saveB(); renderBatch(); });
const list=async t=>{ await pg.fill("#find",t); return pg.locator("#sugg .sku").allInnerTexts(); };
const r1=await list("trickler"); console.log(r1); await pg.screenshot({path:D+"search.png"});
ok(["MS-TRK","MS-TRK-COVER-BLK","MS-PK-STD","MS-PK-ULT"].every(s=>r1.includes(s)) && !r1.some(s=>/^MS-TRK-(STD|ULT|FX|CVR|PRE)|^MS-KIT-(STD|ULT)/.test(s)), "typing Trickler lists only what's on the shelf");
ok((await list("MS-TRK-")).join()===(await list("ms-trk-")).join() && !(await list("MS-TRK-")).some(s=>/-(STD|ULT|FX123|CVR|PRE)/.test(s)), "nor does typing the SKU");
ok((await list("fx-123")).join()==="AND-FX123", "FX-123 lists just the scale");
ok((await list("raw 2")).includes("MS-BRIDGE-ACCE-BRASS-RAW-2PK") || (await list("BRIDGE")).includes("MS-BRIDGE-ACCE-BRASS-RAW-2PK"), "other brands' listings unchanged");
const enter=async t=>{ await pg.fill("#find",t); await pg.press("#find","Enter"); await pg.waitForTimeout(80); };
await enter("MS-TRK-ULT-FX123-CVR"); ok((await lines()).length===0 && /Trickler, the Ultimate Kit, the FX-123 scale, the cover/.test(await msg()), "scanning a listing adds nothing: "+await msg());
await enter("SQ7382314"); ok((await lines()).length===0, "old pre-order code adds nothing");
await enter("MS-TRK-ULT"); ok((await lines()).join()==="MS-PK-ULTx1", "the kit shelf label adds the Ultimate Kit");
await pg.evaluate(()=>{ setQty(B.lines[0],3); renderBatch(); }); await enter("MS-TRK"); await enter("MS-TRK"); await pg.screenshot({path:D+"batch.png"});
const t0=q(TRK); failAdjust=true; await pg.evaluate(()=>receiveAll(false)); ok(/kits were added/.test(await msg()) && (await lines()).join()==="MS-TRKx2" && kits()["MS-PK-ULT"]===11, "an outage halfway: kits are in and off the batch, the rest stays: "+await msg());
ok(await pg.evaluate(()=>live.get("pp:MS-PK-ULT").qty)===11, "the page shows the real kit count"); await enter("MS-TRK-COVER-BLK"); // editing the batch makes a new key
await pg.evaluate(()=>receiveAll(false)); await pg.waitForTimeout(300);
ok(kits()["MS-PK-ULT"]===11 && kits()["MS-PK-STD"]===22, "retry adds 3 kits once (8 -> "+kits()["MS-PK-ULT"]+")"); ok(q(TRK)===t0+2 && q(CVR)===6, "Tricklers +2, cover +1, nothing else moves"); console.log(await msg());
ok(store.get("doc:invlog").some(e=>e.kind==="pp"&&e.id==="MS-PK-ULT"&&e.reason==="received"&&e.qty===3), "kit receipt is in the inventory history");
// count
await pg.evaluate(()=>setMode("count")); await enter("MS-PK-STD"); await enter("MS-TRK-COVER-BLK"); await pg.evaluate(()=>{ B.lines.forEach(l=>setQty(l,7)); renderBatch(); });
await pg.evaluate(()=>countCheck()); await pg.waitForTimeout(200); const cells=await pg.locator("tr.line").allInnerTexts(); console.log(cells); await pg.screenshot({path:D+"count.png"});
ok(cells.some(c=>/MS-PK-STD/.test(c)&&/22 → 7/.test(c)&&/\t2\t/.test(c)), "count shows kits 22 -> 7 with 2 waiting (one under an old code)");
await pg.evaluate(()=>countPush()); await pg.evaluate(()=>countPush()); await pg.waitForTimeout(300); ok(kits()["MS-PK-STD"]===7 && q(CVR)===7, "count sets the kit and the cover");
// server rule
const adj=o=>worker.fetch(new Request("http://t.local/api/stock/adjust",{method:"POST",headers:{cookie:ck,"x-pack-pin":"1234","content-type":"application/json"},body:JSON.stringify(o)}),env,{waitUntil(){}});
const k0=q(TRK); const r=await adj({src:"recv",inc:[{variantId:ULT,quantity:4}],key:"oldpage-0001"}); ok(r.status===400 && q(TRK)===k0, "server refuses a listing from an old open page: "+(await r.json()).message);
ok((await adj({src:"count",set:[{variantId:NEWV,quantity:4}],key:"oldpage-0002"})).status===400, "also one the catalog doesn't have");
ok((await adj({src:"return",inc:[{variantId:ULT,quantity:1}],key:"rma-000001"})).status===200 && q(TRK)===k0+1, "a customer return of a listing still works");
const ph=await open({width:390,height:844}); await ph.fill("#find","trickler"); await ph.screenshot({path:D+"phone.png"}); ok(await ph.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), "phone: nothing wider than the screen");
await b.close(); console.log(fails?fails+" FAILED":"ALL PASS"); process.exit(fails?1:0);
