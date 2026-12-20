// Phase 24: stock library (server). node tests/t46.mjs [worker path]
const mod=await import(process.argv[2]||new URL("../dist/_worker.js", import.meta.url).href); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const store=new Map(); const lib=new mod.StockLib({storage:{ async get(k){ return store.has(k)?structuredClone(store.get(k)):undefined; }, async put(k,v){ store.set(k,structuredClone(v)); } }});
// test seeds of shared docs replace the stock library copy too (phase 29 keeps them there)
const tset=(k,v)=>{ store.delete("doc:"+k); kv.set(k,v); };
const STOCKLIB={ idFromName(){ return "main"; }, get(){ return { fetch:(u,init)=>lib.fetch(new Request(u,init)) }; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV,STOCKLIB,STOCK_ONHAND:"off"}; // the library's first version (orders came off at intake); on-hand counts are tests/t48
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const TRK="fcf42a62-c896-4e03-a0d3-6cccc95c9756", STD="0de173b4-8219-4b45-abe5-bad277c02e1a", UFX="9474b0af-34aa-435f-ab2b-68e886e61b2a", FX="c4198c10-1162-48af-a9d7-4a47ca1651a1", CVR="71c40c99-6788-44b2-9fe0-86a0aaa456dc";
const BER="d14cbd73-e249-497f-933c-6bdd5c5eee99", BOT="5d73a63d-442c-4104-8287-2fd978c15c20";
const HK="76751a7b-83e3-4f2e-9f22-38c2e9bfb4f2", HT="da005a51-e896-47b3-affa-9f0ba1ad59f6", HB="3a1b9cf5-3d50-40ad-83e0-c032948c05e0", BR="3f007289-24b5-47cd-b13f-eb0175fdce18", BR2="4ff2d6b9-ef00-41f9-aae1-6acc3f753d4a";
const sqs={[TRK]:{sku:"MS-TRK",q:37,u:false},[STD]:{sku:"MS-TRK-STD",q:23,u:false},[UFX]:{sku:"MS-TRK-ULT-FX123",q:0,u:true},[FX]:{sku:"AND-FX123",q:5,u:false},[CVR]:{sku:"MS-TRK-COVER-BLK",q:0,u:true},[BER]:{sku:"26714",q:10,u:false},[BOT]:{sku:"SQ0781617",q:0,u:false},
  [HK]:{sku:"MS-CATCH-HEND-KIT",q:50,u:false},[HT]:{sku:"MS-CATCH-HEND",q:25,u:false},[HB]:{sku:"MS-BRKT-HEND-BIN",q:0,u:true},[BR]:{sku:"MS-BRIDGE-ACCE-BRASS-RAW",q:5,u:false},[BR2]:{sku:"MS-BRIDGE-ACCE-BRASS-RAW-2PK",q:0,u:true}};
const sqAdj=[]; let orders=[]; const ships={};
const T0=Date.parse("2026-12-19T10:00:00Z"); let now=T0; Date.now=()=>now;
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s});
  const INV="https://api.squarespace.com/1.0/commerce/inventory";
  if(u.startsWith(INV)){ const p=u.slice(INV.length);
    if(p==="/adjustments"){ const b=JSON.parse(init.body); sqAdj.push(b);
      for(const o of b.setFiniteOperations||[]){ sqs[o.variantId].u=false; sqs[o.variantId].q=o.quantity; }
      for(const v of b.setUnlimitedOperations||[]) sqs[v].u=true;
      for(const o of b.decrementOperations||[]) sqs[o.variantId].q-=o.quantity;
      for(const o of b.incrementOperations||[]) sqs[o.variantId].q+=o.quantity;
      return new Response(null,{status:204}); }
    const rows=Object.entries(sqs).map(([variantId,s])=>({variantId, sku:s.sku, descriptor:s.sku, isUnlimited:s.u, quantity:s.u?null:s.q}));
    if(p===""||p.startsWith("?")) return J({inventory:rows, pagination:{hasNextPage:false}});
    const ids=p.slice(1).split(","); return J({inventory:rows.filter(r=>ids.includes(r.variantId))}); }
  if(u.startsWith("https://api.squarespace.com/1.0/commerce/orders")) return J({result:orders, pagination:{hasNextPage:false}});
  if(u.startsWith("https://api.shipstation.com/v2")){ const p=u.slice("https://api.shipstation.com/v2".length); let m;
    if((m=p.match(/^\/shipments\/(se-\d+)$/))) return J(ships[m[1]]);
    if(p.startsWith("/labels?")) return J({labels:[], pages:1});
    if(p.startsWith("/shipments?")) return J({shipments:[], pages:1});
    return J({}); }
  return new Response("{}",{status:404}); };
async function W(path, body){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; }
const cron=async()=>{ const ps=[]; await worker.scheduled({}, env, {waitUntil(p){ ps.push(p); }}); await Promise.allSettled(ps); await new Promise(r=>setTimeout(r,50)); };
const get=async ids=>{ const [,r]=await W("/api/stock?ids="+ids.join(",")); return Object.fromEntries((r.inventory||[]).map(x=>[x.variantId,x])); };

// 1. before the first run the station still reads Squarespace
let g=await get([TRK]); ok(g[TRK] && g[TRK].qty===37, "before the library starts, stock comes from Squarespace");
// 2. first cron run copies Squarespace in and mirrors back
await cron();
ok(JSON.parse(kv.get("lib:state")||"{}").importAt===T0, "library started (lib:state)");
ok(sqs[TRK].u && sqs[STD].u && sqs[FX].u, "Trickler, Standard Kit and FX-123 now show Unlimited on the site");
ok(!sqs[BER].u && sqs[BER].q===10, "Berger keeps its count on the site (10)");
ok(sqs[BOT].u, "backorder item at 0 shows Unlimited on the site");
g=await get([TRK,STD,UFX,FX,BER,BOT]);
ok(g[TRK].qty===37 && !g[TRK].unlimited, "library: 37 Tricklers (copied once)");
ok(g[STD].qty===37 && g[UFX].qty===5, "combos come from parts: Standard Kit 37, Ultimate+FX-123 5 (limited by FX-123)");
ok(g[BER].qty===10 && g[BOT].qty===0, "other items copied as they were");
// 3. a new web order takes the parts out once
now=T0+5*60e3;
orders=[{id:"o1",orderNumber:"4250",createdOn:new Date(T0+60e3).toISOString(),fulfillmentStatus:"PENDING",lineItems:[{variantId:UFX,sku:"MS-TRK-ULT-FX123",quantity:2,productName:"Trickler"},{variantId:BER,sku:"26714",quantity:1,productName:"Berger"}]},
        {id:"o0",orderNumber:"4249",createdOn:new Date(T0-60e3).toISOString(),fulfillmentStatus:"PENDING",lineItems:[{variantId:TRK,sku:"MS-TRK",quantity:1}]}];
await cron(); g=await get([TRK,FX,BER,UFX]);
ok(g[TRK].qty===35 && g[FX].qty===3 && g[BER].qty===9, "web order #4250: 2 Tricklers, 2 FX-123, 1 Berger out (TRK "+g[TRK].qty+", FX "+g[FX].qty+", BER "+g[BER].qty+")");
ok(sqs[BER].q===9 && sqs[TRK].u, "site copy updated: Berger 9, Trickler still Unlimited");
const lg=JSON.parse(kv.get("invlog")||"[]"); ok(lg.filter(e=>e.src==="web" && e.note==="#4250").length===2, "history shows the web order lines");
ok(!lg.some(e=>e.note==="#4249"), "an order from before the library started is left alone");
now+=4*60e3; await cron(); g=await get([TRK]); ok(g[TRK].qty===35, "next run doesn't take it out again");
// 4. canceled goes back
orders[0].fulfillmentStatus="CANCELED"; now+=4*60e3; await cron(); g=await get([TRK,FX,BER]);
ok(g[TRK].qty===37 && g[FX].qty===5 && g[BER].qty===10, "canceled web order puts it back");
// 5. a combo can't be set directly; parts can
let [st,r]=await W("/api/stock/adjust",{key:"setcombo-1",set:[{variantId:STD,quantity:3}]});
ok(st===502 && r.error==="conflict" && /combo/i.test(r.message||""), "setting a combo is refused with a clear message ("+st+")");
[st,r]=await W("/api/stock/adjust",{key:"settrk-001",set:[{variantId:TRK,quantity:20}]});
g=await get([TRK,STD]); ok(st===200 && g[TRK].qty===20 && g[STD].qty===20, "count of 20 Tricklers: every combo follows");
// 6. a Sell decrement past zero goes negative (owed)
[st,r]=await W("/api/stock/adjust",{key:"sale-negative",dec:[{variantId:UFX,quantity:7}]});
g=await get([TRK,FX]); ok(st===200 && g[TRK].qty===13 && g[FX].qty===-2, "selling 7 Ultimate+FX-123: Trickler 13, FX-123 -2 (owed)");
[st,r]=await W("/api/stock/adjust",{key:"sale-negative",dec:[{variantId:UFX,quantity:7}]});
g=await get([TRK]); ok(g[TRK].qty===13, "same push sent twice changes nothing");
// 7. shipping a web order the library hasn't seen takes it out, and the intake skips it later
now+=10*60e3; ships["se-7"]={shipment_id:"se-7",shipment_number:"4260",store_id:"se-3992297",created_at:new Date(now-60e3).toISOString(),ship_to:{name:"Fast"},items:[{sku:"MS-TRK",name:"Trickler",quantity:1}]};
kv.delete("shipinv:map");
const lab=[{label_id:"se-L7",shipment_id:"se-7",created_at:new Date(now).toISOString(),status:"completed"}];
const of=globalThis.fetch; globalThis.fetch=async(u,i)=>String(u).includes("/labels?")?new Response(JSON.stringify({labels:lab,pages:1})):of(u,i);
const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now));
[st,r]=await W("/api/x/inv/shipfix?day="+day);
const row=(r.rows||[]).find(x=>x.number==="4260"); ok(row && row.lines[0].take===1, "web order not seen by the library yet: shipping owes 1 ("+(row&&row.lines[0].why)+")");
[st,r]=await W("/api/x/inv/shipfix",{day});
g=await get([TRK]); ok(g[TRK].qty===12 && kv.has("libordn:4260"), "shipping took it out (13 -> "+g[TRK].qty+")");
orders=[{id:"o7",orderNumber:"4260",createdOn:new Date(now-60e3).toISOString(),fulfillmentStatus:"PENDING",lineItems:[{variantId:TRK,sku:"MS-TRK",quantity:1}]}];
now+=3*60e3; await cron(); g=await get([TRK]); ok(g[TRK].qty===12, "intake skips the order shipping already took out");
globalThis.fetch=of;
const pp=JSON.parse(kv.get("prepack")||"{}"); ok(pp.counts && pp.counts["MS-PK-STD"]===22 && pp.counts["MS-PK-ULT"]===1 && kv.has("lib:kitfix1"), "kit boxes put back as pre-packed kits once (22 / 8, then 7 Ultimate+FX-123 sold = 1)");
await cron(); ok(JSON.parse(kv.get("prepack")).counts["MS-PK-STD"]===22, "kit boxes not added twice");
// 7b. kits are pre-made: a kit combo sold takes one pre-packed kit (with the Trickler and FX-123); the batch's label-time "use" doesn't take it again
orders=[{id:"o8",orderNumber:"4270",createdOn:new Date(now).toISOString(),fulfillmentStatus:"PENDING",lineItems:[{variantId:STD,sku:"MS-TRK-STD",quantity:2}]}];
now+=3*60e3; await cron();
let ppc=JSON.parse(kv.get("prepack")).counts; g=await get([TRK]);
ok(ppc["MS-PK-STD"]===20 && g[TRK].qty===10, "web order for 2 Standard Kits: 2 pre-packed kits and 2 Tricklers out (kits "+ppc["MS-PK-STD"]+", TRK "+g[TRK].qty+")");
[st,r]=await W("/api/prepack",{action:"use",order:"4270",uses:{"MS-PK-STD":2}});
ok(r.already && JSON.parse(kv.get("prepack")).counts["MS-PK-STD"]===20, "label-time kit use for that order changes nothing");
[st,r]=await W("/api/stock/adjust",{key:"sale-kit-0001",dec:[{variantId:STD,quantity:1}]});
ok(JSON.parse(kv.get("prepack")).counts["MS-PK-STD"]===19, "a Sell of a Standard Kit combo takes a pre-packed kit too");
[st,r]=await W("/api/stock/adjust",{key:"sale-kit-0001",dec:[{variantId:STD,quantity:1}]});
ok(JSON.parse(kv.get("prepack")).counts["MS-PK-STD"]===19, "same Sell sent twice: kit not taken twice");
orders[0].fulfillmentStatus="CANCELED"; now+=3*60e3; await cron();
ok(JSON.parse(kv.get("prepack")).counts["MS-PK-STD"]===21, "canceled kit order puts its 2 kits back");
[st,r]=await W("/api/prepack",{action:"use",order:"4100",uses:{"MS-PK-STD":1}});
ok(!r.already && JSON.parse(kv.get("prepack")).counts["MS-PK-STD"]===20, "an order from before the library still uses its kit at the label");
// 7c. pick and pack listings: Henderson tray with bracket and bridge 2-packs come from their parts and show the real count
g=await get([HK,HT,BR,BR2]);
ok(g[HK].qty===25 && !g[HK].unlimited && sqs[HK].q===25 && !sqs[HK].u, "Henderson with bracket = the 25 trays on hand (own 50 dropped); site shows 25");
ok(g[BR2].qty===2 && !sqs[BR2].u && sqs[BR2].q===2, "bridge 2-pack = 5 singles / 2 = 2, and the site shows 2 (was Unlimited)");
orders=[{id:"o9",orderNumber:"4280",createdOn:new Date(now).toISOString(),fulfillmentStatus:"PENDING",lineItems:[{variantId:HK,sku:"MS-CATCH-HEND-KIT",quantity:1},{variantId:BR2,sku:"MS-BRIDGE-ACCE-BRASS-RAW-2PK",quantity:1}]}];
now+=3*60e3; await cron(); g=await get([HK,HT,BR,BR2]);
ok(g[HT].qty===24 && g[HK].qty===24 && g[BR].qty===3 && g[BR2].qty===1, "order: 1 tray (bracket not counted) and 2 single bridges out; listings follow (tray "+g[HT].qty+", bridges "+g[BR].qty+")");
ok(sqs[HT].q===24 && sqs[HK].q===24 && sqs[BR2].q===1 && sqs[HB].u, "site: tray 24, tray+bracket 24, 2-pack 1, bracket still Unlimited (not counted)");
[st,r]=await W("/api/stock/adjust",{key:"set-hk-0001",set:[{variantId:HK,quantity:9}]});
ok(st===502 && /pick and pack/.test(r.message||"") && /MS-CATCH-HEND/.test(r.message||""), "setting the tray+bracket listing is refused and names its parts");
// 7d. no Trickler + cover bundle: the pre-packed kit goes away and counted bundles go back as Tricklers (covers if counted)
g=await get([TRK]); const trk0=g[TRK].qty; kv.delete("lib:bundlefix1");
const pp0=JSON.parse(kv.get("prepack")); pp0.counts["MS-PK-TRK-CVR"]=2; pp0.defs=[{sku:"MS-PK-STD",name:"Std",parts:[]},{sku:"MS-PK-TRK-CVR",name:"Trickler + dust cover bundle",parts:[]}]; delete pp0.bundlefix1; tset("prepack",JSON.stringify(pp0));
now+=3*60e3; await cron(); g=await get([TRK]); let pp1=JSON.parse(kv.get("prepack"));
ok(g[TRK].qty===trk0+2 && !("MS-PK-TRK-CVR" in pp1.counts) && pp1.defs.length===1 && pp1.defs[0].sku==="MS-PK-STD", "bundle removed: 2 bundles back as Tricklers ("+trk0+" -> "+g[TRK].qty+"), kit list keeps Standard only");
kv.delete("lib:bundlefix1"); now+=3*60e3; await cron(); g=await get([TRK]); ok(g[TRK].qty===trk0+2, "bundle put-back never runs twice");
// 7e. Trickler parts are always counted: a cover left "not counted" (pre-order at import) gets counted from history
{ lib.m.items[CVR].t=false; lib.m.items[CVR].q=0; kv.delete("lib:trackfix1");
  const lg=JSON.parse(kv.get("invlog")); const tt=now;
  lg.push({t:tt,key:"recv-cvr-1",kind:"store",vid:CVR,sku:"MS-TRK-COVER-BLK",op:"inc",qty:10,reason:"received"});
  lg.push({t:tt,key:"web-cvr-1",kind:"store",vid:CVR,sku:"MS-TRK-COVER-BLK",op:"dec",qty:1,reason:"web"});
  lg.push({t:tt,key:"web-cvr-2",kind:"store",vid:"e9b8fc74-2fa1-4f10-80e8-6d532448a82f",sku:"MS-TRK-CVR",op:"dec",qty:2,reason:"web"});
  tset("invlog",JSON.stringify(lg)); }
g=await get([CVR]); ok(g[CVR].unlimited, "before the fix the cover shows not counted (what #4260 showed)");
now+=3*60e3; await cron(); g=await get([CVR]);
ok(!g[CVR].unlimited && g[CVR].qty===10-1-2+2, "cover now counted: 10 received - 1 sold alone - 2 in Trickler+cover listings + 2 from the bundles = "+g[CVR].qty);
ok(JSON.parse(kv.get("invlog")).some(e=>e.key==="trackfix1" && /always counted/.test(e.note)), "history explains the cover's starting count");
[st,r]=await W("/api/x/inv/adjust",{reason:"count",lines:[{kind:"store",vid:CVR,op:"unlimited"}]}); ok(st===502 && /always stays counted/.test(r.message||""), "a Trickler part can't be made Unlimited ("+st+" "+(r&&r.message)+")");
now+=3*60e3; await cron(); g=await get([CVR]); ok(g[CVR].qty===9, "fix runs once");
// 8. kill switch: Admin only; off puts reads back on Squarespace
[st,r]=await W("/api/x/lib"); ok(st===200 && r.on===true, "status shows the library on");
kv.set("lib:off", JSON.stringify({t:1})); await new Promise(r=>setTimeout(r,10)); now+=60e3;
g=await get([TRK]); ok(g[TRK] && g[TRK].unlimited, "library off: reads come from Squarespace again (Unlimited there)");
console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);