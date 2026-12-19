// Phase 23: shipping takes stock out (server). node tests/t44.mjs [worker path]
const worker=(await import(process.argv[2]||new URL("../dist/_worker.js", import.meta.url).href)).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const CUP="ff2af478-a5c4-4e75-be71-00aa0eb6ecdf", BER="d14cbd73-e249-497f-933c-6bdd5c5eee99", BOT="5d73a63d-442c-4104-8287-2fd978c15c20";
const stock={[CUP]:{q:5,u:false},[BER]:{q:10,u:false},[BOT]:{q:4,u:false}}; const adj=[];
const T0=Date.parse("2026-12-18T16:00:00Z");
const ships={
  "se-1":{shipment_id:"se-1",shipment_number:"M1218100000",store_id:"se-3992296",shipment_status:"pending",created_at:new Date(T0).toISOString(),ship_to:{name:"Cash Buyer",country_code:"US",postal_code:"97124"},items:[{sku:"DD-CUP-TPU-GRY",name:"Cup",quantity:2}]},
  "se-2":{shipment_id:"se-2",shipment_number:"4300",store_id:"se-3992297",shipment_status:"label_purchased",created_at:new Date(T0).toISOString(),ship_to:{name:"Web Buyer"},items:[{sku:"26714",name:"Berger 140",quantity:1}]},
  "se-3":{shipment_id:"se-3",shipment_number:"4301",store_id:"se-3992297",shipment_status:"label_purchased",created_at:new Date(T0-3*3600e3).toISOString(),ship_to:{name:"Backorder Buyer"},items:[{sku:"SQ0781617",name:"Botnia",quantity:1}]},
  "se-4":{shipment_id:"se-4",shipment_number:"M1218110000",store_id:"se-3992296",shipment_status:"label_purchased",created_at:new Date(T0).toISOString(),ship_to:{name:"Ticked Buyer"},items:[{sku:"DD-CUP-TPU-GRY",name:"Cup",quantity:1}]}
};
const labels=[{label_id:"se-L2",shipment_id:"se-2",created_at:new Date(T0+3600e3).toISOString(),status:"completed"},{label_id:"se-L3",shipment_id:"se-3",created_at:new Date(T0+3600e3).toISOString(),status:"completed"},{label_id:"se-L4",shipment_id:"se-4",created_at:new Date(T0+3600e3).toISOString(),status:"completed"},{label_id:"se-L9",shipment_id:"se-3",created_at:new Date(T0).toISOString(),status:"voided",voided:true}];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s});
  if(u.startsWith("https://api.squarespace.com/1.0/commerce/inventory")){
    const p=u.slice("https://api.squarespace.com/1.0/commerce/inventory".length);
    if(p==="/adjustments"){ const b=JSON.parse(init.body); adj.push({b, key:init.headers["idempotency-key"]}); for(const o of b.decrementOperations||[]) stock[o.variantId].q-=o.quantity; return new Response(null,{status:204}); }
    if(p===""||p.startsWith("?")) return J({inventory:Object.entries(stock).map(([variantId,s])=>({variantId, sku:variantId===BOT?"SQ0781617":variantId===BER?"26714":"SQ2097648", isUnlimited:s.u, quantity:s.q})), pagination:{hasNextPage:false}});
    const ids=p.slice(1).split(","); return J({inventory:ids.filter(i=>stock[i]).map(i=>({variantId:i, isUnlimited:stock[i].u, quantity:stock[i].q}))});
  }
  if(u.startsWith("https://api.shipstation.com/v2")){
    const p=u.slice("https://api.shipstation.com/v2".length);
    let m;
    if((m=p.match(/^\/shipments\/(se-\d+)$/))) return J(ships[m[1]]);
    if(p.startsWith("/rates/")) return J({rate_id:"se-9",shipment_id:"se-1",shipping_amount:{amount:5},service_code:"usps_ground_advantage"});
    if(p.startsWith("/labels/rates/")){ ships["se-1"].shipment_status="label_purchased"; return J({label_id:"se-L1",shipment_cost:{amount:5},tracking_number:"9400",service_code:"usps_ground_advantage",carrier_code:"usps",ship_date:"2026-12-18"}); }
    if(p.startsWith("/labels?")) return J({labels, pages:1});
    return J({});
  }
  return new Response("{}",{status:404}); };
async function W(path, body){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; }

// 1. a manual order (no stock taken out when it was made) ships from the station: 2 cups come off
let [st,r]=await W("/api/ship/buy",{shipment_id:"se-1",rate_id:"se-9"});
ok(st===200 && r.ok, "label bought ("+st+" "+JSON.stringify(r).slice(0,120)+")");
ok(stock[CUP].q===3 && r.stock && r.stock[0] && r.stock[0].qty===2, "manual order takes 2 cups out at the label (5 -> "+stock[CUP].q+")");
ok(adj.length===1 && adj[0].key==="ship-se-1", "one Squarespace change, keyed by the shipment");
const log=JSON.parse(kv.get("invlog")||"[]"); ok(log.some(e=>e.reason==="shipped" && e.vid===CUP && e.qty===2 && e.src==="ship"), "history shows Shipped −2");
// 2. /receive Start tracking on the Botnia (gross, before the fix) after order 4301 came in, plus a sale record for M1218110000 that already took its cup
kv.set("invlog", JSON.stringify(log.concat([{t:T0-3600e3, key:"abc-uuid-0", who:"Mary", kind:"store", vid:BOT, op:"set", qty:4, reason:"count", src:"station"}])));
kv.set("sales:2026-12-18", JSON.stringify([{order:"M1218110000", stockKey:"sale-x", lines:[{sku:"DD-CUP-TPU-GRY", qty:1, stock:true}]}]));
[st,r]=await W("/api/x/inv/shipfix?day=2026-12-18");
const by=Object.fromEntries((r.rows||[]).map(x=>[x.number,x]));
ok(r.total===3, "3 labels that day (voided left out): "+r.total);
ok(by["4300"] && by["4300"].lines[0].take===0 && /Squarespace/.test(by["4300"].lines[0].why), "web order: already taken out at checkout");
ok(by["4301"] && by["4301"].lines[0].take===1, "backorder shipped after a Start-tracking count: 1 to take out");
ok(by["M1218110000"] && by["M1218110000"].lines[0].take===0, "manual order with the stock box ticked: nothing to take");
ok(stock[BOT].q===4, "preview changes nothing");
[st,r]=await W("/api/x/inv/shipfix",{day:"2026-12-18"});
ok(st===200 && stock[BOT].q===3 && stock[BER].q===10 && stock[CUP].q===3, "apply takes only the Botnia out (BOT "+stock[BOT].q+", BER "+stock[BER].q+", CUP "+stock[CUP].q+")");
[st,r]=await W("/api/x/inv/shipfix",{day:"2026-12-18"});
ok(stock[BOT].q===3 && adj.length===2, "running it again changes nothing");
// 3. a Count after the order means nothing is owed
delete ships["se-3"].x; kv.delete("shipdec:se-3");
const lg=JSON.parse(kv.get("invlog")); lg.push({t:T0+600e3, key:"cnt-c0", kind:"store", vid:BOT, op:"set", qty:3, src:"count"}); kv.set("invlog", JSON.stringify(lg.filter(e=>!(e.key==="ship-se-3"))));
[st,r]=await W("/api/x/inv/shipfix?day=2026-12-18");
const r3=(r.rows||[]).find(x=>x.number==="4301"); ok(r3 && r3.lines[0].take===0 && /Counted since/.test(r3.lines[0].why), "counted after the order: nothing owed");
// 3b. a count after the label already saw the box gone; a bundle part shipped alone is still checked; a failed stock read records nothing
kv.delete("shipdec:se-1"); ships["se-1"].shipment_status="label_purchased";
labels.push({label_id:"se-L1",shipment_id:"se-1",created_at:new Date(T0+3600e3).toISOString(),status:"completed"});
const lg2=JSON.parse(kv.get("invlog")).filter(e=>e.key!=="ship-se-1"); lg2.push({t:T0+7200e3, key:"cnt2-c0", kind:"store", vid:CUP, op:"set", qty:3, src:"count"}); kv.set("invlog", JSON.stringify(lg2));
[st,r]=await W("/api/x/inv/shipfix?day=2026-12-18");
const r1=(r.rows||[]).find(x=>x.number==="M1218100000"); ok(r1 && r1.lines[0].take===0 && /after it shipped/.test(r1.lines[0].why), "a count after the label means nothing is owed");
ships["se-5"]={shipment_id:"se-5",shipment_number:"M1218120000",store_id:"se-3992296",created_at:new Date(T0).toISOString(),ship_to:{name:"Part"},items:[{sku:"26714",bundle_sku:"MS-SOME-BUNDLE",name:"Berger",quantity:1}]};
labels.push({label_id:"se-L5",shipment_id:"se-5",created_at:new Date(T0+9000e3).toISOString(),status:"completed"});
[st,r]=await W("/api/x/inv/shipfix?day=2026-12-18");
const r5=(r.rows||[]).find(x=>x.number==="M1218120000"); ok(r5 && r5.lines.length===1 && r5.lines[0].take===1, "a bundle part shipped on its own is checked");
const keepStock=stock[BER]; delete stock[BER];
[st,r]=await W("/api/x/inv/shipfix",{day:"2026-12-18"});
const r5b=(r.rows||[]).find(x=>x.number==="M1218120000"); ok(r5b && r5b.error && !kv.has("shipdec:se-5"), "a failed stock read changes and records nothing");
stock[BER]=keepStock;
// 4. the cron picks up labels bought outside the station (yesterday and today), a few per run
for(const k of [...kv.keys()]) if(k.startsWith("shipdec:")) kv.delete(k);
const before4=stock[BOT].q; Date.now=(n=>()=>T0+20*3600e3)(Date.now);
await worker.scheduled({}, env, {waitUntil(p){ return p; }}); await new Promise(r=>setTimeout(r,300));
ok(kv.has("shipdec:se-2") && kv.has("shipdec:se-3") && kv.has("shipdec:se-4"), "cron checked every label from that day");
// 4. packers can look but not apply
console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
