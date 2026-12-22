// Phase 27: on-hand stock (server). node tests/t48.mjs [absolute worker path]
// The count is the shelf; labels take stock out for every order; the one-time switch carries the old counts over.
const mod=await import(process.argv[2]||new URL("../dist/_worker.js", import.meta.url).href); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const store=new Map(); const lib=new mod.StockLib({storage:{ async get(k){ return store.has(k)?structuredClone(store.get(k)):undefined; }, async put(k,v){ store.set(k,structuredClone(v)); } }});
// test seeds of shared docs replace the stock library copy too (phase 29 keeps them there)
const tset=(k,v)=>{ store.delete("doc:"+k); kv.set(k,v); };
const STOCKLIB={ idFromName(){ return "main"; }, get(){ return { fetch:(u,init)=>lib.fetch(new Request(u,init)) }; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV,STOCKLIB};
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const TRK="fcf42a62-c896-4e03-a0d3-6cccc95c9756", FX="c4198c10-1162-48af-a9d7-4a47ca1651a1", CVR="71c40c99-6788-44b2-9fe0-86a0aaa456dc", BER="d14cbd73-e249-497f-933c-6bdd5c5eee99";
const BOT="7d3f2e33-9c50-4e77-8f20-3b2f4e5d6c7d", HK="76751a7b-83e3-4f2e-9f22-38c2e9bfb4f2", HT="da005a51-e896-47b3-affa-9f0ba1ad59f6", HB="3a1b9cf5-3d50-40ad-83e0-c032948c05e0", KSTD="5b1d0c11-7a3e-4c55-9d0e-1f0e2d3c4b5a", TSF="6c2e1d22-8b4f-4d66-8e1f-2a1f3e4d5c6b";
const sqs={[TRK]:{sku:"MS-TRK",q:30,u:false},[FX]:{sku:"AND-FX123",q:4,u:false},[CVR]:{sku:"MS-TRK-COVER-BLK",q:0,u:false},[BER]:{sku:"26714",q:9,u:false},
  [HK]:{sku:"MS-CATCH-HEND-KIT",q:20,u:false},[HT]:{sku:"MS-CATCH-HEND",q:20,u:false},[HB]:{sku:"MS-BRKT-HEND-BIN",q:0,u:true},[KSTD]:{sku:"MS-KIT-STD",q:0,u:true},[TSF]:{sku:"MS-TRK-STD-FX123",q:0,u:true},[BOT]:{sku:"BOT-TI-01",q:2,u:false}};
const sqs0=JSON.stringify(sqs);
const WEB="se-3992297", MAN="se-3992296";
const T0=Date.parse("2026-12-19T16:00:00Z"), T1=Date.parse("2026-12-19T23:00:00Z"); let now=T1; Date.now=()=>now;
const iso=t=>new Date(typeof t==="number"?t:Date.parse(t)).toISOString();
const it=(sku,q,extra)=>Object.assign({sku,name:sku,quantity:q,unit_price:10},extra||{});
const S=(sid,num,store,status,created,items,extra)=>Object.assign({shipment_id:sid,shipment_number:num,store_id:store,shipment_status:status,created_at:iso(created),ship_to:{name:"N "+num,country_code:"US",postal_code:"97124"},items,packages:[{weight:{value:3,unit:"pound"}}]},extra||{});
// waiting to ship when the switch runs
const pending=[
  S("se-101","5001",WEB,"pending","2026-12-10T18:00:00Z",[it("MS-TRK-COVER-BLK",1)]),           // cover alone, before the library: never taken out
  S("se-102","5002",WEB,"pending","2026-12-12T18:00:00Z",[it("MS-TRK-ULT-FX123-CVR",1)]),       // Trickler listing, before the library: parts never taken out
  S("se-104","5004",WEB,"pending","2026-12-14T18:00:00Z",[it("26714",1)]),                      // Berger, before the library: Squarespace took it at checkout
  S("se-7","4254",WEB,"pending","2026-12-18T23:00:00Z",[it("MS-TRK-FX123",1)]),                 // Trickler + FX-123, before the library
  S("se-10","5010",WEB,"pending",T0+3600e3,[it("MS-TRK-STD-FX123",1)]),                         // after the library: taken out (and a kit) when it came in
  S("se-12","5012",WEB,"pending",T0+2*3600e3,[it("MS-CATCH-HEND-KIT",2)]),                       // after the library: Henderson tray + bracket x2
  S("se-20","M1219083000",MAN,"pending",T0+1800e3,[it("MS-TRK",1)])];                           // manual order: the Sell screen took 1 Trickler
// shipped since Dec 18 (labels already checked by the shipping step)
const ships={
  "se-1":S("se-1","4250",WEB,"label_purchased","2026-12-18T20:00:00Z",[it("MS-TRK-STD-FX123",1)]),
  "se-3":S("se-3","M1218100000",MAN,"label_purchased","2026-12-18T20:00:00Z",[it("MS-TRK",1)]),
  "se-4":S("se-4","4251",WEB,"label_purchased","2026-12-18T21:00:00Z",[it("MS-CATCH-HEND-KIT",2)]),
  "se-5":S("se-5","4252",WEB,"label_purchased","2026-12-18T22:00:00Z",[it("26714",1)]),
  "se-6":S("se-6","4253",WEB,"label_purchased","2026-12-17T22:00:00Z",[it("MS-TRK-COVER-BLK",1)]),
  "se-8":S("se-8","4255",WEB,"label_purchased","2026-12-17T20:00:00Z",[it("MS-TRK-CVR",2)]),
  "se-9":S("se-9","4240",WEB,"label_purchased","2026-12-16T20:00:00Z",[it("MS-TRK-CVR",1)]),
  "se-14":S("se-14","5011",WEB,"label_purchased",T0+5400e3,[it("MS-TRK",1)])};
for(const s of pending) ships[s.shipment_id]=s;
const L=(sid,t)=>({label_id:"se-L"+sid, shipment_id:sid, created_at:iso(t), status:"completed"});
const labels=[L("se-1","2026-12-19T18:00:00Z"),L("se-3","2026-12-19T18:30:00Z"),L("se-4","2026-12-18T23:30:00Z"),L("se-5","2026-12-19T01:00:00Z"),L("se-6","2026-12-19T19:00:00Z"),
  L("se-8","2026-12-18T19:00:00Z"),L("se-9","2026-12-17T20:00:00Z"),L("se-14",T0+3*3600e3)];
const sqOrders=[
  {id:"sq-5010",orderNumber:"5010",createdOn:iso(T0+3600e3),fulfillmentStatus:"PENDING",lineItems:[{variantId:TSF,sku:"MS-TRK-STD-FX123",quantity:1}]},
  {id:"sq-5011",orderNumber:"5011",createdOn:iso(T0+5400e3),fulfillmentStatus:"FULFILLED",lineItems:[{variantId:TRK,sku:"MS-TRK",quantity:1}]},
  {id:"sq-5012",orderNumber:"5012",createdOn:iso(T0+2*3600e3),fulfillmentStatus:"PENDING",lineItems:[{variantId:HK,sku:"MS-CATCH-HEND-KIT",quantity:2}]}];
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
  if(u.startsWith("https://api.squarespace.com/1.0/commerce/orders")) return J({result:sqOrders, pagination:{hasNextPage:false}});
  if(u.startsWith("https://api.shipstation.com/v2")){ const p=u.slice("https://api.shipstation.com/v2".length); let m;
    if((m=p.match(/^\/shipments\/(se-\d+)$/))) return J(ships[m[1]]);
    if(p.startsWith("/shipments?shipment_status=pending")) return J({shipments:pending, pages:1});
    if(p.startsWith("/shipments?shipment_status=label_purchased")) return J({shipments:Object.values(ships).filter(s=>s.shipment_status==="label_purchased"), pages:1});
    if(p.startsWith("/labels?")) return J({labels, pages:1});
    if(p.startsWith("/rates/")) return J({rate_id:"se-9",shipment_id:"se-7",shipping_amount:{amount:5},service_code:"usps_ground_advantage"});
    if(p.startsWith("/labels/rates/")){ ships["se-7"].shipment_status="label_purchased"; pending.splice(pending.findIndex(x=>x.shipment_id==="se-7"),1); labels.push(L("se-7",now)); return J({label_id:"se-L7",shipment_cost:{amount:5},tracking_number:"9400",service_code:"usps_ground_advantage",carrier_code:"usps",ship_date:"2026-12-19"}); }
    if(p.startsWith("/shipments?")) return J({shipments:[], pages:1});
    return J({}); }
  return new Response("{}",{status:404}); };
async function W(path, body){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; }
const cron=async()=>{ const ps=[]; await worker.scheduled({}, env, {waitUntil(p){ ps.push(p); }}); await Promise.allSettled(ps); await new Promise(r=>setTimeout(r,50)); };
const q=v=>{ const x=(lib.m||store.get("m")||{items:{}}).items[v]; return x ? (x.t ? x.q : "unl") : null; };
const log=()=>JSON.parse(kv.get("invlog")||"[]");
const pk=k=>(JSON.parse(kv.get("prepack")||"{}").counts||{})[k];
const J=(k,v)=>tset(k,JSON.stringify(v));

// ----- the old way, as it stood on Dec 19 (library started 8 AM PT) -----
store.set("m",{importAt:T0, items:{[TRK]:{s:"MS-TRK",d:"Trickler",t:true,q:37},[FX]:{s:"AND-FX123",d:"FX-123",t:true,q:5},[CVR]:{s:"MS-TRK-COVER-BLK",d:"Cover",t:true,q:-1},[BER]:{s:"26714",d:"Berger",t:true,q:10},
  [HK]:{s:"MS-CATCH-HEND-KIT",d:"Tray + bracket",t:false,q:0},[HT]:{s:"MS-CATCH-HEND",d:"Tray",t:true,q:25},[HB]:{s:"MS-BRKT-HEND-BIN",d:"Bracket",t:false,q:0},[KSTD]:{s:"MS-KIT-STD",d:"Std kit",t:false,q:0},[TSF]:{s:"MS-TRK-STD-FX123",d:"Trickler std fx",t:false,q:0},[BOT]:{s:"BOT-TI-01",d:"Botnia",t:true,q:2}}});
J("lib:state",{importAt:T0}); for(const k of ["lib:kitfix1","lib:bundlefix1","lib:trackfix1"]) J(k,{t:T0});
J("prepack",{defs:null,counts:{"MS-PK-STD":10,"MS-PK-ULT":3},log:[],used:{}});
J("invlog",[
  {t:T0+600e3, key:"trackfix1", who:"Station", kind:"store", vid:CVR, sku:"MS-TRK-COVER-BLK", op:"set", qty:0, src:"lib"},
  {t:T0+5400e3, key:"recv-1734", who:"Aaron", kind:"store", vid:FX, sku:"AND-FX123", op:"set", qty:5, src:"station"},       // gross Start tracking count (whole shelf)
  {t:Date.parse("2026-12-19T19:30:00Z"), key:"inv-abc", who:"Patrick", kind:"store", vid:HT, sku:"MS-CATCH-HEND", op:"set", qty:25, src:"inventory"}]); // Inventory count (left waiting orders out)
J("libord:sq-5010",{t:T0,n:"5010",took:true}); J("libordn:5010",{id:"sq-5010",t:T0}); J("pkord:5010",{t:T0,kits:{"MS-PK-STD":1}});
J("libord:sq-5011",{t:T0,n:"5011",took:true}); J("libordn:5011",{id:"sq-5011",t:T0});
J("libord:sq-5012",{t:T0,n:"5012",took:true}); J("libordn:5012",{id:"sq-5012",t:T0});
J("sales:2026-12-19",[{id:"S1",t:T0+1800e3,kind:"manual",order:"M1219083000",stockKey:"sale-1",lines:[{sku:"MS-TRK",qty:1,stock:true}]}]);
for(const sid of ["se-1","se-4","se-5","se-6","se-8","se-9","se-14"]) J("shipdec:"+sid,{t:T0,number:ships[sid].shipment_number,lines:[]});
J("shipdec:se-3",{t:T0,number:"M1218100000",lines:[{sku:"MS-TRK",take:1}]});

// ----- 1. the switch -----
await cron();
const mk=JSON.parse(kv.get("lib:onhand1")||"null");
ok(mk && mk.t===T1 && mk.done, "switch ran and is marked done ("+JSON.stringify(mk)+")");
ok(q(TRK)===36, "Trickler 37 +1 (#5010 taken when it came in) +1 (manual order the Sell screen took) -1 (#4250) -2 (#4255 shipped Dec 18, never taken out) = 36: "+q(TRK));
ok(q(FX)===4, "FX-123 5: #5010 already counted by the whole-shelf count, -1 for #4250 that shipped after that count = 4: "+q(FX));
ok(q(BER)===11, "Berger +1 for #5004 (Squarespace took it at checkout, still on the shelf): "+q(BER));
ok(q(HT)===27, "Henderson tray +2 for #5012 (the Inventory count left it out); #4251 shipped before that count, so no change: "+q(HT));
ok(q(CVR)===0, "cover on hand 0 (Patrick shipped the last one): "+q(CVR));
ok(pk("MS-PK-STD")===11, "the kit #5010 took when it came in is back on the shelf: "+pk("MS-PK-STD"));
const tl=log().find(e=>e.key==="onhand1" && e.vid===TRK);
ok(tl && /#5010/.test(tl.note) && /#M1219083000/.test(tl.note) && /#4250/.test(tl.note) && /#4255 x2/.test(tl.note) && !/#4240/.test(tl.note), "history explains the Trickler change ("+(tl&&tl.note)+")");
const cl=log().find(e=>e.key==="onhand1" && e.vid===CVR); ok(cl && cl.op==="set" && cl.qty===0 && /12:06/.test(cl.note), "history explains the cover");
ok(JSON.stringify(sqs)===sqs0, "nothing was sent to Squarespace by the switch or the cron");
// 2. orders coming in change nothing now
sqOrders.push({id:"sq-5020",orderNumber:"5020",createdOn:iso(now+60e3),fulfillmentStatus:"PENDING",lineItems:[{variantId:BER,sku:"26714",quantity:3}]});
const snap=JSON.stringify(store.get("m").items); now+=5*60e3; await cron();
ok(q(BER)===11 && !kv.get("libord:sq-5020"), "a new website order doesn't touch the count: "+q(BER));
ok(JSON.stringify(store.get("m").items)===snap && JSON.stringify(sqs)===sqs0, "running the cron again changes nothing");
// a Botnia listing that sold out on the site goes back to Unlimited (ordered in), as before
sqs[BOT].q=0; now+=60e3; await cron(); ok(sqs[BOT].u===true && q(BOT)===2, "sold-out Botnia listing back to Unlimited on the site; the count is untouched");
// 3. the label takes the stock out: bought in the station
let [st,r]=await W("/api/ship/buy",{shipment_id:"se-7",rate_id:"se-9",guard_ok:true});
ok(st===200 && r.ok, "label bought ("+st+" "+JSON.stringify(r).slice(0,140)+")");
ok(q(TRK)===35 && q(FX)===3, "Trickler + FX-123 came off at the label (TRK "+q(TRK)+", FX "+q(FX)+")");
ok(r.stock && r.stock.some(x=>x.sku==="MS-TRK") && r.stock.some(x=>x.sku==="AND-FX123"), "the label answer lists what came off");
// 4. labels bought in ShipStation: a website order with a Standard kit, a manual order with a kit listing and a Berger
now+=60e3;
ships["se-10"].shipment_status="label_purchased"; pending.splice(pending.findIndex(x=>x.shipment_id==="se-10"),1); labels.push(L("se-10",now));
ships["se-11"]=S("se-11","M1219150000",MAN,"label_purchased",now-600e3,[it("MS-KIT-STD",1),it("26714",2)]); labels.push(L("se-11",now));
ships["se-13"]=S("se-13","M1219151000",MAN,"label_purchased",now-300e3,[it("26714",1)]); labels.push(L("se-13",now));
const sl=JSON.parse(kv.get("sales:2026-12-19")); sl.push({id:"S2",t:now-300e3,kind:"manual",order:"M1219151000",stockKey:"sale-2",lines:[{sku:"26714",qty:1,stock:true}]}); J("sales:2026-12-19",sl);
J("shipdec:cron",{at:0,idle:false}); await cron();
ok(q(TRK)===34 && q(FX)===2 && pk("MS-PK-STD")===9, "#5010 took its Trickler, FX-123 and one pre-built kit; the kit listing took one kit (TRK "+q(TRK)+", FX "+q(FX)+", kits "+pk("MS-PK-STD")+")");
ok(q(BER)===9, "manual order took 2 Bergers; the one a station page took when the order was made isn't taken twice: "+q(BER));
const d13=JSON.parse(kv.get("shipdec:se-13")||"null"); ok(d13 && d13.lines[0] && d13.lines[0].take===0 && /when the order was made/.test(d13.lines[0].why), "the early take is honored ("+(d13&&d13.lines[0]&&d13.lines[0].why)+")");
const sh=log().filter(e=>e.key==="ship-se-10"); ok(sh.length===2 && sh.every(e=>e.reason==="shipped" && /5010/.test(e.note)), "history: Shipped lines per part ("+sh.map(e=>e.sku+" -"+e.qty).join(", ")+")");
ok(log().some(e=>e.key==="shipkit-se-10" && e.kind==="pp" && e.id==="MS-PK-STD"), "history: the kit came off when it shipped");
now+=25*60e3; J("shipdec:cron",{at:0,idle:false}); await cron();
ok(q(TRK)===34 && q(BER)===9 && pk("MS-PK-STD")===9, "checking the same labels again takes nothing more");
// 5. a count is what's on the shelf, and Squarespace gets Available for that item
J("sqtrack1",{v:{[BER]:true,[HT]:true}}); // phase 28: Squarespace only tracks ticked items (default Unlimited)
[st,r]=await W("/api/x/inv/adjust",{reason:"count", lines:[{kind:"store", vid:BER, op:"set", qty:7, sku:"26714", name:"Berger"}]});
ok(st===200 && q(BER)===7, "Inventory count sets on hand to 7, no minus waiting ("+st+" "+q(BER)+")");
ok(sqs[BER].q===6 && !sqs[BER].u, "Squarespace got Available 6 (7 on hand, #5004 waiting): "+sqs[BER].q);
[st,r]=await W("/api/stock/adjust",{key:"recv-test-0001", inc:[{variantId:HT, quantity:5}], src:"recv"});
ok(st===200 && q(HT)===32, "Receive adds 5 trays: "+q(HT));
ok(sqs[HT].q===30 && sqs[HK].q===30, "Squarespace: trays 32 - 2 waiting (#5012) = 30, tray + bracket listing 30 (HT "+sqs[HT].q+", HK "+sqs[HK].q+")");
ok(sqs[TRK].q===30 && !sqs[TRK].u, "items nobody touched stay as they were on Squarespace");
// 6. Update Squarespace (Lead/Admin)
[st,r]=await W("/api/x/inv/push",{});
ok(st===200 && r.ok && r.pushed>0, "Update Squarespace ran ("+st+" pushed "+(r&&r.pushed)+")");
ok(sqs[TRK].u && sqs[FX].u && sqs[CVR].u, "Trickler, FX-123 and cover show Unlimited on the site");
ok(r.changes.some(x=>x.sku==="MS-TRK" && x.from===30 && x.to===null), "the answer lists the changes");
[st,r]=await W("/api/x/inv/push"); ok(st===200 && r.onhand && r.last && r.last.pushed>0, "the last update is kept");
// 7. the batch's "kit used" call takes nothing (the label did)
[st,r]=await W("/api/prepack",{action:"use", order:"4254", uses:{"MS-PK-STD":1}});
ok(st===200 && pk("MS-PK-STD")===9, "pre-packed kit use after the label: no second take ("+pk("MS-PK-STD")+")");
// 8. the pages know
[st,r]=await W("/api/ping"); ok(r && r.onhand===true, "ping says on-hand");
[st,r]=await W("/api/stock/all"); ok(r && r.onhand===true, "stock list says on-hand");
[st,r]=await W("/api/x/inv/all?pending=0"); ok(r && r.onhand===true, "inventory list says on-hand");
// 9. waiting to ship counts a part ShipStation split out of its listing once
pending.push(S("se-30","5030",WEB,"pending",now-60e3,[it("MS-TRK-STD-CVR",1),it("MS-TRK",1,{bundle_sku:"MS-TRK-STD-CVR",unit_price:0}),it("MS-TRK-COVER-BLK",1,{bundle_sku:"MS-TRK-STD-CVR",unit_price:0})]));
[st,r]=await W("/api/pending"); ok(st===200 && r.qty["MS-TRK-STD-CVR"]===1 && r.qty["MS-TRK-COVER-BLK"]===1 && r.qty["MS-TRK"]===1, "split parts counted once, through the listing (cover and Trickler are the other orders ("+JSON.stringify(r&&r.qty)+")");
// ===== phase 29 =====
// 10. two kit saves at the same moment both count (the stock library merges them)
J("prepack",{defs:null, counts:{"MS-PK-STD":9,"MS-PK-ULT":5}, log:[], used:{}});
const adj=(k,n,key)=>W("/api/x/inv/adjust",{reason:"damaged", key, lines:[{kind:"pp", id:k, op:"dec", qty:n}]});
await Promise.all([adj("MS-PK-STD",1,"race-aaaa-0001"), adj("MS-PK-STD",2,"race-aaaa-0002"), adj("MS-PK-ULT",1,"race-aaaa-0003")]);
ok(pk("MS-PK-STD")===6 && pk("MS-PK-ULT")===4, "three kit saves at once all count (STD 9-1-2="+pk("MS-PK-STD")+", ULT 5-1="+pk("MS-PK-ULT")+")");
ok(log().filter(e=>/^race-aaaa/.test(e.key)).length===3, "all three are in the history");
[st,r]=await adj("MS-PK-ULT",6,"race-aaaa-0004"); ok(st===200 && pk("MS-PK-ULT")===-2, "a kit removal can go below 0 like parts ("+pk("MS-PK-ULT")+")");
// 11. item settings + safety buffer
[st,r]=await W("/api/x/inv2/cfg",{sku:"26714", name:"Berger", cfg:{rp:3, rq:10, vendor:"Berger", lead:14, loc:"B2", buf:2, every:30}});
ok(st===200 && r.cfg["26714"].rp===3 && r.cfg["26714"].loc==="B2" && r.cfg["26714"].buf===2, "item settings saved");
J("sqtrack1",{v:{[BER]:true}}); kv.delete("push29");
const berQ=q(BER); const pend=1; // #5004 waits
await cron(); ok(sqs[BER].q===Math.max(0,berQ-pend-2) && !sqs[BER].u, "auto sync: ticked Berger gets Available minus the buffer ("+berQ+"-1-2 -> "+sqs[BER].q+")");
const p29=JSON.parse(kv.get("push29")); ok(p29 && p29.at, "auto sync remembers when it ran");
sqs[BER].q=99; now+=4*60e3; await cron(); ok(sqs[BER].q===99, "auto sync rests 20 minutes");
now+=21*60e3; await cron(); ok(sqs[BER].q!==99, "and runs again after ("+sqs[BER].q+")");
// 12. purchase orders: on order, receive against the PO
[st,r]=await W("/api/x/inv2/po",{action:"save", vendor:"Berger", eta:"2027-01-05", sent:true, lines:[{sku:"26714", vid:BER, name:"Berger", qty:5, cost:120}]});
ok(st===200 && r.po.n===1, "PO 1 saved as sent"); const poId=r.po.id;
[st,r]=await W("/api/x/inv2/po"); ok(r.po[0].st==="open", "status: on order ("+r.po[0].st+")");
const b0=q(BER);
[st,r]=await W("/api/x/inv2/po",{action:"receive", id:poId, key:"rcv-po-0001", lines:[{sku:"26714", qty:3}]});
ok(st===200 && q(BER)===b0+3 && r.po.st==="partial", "received 3 of 5: stock +3, partly received ("+b0+" -> "+q(BER)+")");
ok(log().some(e=>e.key==="rcv-po-0001" && e.reason==="received" && /PO 1/.test(e.note)), "history says Received · PO 1");
[st,r]=await W("/api/x/inv2/po",{action:"receive", id:poId, key:"rcv-po-0001", lines:[{sku:"26714", qty:3}]}); ok(r.already && q(BER)===b0+3, "the same receipt sent twice counts once");
[st,r]=await W("/api/x/inv2/po",{action:"receive", id:poId, key:"rcv-po-0002", lines:[{sku:"26714", qty:2}]}); ok(r.po.st==="received", "the rest arrives: received");
[st,r]=await W("/api/x/inv2/po",{action:"delete", id:poId}); ok(st===409, "a received PO can't be deleted");
// 13. snapshot and serials
[st,r]=await W("/api/x/inv2/snap",{label:"Year-end 2026", rows:[{sku:"26714",name:"Berger",kind:"store",qty:4,cost:120},{sku:"MS-TRK",name:"Trickler",kind:"store",qty:-1,cost:200}]});
ok(st===200 && r.snap.units===4 && r.snap.value===480, "snapshot: units and value at cost (negatives count 0)");
[st,r]=await W("/api/x/inv2/snap"); ok(r.snaps.length===1 && r.snaps[0].label==="Year-end 2026", "snapshot listed");
[st,r]=await W("/api/x/inv2/serial",{serial:"mt-1001", order:"5010"}); ok(st===200 && r.serial==="MT-1001", "serial saved");
[st,r]=await W("/api/x/inv2/serial",{serial:"MT-1001", order:"5011"}); ok(st===409, "the same serial on another order is refused");
[st,r]=await W("/api/x/inv2/serial?q=1001"); ok(r.serials.length===1 && r.serials[0].order==="5010", "serial lookup finds the order");
// ===== phase 30 =====
// 14. landed cost: freight and duty spread over the lines by value; receiving feeds Pricing & margin (moving average)
const costOf=k=>((JSON.parse(kv.get("costs")||"{}").items)||{})[k];
[st,r]=await W("/api/x/inv2/po",{action:"save", vendor:"Berger", sent:true, extra:{freight:60, duty:40, other:0}, lines:[{sku:"26714", vid:BER, name:"Berger", qty:10, cost:100},{sku:"MS-TRK-COVER-BLK", name:"Cover", qty:100, cost:10}]});
const lp=r.po; ok(st===200 && lp.lines[0].landed===105 && lp.lines[1].landed===10.5, "landed cost by value: 100 -> "+lp.lines[0].landed+", 10 -> "+lp.lines[1].landed);
[st,r]=await W("/api/x/inv2/po",{action:"save", id:lp.id, vendor:"Berger", sent:true, split:"qty", extra:{freight:110, duty:0, other:0}, lines:lp.lines});
ok(r.po.lines[0].landed===101 && r.po.lines[1].landed===11, "landed cost by units: "+r.po.lines[0].landed+", "+r.po.lines[1].landed);
[st,r]=await W("/api/x/inv2/po",{action:"save", id:lp.id, vendor:"Berger", sent:true, split:"value", extra:{freight:60, duty:40, other:0}, lines:lp.lines});
{ const c=JSON.parse(kv.get("costs")||'{"items":{}}'); c.items=c.items||{}; c.items["26714"]=90; J("costs",c); }
const haveB=Math.max(0,q(BER));
[st,r]=await W("/api/x/inv2/po",{action:"receive", id:lp.id, key:"rcv-po-0030", lines:[{sku:"26714", qty:10}]});
const wantC=Math.round((haveB>0?(haveB*90+10*105)/(haveB+10):105)*100)/100;
ok(st===200 && r.costed.length===1 && costOf("26714")===wantC, "receiving sets the cost to the moving average ("+haveB+" at 90 + 10 at 105 -> "+costOf("26714")+", want "+wantC+")");
ok(JSON.parse(kv.get("costmeta")||"{}")["26714"] && /PO \d+/.test(JSON.parse(kv.get("costmeta"))["26714"].note), "the cost note names the PO");
[st,r]=await W("/api/x/inv2/po",{action:"save", vendor:"X", sent:true, extra:{freight:20}, lines:[{sku:"26714", vid:BER, name:"Berger", qty:2, cost:500}]});
const c0=costOf("26714"); [st,r]=await W("/api/x/inv2/po",{action:"receive", id:r.po.id, key:"rcv-po-0031", cost:false, lines:[{sku:"26714", qty:2}]});
ok(st===200 && costOf("26714")===c0 && !r.costed.length, "receiving with the cost box off leaves the cost alone");
// 15. holds: off Available on Squarespace; an order already waiting only gets first place; release puts them back
kv.delete("pend27"); kv.delete("push29"); now+=21*60e3; await cron(); const s0=sqs[BER].q;
[st,r]=await W("/api/x/inv2/hold",{vid:BER, sku:"BER-HT", sq:"26714", name:"Berger", qty:2});
ok(st===400, "a hold needs an order or a name");
[st,r]=await W("/api/x/inv2/hold",{vid:BER, sku:"BER-HT", sq:"26714", name:"Berger", qty:2, who:"Dealer X"});
ok(st===200 && r.holds.length===1 && r.holds[0].eff===2 && sqs[BER].q===Math.max(0,s0-2), "holding 2 for a dealer takes 2 off the website ("+s0+" -> "+sqs[BER].q+")"); const hid=r.hold.id;
[st,r]=await W("/api/x/inv2/hold",{vid:BER, sku:"BER-HT", sq:"26714", name:"Berger", qty:1, order:"#5004"});
const h4=r.holds.find(h=>h.order==="5004"); ok(st===200 && h4 && h4.queued && h4.eff===0 && sqs[BER].q===Math.max(0,s0-2), "a hold for an order already waiting to ship isn't taken off twice ("+JSON.stringify(h4&&{eff:h4.eff,q:h4.queued})+")");
[st,r]=await W("/api/x/inv2/hold",{action:"release", id:hid}); ok(st===200 && r.holds.length===1 && sqs[BER].q===s0, "release puts them back ("+sqs[BER].q+")");
[st,r]=await W("/api/x/inv2/hold",{vid:BER, sku:"BER-HT", sq:"26714", name:"Berger", qty:1, who:"Old", until:"2020-01-01"});
[st,r]=await W("/api/x/inv2/hold"); ok(!r.holds.some(h=>h.who==="Old"), "a hold past its end date is gone");
ok(log().some(e=>e.op==="hold" && /Held 2/.test(e.note)) && log().some(e=>e.op==="hold" && /Released/.test(e.note)), "holds are in the history");
// 16. the FX-123 scale ships in its own carton: its box stays on the list, marked not counted once (phase 36, see t56)
J("supplies",{items:[{id:"a1",name:"FX-123 box",box:"FX-123 box",count:0,low:10},{id:"a2",name:"Trickler box",box:"Trickler box",count:40,low:10}],log:[]}); kv.delete("sup:ownbox2");
await cron(); [st,r]=await W("/api/x/inv/all?pending=0");
ok(r.supplies.length===2 && r.supplies[0].nt===true && !r.supplies[1].nt && kv.get("sup:ownbox2"), "FX-123 box stays on the supplies list, marked not counted; Trickler box still counted");
// ===== phase 31: received stock is always counted =====
// 17. a PO receipt on an item the station wasn't counting starts its count (Squarespace stays Unlimited: box not ticked)
ok(q(KSTD)==="unl", "MS-KIT-STD starts out not counted ("+q(KSTD)+")");
[st,r]=await W("/api/x/inv2/po",{action:"save", vendor:"Y", sent:true, lines:[{sku:"MS-KIT-STD", vid:KSTD, name:"Kit box", qty:6}]});
[st,r]=await W("/api/x/inv2/po",{action:"receive", id:r.po.id, key:"rcv-po-0040", lines:[{sku:"MS-KIT-STD", qty:6}]});
ok(st===200 && q(KSTD)===6 && r.counted===1 && sqs[KSTD].u===true, "PO receipt of 6 on a not-counted item: counted 6, Squarespace still Unlimited ("+q(KSTD)+")");
ok(log().some(e=>e.key==="rcv-po-0040" && e.vid===KSTD && e.before===0 && e.after===6), "history: 0 -> 6");
// 18. Inventory Add on a not-counted item counts it too
await W("/api/x/inv/adjust",{reason:"unlimited", key:"unl-0000-0041", lines:[{kind:"store", vid:KSTD, op:"unlimited"}]}); ok(q(KSTD)==="unl", "back to not counted");
[st,r]=await W("/api/x/inv/adjust",{reason:"received", key:"add-0000-0041", lines:[{kind:"store", vid:KSTD, op:"inc", qty:4}]});
ok(st===200 && q(KSTD)===4, "Add 4 on a not-counted item: counted 4 ("+q(KSTD)+")");
// 19. one-time recovery: Receive page entries that were left Unlimited, and PO lines that were skipped, reach the count once
await W("/api/x/inv/adjust",{reason:"unlimited", key:"unl-0000-0042", lines:[{kind:"store", vid:KSTD, op:"unlimited"}]});
now=Math.max(now, Date.parse("2026-12-21T02:00:00Z")); const dk=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now));
const b19=q(BER);
J("recv:"+dk,[{t:now-3600e3, sku:"MS-KIT-STD", vid:KSTD, n:"Kit box", q:7, s:"unlimited", who:"Aaron"},{t:now-3500e3, sku:"26714", vid:BER, n:"Berger", q:5, s:"store", who:"Aaron"},{t:Date.parse("2026-12-19T20:00:00Z"), sku:"MS-KIT-STD", vid:KSTD, n:"Kit box", q:99, s:"unlimited"}]);
{ const all=JSON.parse(store.get("doc:purch")?JSON.stringify(store.get("doc:purch")):kv.get("purch")||"{}"); all["po-skip1"]={id:"po-skip1", n:77, vendor:"Z", made:now, sent:true, lines:[{sku:"MS-BRKT-HEND-BIN", vid:HB, name:"Bracket", qty:3, got:3}], rec:[{key:"rcv-skip-0001", t:now-1800e3, who:"Aaron", lines:[{sku:"MS-BRKT-HEND-BIN", qty:3}]}]}; J("purch",all); }
const hb0=q(HB)==="unl"?0:q(HB);
kv.delete("recvfix1"); kv.delete("push29"); await cron();
ok(q(KSTD)===7, "the receipt left Unlimited yesterday is counted now: 7 ("+q(KSTD)+"), the Dec 19 one is left alone");
ok(q(BER)===b19, "a receipt that already reached the count isn't added twice ("+b19+" -> "+q(BER)+")");
ok(q(HB)===hb0+3, "a PO line that was skipped is counted ("+hb0+" -> "+q(HB)+")");
[st,r]=await W("/api/x/inv2/recvfix"); ok(r.fix && r.fix.n===2 && r.fix.units===10, "the fix reports 2 items, 10 units ("+JSON.stringify(r.fix&&{n:r.fix.n,u:r.fix.units})+")");
ok(log().filter(e=>e.src==="recvfix").length===2, "history shows both, marked as recovered");
kv.delete("recvfix1"); now+=60e3; await cron(); ok(q(KSTD)===7 && q(HB)===hb0+3, "running it again adds nothing");
[st,r]=await W("/api/x/inv2/recvfix"); ok(r.fix && r.fix.n===2, "a second run still reports both from the history ("+(r.fix&&r.fix.n)+")");
// a receipt followed by a shelf count is not added again
await W("/api/x/inv/adjust",{reason:"unlimited", key:"unl-0000-0043", lines:[{kind:"store", vid:KSTD, op:"unlimited"}]});
J("recv:"+dk,[{t:now-900e3, sku:"MS-KIT-STD", vid:KSTD, n:"Kit box", q:50, s:"unlimited"}]);
[st,r]=await W("/api/x/inv/adjust",{reason:"count", key:"cnt-0000-0043", lines:[{kind:"store", vid:KSTD, op:"set", qty:12}]});
kv.delete("recvfix1"); now+=60e3; await cron(); ok(q(KSTD)===12, "a receipt that a later shelf count already covers is skipped ("+q(KSTD)+")");
[st,r]=await W("/api/x/inv2/cfg"); ok(r.counted && r.counted[KSTD] && r.counted[KSTD].c>0, "the count date is saved apart from the history");
// a scale split out of a Trickler order ships under its old Squarespace SKU (SQ8490773): it comes off AND-FX123
await W("/api/x/inv/adjust",{reason:"count", key:"cnt-0000-0050", lines:[{kind:"store", vid:FX, op:"set", qty:20}]});
now+=60e3; const fx0=q(FX);
ships["se-60"]=S("se-60","5060",WEB,"label_purchased",now-600e3,[it("SQ8490773",1,{bundle_sku:"MS-TRK-ULT-FX123",unit_price:0})]); labels.push(L("se-60",now));
J("shipdec:cron",{at:0,idle:false}); await cron();
ok(q(FX)===fx0-1, "a scale shipped as SQ8490773 comes off the FX-123 count ("+fx0+" -> "+q(FX)+")");
ok(log().some(e=>e.key==="ship-se-60" && e.vid===FX && e.op==="dec"), "history shows the scale shipped");
// waiting to ship: the old SKU counts against the scale too
pending.push(S("se-61","5061",WEB,"pending",now-300e3,[it("SQ8490773",2,{bundle_sku:"MS-TRK-FX123",unit_price:0})])); kv.delete("pend27");
[st,r]=await W("/api/x/inv/push",{});
{ const pa=JSON.parse(kv.get("pend27")||"null"); ok(pa && pa.by["AND-FX123"]>=2 && !pa.by["SQ8490773"], "a waiting scale under the old SKU counts as AND-FX123 waiting ("+JSON.stringify(pa&&pa.by["AND-FX123"])+")"); }
// one time: scales that shipped before the fix come off once; one counted after it shipped is left alone
const fx1=q(FX);
J("shipdec:se-70",{t:now-30e3,number:"5070",onhand:true,lines:[{sku:"SQ8490773",name:"Scale",qty:1,take:0,why:"Not a store item"}]});
J("shipdec:se-71",{t:now-30e3,number:"5071",onhand:true,lines:[{sku:"SQ8490773",name:"Scale",qty:2,take:0,why:"Not a store item"},{sku:"NOPE-1",name:"x",qty:1,take:0,why:"Not a store item"}]});
J("shipdec:se-72",{t:Date.parse("2026-12-19T23:30:00Z"),number:"5072",onhand:true,lines:[{sku:"SQ8490773",name:"Scale",qty:1,take:0,why:"Not a store item"}]});
kv.delete("skufix1"); kv.delete("skufix1p"); now+=60e3; await cron();
ok(q(FX)===fx1-3, "3 scales that shipped without coming off are taken off now ("+fx1+" -> "+q(FX)+")");
[st,r]=await W("/api/x/inv2/skufix"); ok(r.fix && r.fix.units===3 && r.fix.skipped.length===1, "the fix reports 3 units and 1 skipped (counted after it shipped): "+JSON.stringify(r.fix&&{u:r.fix.units,s:r.fix.skipped.length}));
ok(JSON.parse(kv.get("shipdec:se-70")).lines[0].take===1, "the shipment record now shows the scale came off");
kv.delete("skufix1"); kv.delete("skufix1p"); now+=60e3; await cron(); ok(q(FX)===fx1-3, "running it again takes nothing more ("+q(FX)+")");
// a shipped code the station can't match is written down for the Reports page; the first Trickler products map too
now+=60e3; const tk0=q(TRK);
ships["se-80"]=S("se-80","5080",MAN,"label_purchased",now-600e3,[it("ZZ-UNKNOWN-1",2),it("SQ5865384",1),it("6ab2ad1c94d5e576af892fd2",1)]); labels.push(L("se-80",now));
J("shipdec:cron",{at:0,idle:false}); await cron();
ok(q(TRK)===tk0-1, "ShipStation's first Trickler product (SQ5865384) comes off the Trickler count ("+tk0+" -> "+q(TRK)+")");
ships["se-81"]=S("se-81","5081",MAN,"label_purchased",now-600e3,[it("ZZ-UNKNOWN-2",1)]); labels.push(L("se-81",now)); J("shipdec:cron",{at:0,idle:false}); await cron();
[st,r]=await W("/api/x/inv2/cfg"); ok(r.unmatched && r.unmatched.length===2 && kv.has("unm:se-80") && kv.has("unm:se-81"), "each shipment keeps its own record ("+(r.unmatched&&r.unmatched.length)+")"); r.unmatched=r.unmatched.filter(u=>u.number==="5080");
ok(r.unmatched && r.unmatched.length===1 && r.unmatched[0].sku==="ZZ-UNKNOWN-1" && r.unmatched[0].qty===2, "the unknown code is listed, invoice lines are not ("+JSON.stringify(r.unmatched)+")");
// Phase 32: adding a box in the Boxes editor must not zero the other counts or drop rows (Patrick, Dec 21)
const supNow=()=>{ const d=store.get("doc:supplies"); return d||JSON.parse(kv.get("supplies")); };
J("supplies",{items:[{id:"small-box",name:"Small box",box:"Small box",count:40,low:10},{id:"big-box",name:"Big box",box:"Big box",count:25,low:10},{id:"packing-tape",name:"Packing tape",box:"",count:7,low:2}],log:[]});
// an editor whose page had no list: every box at 0, no count0, the tape row not sent
[st,r]=await W("/api/supplies",{action:"save",items:[{id:"small-box",name:"Small box",box:"Small box",count:0,low:10},{id:"big-box",name:"Big box",box:"Big box",count:0,low:12},{name:"New box",box:"New box",count:0,low:10}]});
{ const m=Object.fromEntries(r.items.map(x=>[x.id,x])); ok(st===200 && m["small-box"].count===40 && m["big-box"].count===25 && m["big-box"].low===12 && m["packing-tape"] && m["packing-tape"].count===7 && m["new-box"], "a save from a page with no list keeps every count and row, adds the new box, takes the setting change ("+JSON.stringify(r.items.map(x=>[x.id,x.count]))+")"); }
// an edited count applies as a difference; a removed row goes only when named
[st,r]=await W("/api/supplies",{action:"save",items:[{id:"small-box",name:"Small box",box:"Small box",count:45,count0:38,low:10}],remove:["new-box"]});
{ const m=Object.fromEntries(r.items.map(x=>[x.id,x])); ok(m["small-box"].count===47 && !m["new-box"] && m["big-box"] && m["packing-tape"], "an edited count moves by what was typed (38 to 45 on a saved 40 = 47); only the named row is removed"); }
// one time: counts a save had zeroed come back from the count history, less the labels since; a dropped row returns
now+=60e3;
await W("/api/x/inv/adjust",{reason:"count", key:"cnt-0000-0090", lines:[{kind:"sup", id:"small-box", op:"set", qty:60, name:"Small box"},{kind:"sup", id:"big-box", op:"set", qty:30, name:"Big box"},{kind:"sup", id:"packing-tape", op:"set", qty:9, name:"Packing tape"}]});
{ const d=supNow(); now+=60e3; d.log.push({t:now,id:"small-box",d:-1,what:"label #1"},{t:now,id:"small-box",d:-1,what:"label #2"}); d.items=d.items.filter(x=>x.id!=="packing-tape").map(x=>Object.assign(x,{count:0})); d.items.push({id:"brand-new",name:"Brand new",box:"Brand new",count:0,low:10}); store.set("doc:supplies",d); kv.set("supplies",JSON.stringify(d)); }
kv.delete("supfix1"); now+=60e3; await cron();
{ const m=Object.fromEntries(supNow().items.map(x=>[x.id,x])); ok(m["small-box"].count===58 && m["big-box"].count===30 && m["packing-tape"] && m["packing-tape"].count===9 && m["brand-new"] && m["brand-new"].count===0, "zeroed counts are back (60 counted - 2 labels = 58, 30), the dropped tape row is back at 9, the new box stays ("+JSON.stringify(supNow().items.map(x=>[x.id,x.count]))+")"); }
[st,r]=await W("/api/x/inv2/supfix"); ok(r.fix && r.fix.n===3, "the fix reports 3 rows ("+(r.fix&&r.fix.n)+")");
ok(log().filter(e=>e.src==="supfix").length===3, "history shows each one put back");
kv.delete("supfix1"); now+=60e3; await cron(); { const m=Object.fromEntries(supNow().items.map(x=>[x.id,x])); ok(m["small-box"].count===58 && m["big-box"].count===30, "running it again changes nothing"); }
console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
