// Phase 27: backorders count against stock (server). node tests/t48.mjs [worker path]
const mod=await import(process.argv[2]||new URL("../dist/_worker.js", import.meta.url).href); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const store=new Map(); const lib=new mod.StockLib({storage:{ async get(k){ return store.has(k)?structuredClone(store.get(k)):undefined; }, async put(k,v){ store.set(k,structuredClone(v)); } }});
const STOCKLIB={ idFromName(){ return "main"; }, get(){ return { fetch:(u,init)=>lib.fetch(new Request(u,init)) }; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV,STOCKLIB};
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const TRK="fcf42a62-c896-4e03-a0d3-6cccc95c9756", FX="c4198c10-1162-48af-a9d7-4a47ca1651a1", CVR="71c40c99-6788-44b2-9fe0-86a0aaa456dc", BER="d14cbd73-e249-497f-933c-6bdd5c5eee99";
const HK="76751a7b-83e3-4f2e-9f22-38c2e9bfb4f2", HT="da005a51-e896-47b3-affa-9f0ba1ad59f6", HB="3a1b9cf5-3d50-40ad-83e0-c032948c05e0";
const sqs={[TRK]:{sku:"MS-TRK",q:37,u:false},[FX]:{sku:"AND-FX123",q:5,u:false},[CVR]:{sku:"MS-TRK-COVER-BLK",q:0,u:true},[BER]:{sku:"26714",q:10,u:false},
  [HK]:{sku:"MS-CATCH-HEND-KIT",q:50,u:false},[HT]:{sku:"MS-CATCH-HEND",q:25,u:false},[HB]:{sku:"MS-BRKT-HEND-BIN",q:0,u:true}};
const WEB="se-3992297", MAN="se-3992296";
const T0=Date.parse("2026-12-19T21:00:00Z"); let now=T0; Date.now=()=>now;
const iso=s=>new Date(Date.parse(s)).toISOString();
const it=(sku,q,extra)=>Object.assign({sku,name:sku,quantity:q,unit_price:10},extra||{});
// waiting to ship: 3 covers (one alone, one inside a Trickler listing, one as a split part of its listing) and a Berger
const pending=[
  {shipment_id:"se-101",shipment_number:"5001",store_id:WEB,shipment_status:"pending",created_at:iso("2026-12-10T18:00:00Z"),items:[it("MS-TRK-COVER-BLK",1)]},
  {shipment_id:"se-102",shipment_number:"5002",store_id:WEB,shipment_status:"pending",created_at:iso("2026-12-12T18:00:00Z"),items:[it("MS-TRK-ULT-FX123-CVR",1)]},
  {shipment_id:"se-103",shipment_number:"5003",store_id:WEB,shipment_status:"pending",created_at:iso("2026-12-13T18:00:00Z"),items:[it("MS-TRK-STD-CVR",1),it("MS-TRK-COVER-BLK",1,{bundle_sku:"MS-TRK-STD-CVR",unit_price:0})]},
  {shipment_id:"se-104",shipment_number:"5004",store_id:WEB,shipment_status:"pending",created_at:iso("2026-12-14T18:00:00Z"),items:[it("26714",1)]}];
// shipped since Dec 18
const ships={
  "se-1":{shipment_id:"se-1",shipment_number:"4250",store_id:WEB,shipment_status:"label_purchased",created_at:iso("2026-12-18T20:00:00Z"),ship_to:{name:"Pre Lib"},items:[it("MS-TRK-STD-FX123",1)]},
  "se-2":{shipment_id:"se-2",shipment_number:"4270",store_id:WEB,shipment_status:"label_purchased",created_at:iso("2026-12-19T21:30:00Z"),ship_to:{name:"After Lib"},items:[it("MS-TRK-STD-FX123",1)]},
  "se-3":{shipment_id:"se-3",shipment_number:"M1218100000",store_id:MAN,shipment_status:"label_purchased",created_at:iso("2026-12-18T20:00:00Z"),ship_to:{name:"Manual"},items:[it("MS-TRK",1)]},
  "se-4":{shipment_id:"se-4",shipment_number:"4251",store_id:WEB,shipment_status:"label_purchased",created_at:iso("2026-12-18T21:00:00Z"),ship_to:{name:"Henderson"},items:[it("MS-CATCH-HEND-KIT",2)]},
  "se-5":{shipment_id:"se-5",shipment_number:"4252",store_id:WEB,shipment_status:"label_purchased",created_at:iso("2026-12-18T22:00:00Z"),ship_to:{name:"Berger"},items:[it("26714",1)]},
  "se-6":{shipment_id:"se-6",shipment_number:"4253",store_id:WEB,shipment_status:"label_purchased",created_at:iso("2026-12-17T22:00:00Z"),ship_to:{name:"Cover"},items:[it("MS-TRK-COVER-BLK",1)]},
  "se-7":{shipment_id:"se-7",shipment_number:"4254",store_id:WEB,shipment_status:"pending",created_at:iso("2026-12-18T23:00:00Z"),ship_to:{name:"Buy Now",country_code:"US",postal_code:"97124"},items:[it("MS-TRK-FX123",1)],packages:[{weight:{value:3,unit:"pound"}}]}};
const labels=[["se-1","2026-12-19T18:00:00Z"],["se-2","2026-12-19T22:00:00Z"],["se-3","2026-12-19T18:30:00Z"],["se-4","2026-12-18T23:30:00Z"],["se-5","2026-12-19T01:00:00Z"],["se-6","2026-12-19T19:00:00Z"]]
  .map(([sid,t],i)=>({label_id:"se-L"+i, shipment_id:sid, created_at:iso(t), status:"completed"}));
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s});
  const INV="https://api.squarespace.com/1.0/commerce/inventory";
  if(u.startsWith(INV)){ const p=u.slice(INV.length);
    if(p==="/adjustments"){ const b=JSON.parse(init.body);
      for(const o of b.setFiniteOperations||[]){ sqs[o.variantId].u=false; sqs[o.variantId].q=o.quantity; }
      for(const v of b.setUnlimitedOperations||[]) sqs[v].u=true;
      for(const o of b.decrementOperations||[]) sqs[o.variantId].q-=o.quantity;
      for(const o of b.incrementOperations||[]) sqs[o.variantId].q+=o.quantity;
      return new Response(null,{status:204}); }
    const rows=Object.entries(sqs).map(([variantId,s])=>({variantId, sku:s.sku, descriptor:s.sku, isUnlimited:s.u, quantity:s.u?null:s.q}));
    if(p===""||p.startsWith("?")) return J({inventory:rows, pagination:{hasNextPage:false}});
    const ids=p.slice(1).split(","); return J({inventory:rows.filter(r=>ids.includes(r.variantId))}); }
  if(u.startsWith("https://api.squarespace.com/1.0/commerce/orders")) return J({result:[], pagination:{hasNextPage:false}});
  if(u.startsWith("https://api.shipstation.com/v2")){ const p=u.slice("https://api.shipstation.com/v2".length); let m;
    if((m=p.match(/^\/shipments\/(se-\d+)$/))) return J(ships[m[1]]||pending.find(x=>x.shipment_id===m[1]));
    if(p.startsWith("/shipments?shipment_status=pending")) return J({shipments:pending, pages:1});
    if(p.startsWith("/labels?")) return J({labels, pages:1});
    if(p.startsWith("/rates/")) return J({rate_id:"se-9",shipment_id:"se-7",shipping_amount:{amount:5},service_code:"usps_ground_advantage"});
    if(p.startsWith("/labels/rates/")){ ships["se-7"].shipment_status="label_purchased"; return J({label_id:"se-L7",shipment_cost:{amount:5},tracking_number:"9400",service_code:"usps_ground_advantage",carrier_code:"usps",ship_date:"2026-12-19"}); }
    if(p.startsWith("/shipments?")) return J({shipments:[], pages:1});
    return J({}); }
  return new Response("{}",{status:404}); };
async function W(path, body){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; }
const cron=async()=>{ const ps=[]; await worker.scheduled({}, env, {waitUntil(p){ ps.push(p); }}); await Promise.allSettled(ps); await new Promise(r=>setTimeout(r,50)); };
const q=v=>{ const it=(store.get("m")||{items:{}}).items[v]; return it ? (it.t ? it.q : "unl") : null; };
const log=()=>JSON.parse(kv.get("invlog")||"[]");

// the cover was not counted when the library started (trackfix1 counted it later)
kv.set("lib:trackfix1", JSON.stringify({t:T0}));
kv.set("invlog", JSON.stringify([{t:T0-3600e3, key:"trackfix1", who:"Station", kind:"store", vid:CVR, sku:"MS-TRK-COVER-BLK", op:"set", qty:0, src:"lib"}]));
// 1. first run: library starts, the cover fix runs once: shelf 0 minus 3 covers waiting
await cron();
ok(JSON.parse(kv.get("lib:state")||"{}").importAt===T0, "library started");
ok(q(CVR)===-3, "cover = 0 on the shelf minus 3 waiting (alone, in a Trickler listing, split part counted once): "+q(CVR));
const cf=log().find(e=>e.key==="coverfix27"); ok(cf && cf.qty===-3 && /minus 3 waiting/.test(cf.note) && /#5001/.test(cf.note), "history explains the cover count: "+(cf&&cf.note));
const mark=JSON.parse(kv.get("lib:coverfix27")||"null"); ok(mark && mark.waiting===3, "cover fix marked done");
// 2. the go-back over labels since Dec 18 (two cron runs: 6 shipments per run)
now+=25*60e3; await cron(); now+=25*60e3; await cron();
ok(q(TRK)===35 && q(FX)===4, "pre-library Trickler + FX-123 order takes 1 Trickler and 1 FX-123, the manual order 1 Trickler at its label (TRK "+q(TRK)+", FX "+q(FX)+")");
ok(q(HT)===23, "pre-library Henderson tray with bracket x2 takes 2 trays: "+q(HT));
ok(q(BER)===10, "a pre-library Berger order is left alone (Squarespace took it at checkout): "+q(BER));
ok(q(CVR)===-3, "the cover shipped before the cover fix is not taken twice: "+q(CVR));
const d1=JSON.parse(kv.get("shipdec27:se-1")||"null"), d2=JSON.parse(kv.get("shipdec27:se-2")||"null"), d3=JSON.parse(kv.get("shipdec27:se-3")||"null"), d6=JSON.parse(kv.get("shipdec27:se-6")||"null");
ok(d1 && d1.applied, "order 4250 recorded as fixed");
ok(d2 && /came in/.test(d2.skip), "order after the library started: skipped ("+(d2&&d2.skip)+")");
ok(d3 && /not a website/.test(d3.skip), "manual order: left to the shipping step");
ok(d6 && d6.lines[0] && d6.lines[0].take===0 && /Counted/.test(d6.lines[0].why), "cover order: covered by the cover count ("+(d6&&d6.lines[0]&&d6.lines[0].why)+")");
const sh=log().filter(e=>/^ship27-/.test(e.key)); ok(sh.length===3 && sh.every(e=>e.reason==="shipped" && /before the stock library started/.test(e.note)), "history: 3 Shipped lines (the bracket is not counted) with the reason ("+sh.map(e=>e.sku+" -"+e.qty).join(", ")+")");
ok(!kv.get("prepack") || !JSON.parse(kv.get("prepack")).counts || !Object.keys(JSON.parse(kv.get("prepack")).counts).some(k=>/MS-PK/.test(k) && JSON.parse(kv.get("prepack")).counts[k]<0), "pre-built kits untouched");
now+=25*60e3; await cron();
ok(q(TRK)===35 && q(HT)===23, "running again changes nothing");
// 3. buying a label in the station for a pre-library order takes its parts right away
let [st,r]=await W("/api/ship/buy",{shipment_id:"se-7",rate_id:"se-9",guard_ok:true});
ok(st===200 && r.ok, "label bought ("+st+" "+JSON.stringify(r).slice(0,140)+")");
ok(q(TRK)===34 && q(FX)===3, "Trickler + FX-123 came off at the label (TRK "+q(TRK)+", FX "+q(FX)+")");
ok(r.stock && r.stock.some(x=>x.sku==="MS-TRK") && r.stock.some(x=>x.sku==="AND-FX123"), "the label answer lists what came off");
// 4. counts may go below 0 while the library keeps stock
[st,r]=await W("/api/x/inv/adjust",{reason:"count", lines:[{kind:"store", vid:BER, op:"set", qty:-2, sku:"26714", name:"Berger"}]});
ok(st===200 && q(BER)===-2, "Inventory: shelf count minus waiting can set -2 ("+st+" "+q(BER)+")");
[st,r]=await W("/api/x/inv/adjust",{reason:"count", lines:[{kind:"pp", id:"MS-PK-STD", op:"set", qty:-1}]});
ok(st===400, "pre-built kit counts still can't be set below 0");
[st,r]=await W("/api/stock/adjust",{key:"recv-count-test-1", set:[{variantId:BER, quantity:-1}]});
ok(st===200 && q(BER)===-1, "Receive count can set -1 ("+st+" "+q(BER)+")");
[st,r]=await W("/api/ping"); ok(r && r.lib===true, "ping tells the pages the library is on");
[st,r]=await W("/api/x/inv/all?pending=0"); ok(r && r.lib===true, "inventory list tells the page the library is on");
// 5. the cover fix steps aside when covers were received or counted after Patrick's message
kv.delete("lib:coverfix27"); const lg=log(); lg.push({t:Date.parse("2026-12-19T20:30:00Z"), key:"recv-x", kind:"store", vid:CVR, op:"inc", qty:5, src:"recv"}); kv.set("invlog", JSON.stringify(lg));
const before=q(CVR); now+=25*60e3; await cron();
const m2=JSON.parse(kv.get("lib:coverfix27")||"null"); ok(m2 && /received or counted/.test(m2.skip) && q(CVR)===before, "cover fix skipped after a receive ("+(m2&&m2.skip)+")");
console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
