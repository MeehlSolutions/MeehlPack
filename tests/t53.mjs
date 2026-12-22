// Phase 33: an order that ships in several boxes. Shipping paid (and the label-cost warning) counts for the whole order.
// node tests/t53.mjs   (amounts copied from a real order: ShipStation puts all the money on one box, $0 on the others)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const ADDR={name:"Jo Smith",email:"j@x.com",address_line1:"1 Main",city_locality:"ST CLR SHORES",state_province:"MI",postal_code:"48080-2433",country_code:"US"};
const mk=(id,num,sku,x={})=>Object.assign({shipment_id:id,shipment_number:num,external_shipment_id:"e"+num,shipment_status:"pending",created_at:"2026-12-22T02:09:33Z",order_date:"2026-12-22T02:00:00Z",carrier_id:"se-5298013",service_code:"ups_ground_saver",store_id:"se-1",ship_to:ADDR,
  packages:[{package_code:"package",weight:{value:80,unit:"ounce"},dimensions:{unit:"inch",length:12,width:12,height:6}}],items:[{item_id:id+"i",sku,name:sku,quantity:1,unit_price:0,bundle_sku:"MS-TRK-ULT-CVR"}],amount_paid:{amount:0},shipping_paid:{amount:0},tax_paid:{amount:0}},x);
let SHIPS, LABELS, AMT={}, fail={};
const reset=()=>{ kv.clear(); LABELS=[]; fail={}; SHIPS=[ mk("se-1","4312","SQ8490773",{amount_paid:{amount:1524.98},shipping_paid:{amount:55}}), mk("se-2","4312","MS-KIT-ULT"), mk("se-3","4312","MS-TRK"),
  mk("se-4","4311","MS-BRKT",{items:[{item_id:"4",sku:"MS-BRKT",name:"Bracket",quantity:1,unit_price:25}],amount_paid:{amount:35.5},shipping_paid:{amount:10.5}}) ]; };
reset();
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); const m=(init.method||"GET"); let x;
  if(!u.includes("shipstation")) return J({inventory:[],pagination:{hasNextPage:false},result:[],products:[]});
  if((x=u.match(/\/labels\/rates\/(se-\d+)$/))){ const sid="se-"+x[1].slice(4), l={label_id:"se-7"+sid.slice(3),shipment_id:sid,status:"completed",voided:false,created_at:new Date().toISOString(),shipment_cost:{amount:AMT[sid]},insurance_cost:{amount:0},tracking_number:"1Z"+sid,service_code:"ups_ground",carrier_code:"ups"}; LABELS.push(l); if(!fail.lag) SHIPS.find(s=>s.shipment_id===sid).shipment_status="label_purchased"; return J(l); }
  if((x=u.match(/\/rates\/(se-\d+)$/))) return J({rate_id:x[1],shipment_id:"se-"+x[1].slice(4),service_code:"ups_ground",service_type:"UPS Ground",shipping_amount:{amount:AMT["se-"+x[1].slice(4)]}});
  if(u.includes("/labels?shipment_id=")){ const id=u.match(/shipment_id=(se-\d+)/)[1]; return J({labels:LABELS.filter(l=>l.shipment_id===id)}); }
  if(u.endsWith("/rates")&&m==="POST"){ return J({rate_response:{rates:[{rate_id:"se-91",carrier_id:"se-5298013",carrier_friendly_name:"UPS",carrier_code:"ups",service_type:"UPS Ground",service_code:"ups_ground",shipping_amount:{amount:20},validation_status:"valid"}],errors:[]}}); }
  if((x=u.match(/\/shipments\/(se-\d+)$/))){ const s=SHIPS.find(s=>s.shipment_id===x[1]); return s?J(s):J({},404); }
  if(u.includes("/shipments?shipment_number=")){ if(fail.lookup) return J({},500); const n=decodeURIComponent(u.split("shipment_number=")[1].split("&")[0]); return J({shipments:SHIPS.filter(s=>s.shipment_number===n),pages:1}); }
  if(u.includes("/shipments?shipment_status=pending")) return J({shipments:SHIPS.filter(s=>s.shipment_status==="pending"),pages:1});
  return J({shipments:[],labels:[],total:0,pages:0}); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const W=async(path,body)=>{ const r=await worker.fetch(new Request("http://t.local"+path,body?{method:"POST",headers:{"x-pack-pin":"1234"},body:JSON.stringify(body)}:{headers:{"x-pack-pin":"1234"}}),env,{waitUntil(){}}); return [r.status, await r.json()]; };
const buy=async(sid,amt,x={})=>{ AMT[sid]=amt; return W("/api/ship/buy",Object.assign({shipment_id:sid,rate_id:"se-9"+sid.slice(3),expected_amount:amt},x)); };
const strict=()=>kv.set("set:guard",JSON.stringify({over:15,pct:0,bigBuy:0,block:[]}));
let st,r;
// ----- warning, $15 rule with no product % -----
strict();
[st,r]=await buy("se-2",18.4); ok(st===200&&r.ok,"kit box ($0 on it) at $18.40: no warning");
[st,r]=await buy("se-3",20.6); ok(st===200&&r.ok,"Trickler box at $20.60: no warning ($39 of $55 used)");
[st,r]=await buy("se-1",24); ok(st===200&&r.ok,"scale box at $24: no warning ($63 against $55, under the $15 limit)");
reset(); strict(); await buy("se-2",18.4); await buy("se-3",20.6);
[st,r]=await buy("se-1",40); ok(st===409&&r.error==="guard_confirm"&&/\$79\.00/.test(r.message)&&/\$55\.00/.test(r.message)&&/all 3 boxes/.test(r.message)&&/\$24\.00 more/.test(r.message),"third label takes the order over: "+r.message);
[st,r]=await buy("se-1",40,{guard_ok:true}); ok(st===200&&r.ok,"Buy anyway still works");
reset(); strict(); fail.lag=true; await buy("se-2",30); [st,r]=await buy("se-3",45); ok(st===409&&/\$75\.00/.test(r.message),"label bought a moment ago counts even while ShipStation still says pending: "+r.message);
reset(); strict(); await buy("se-2",30); LABELS[0].voided=true; for(const k of kv.keys()) if(k.startsWith("labels:")) kv.set(k,JSON.stringify(JSON.parse(kv.get(k)).map(e=>Object.assign(e,{voided:1})))); [st,r]=await buy("se-3",45); ok(st===200,"voided label doesn't count");
reset(); strict(); [st,r]=await buy("se-4",30); ok(st===409&&r.message==="This label is $30.00 and the customer paid $10.50 for shipping ($19.50 more).","one-box order: same message as before");
reset(); strict(); SHIPS[1].amount_paid={amount:1524.98}; SHIPS[1].shipping_paid={amount:55}; [st,r]=await buy("se-2",75); ok(st===409&&/\$20\.00 more/.test(r.message),"boxes that both carry the same money count it once");
reset(); strict(); SHIPS.push(mk("se-5","4312","X",{external_shipment_id:"other",store_id:"se-2",shipping_paid:{amount:500},amount_paid:{amount:600}})); [st,r]=await buy("se-2",75); ok(st===409&&/\$55\.00/.test(r.message),"another store's order with the same number is left out");
reset(); strict(); fail.lookup=true; [st,r]=await buy("se-1",60); ok(st===200,"order lookup down: falls back to this box, buying still works");
// default rule: over $15 AND over 10% of the products
reset(); [st,r]=await buy("se-2",100); ok(st===200,"default rule uses the order's product total ($1,469.98), not the box's $0");
// ----- what the screens show -----
reset(); [st,r]=await W("/api/queue"); ok(r.shipments.filter(x=>x.number==="4312").every(x=>x.shipping_paid===55&&x.paid_boxes===3)&&r.shipments.find(x=>x.number==="4311").shipping_paid===10.5,"orders list: $55 on all three boxes, other order untouched");
SHIPS[0].shipment_status="label_purchased"; kv.set("ana:ship",JSON.stringify({"se-1":{n:"4312",p:55,a:1524.98,tx:0,nm:"Jo Smith"}}));
[st,r]=await W("/api/queue"); ok(r.shipments.filter(x=>x.number==="4312").every(x=>x.shipping_paid===55),"still $55 after the box with the money has shipped");
[st,r]=await W("/api/ship/get?id=se-3"); ok(r.shipment.shipping_paid===55&&r.shipment.paid_boxes===3,"Pack screen: $55 for 3 boxes");
[st,r]=await W("/api/ship/rates",{shipment_id:"se-3",weight_oz:80,dims:{l:12,w:12,h:6}}); ok(r.shipping_paid===55,"rates: $55");
[st,r]=await W("/api/x/pay?sid=se-3&n=4312"); ok(r.ss&&r.ss.shipping_paid===55&&r.ss.amount_paid===1524.98,"payment details: whole order");
// ----- insurance amount offered for one box of a bundle -----
kv.set("costs",JSON.stringify({items:{"AND-FX123":600,"MS-KIT-ULT":100,"MS-TRK":300}}));
[st,r]=await W("/api/ship/get?id=se-3"); ok(r.shipment.box_value===440.99&&r.shipment.ins_mark===0,"Trickler box's share by cost: 30% of $1,469.98 ("+r.shipment.box_value+")");
kv.set("costs",JSON.stringify({items:{"AND-FX123":600,"MS-KIT-ULT":0,"MS-TRK":300}})); [st,r]=await W("/api/ship/get?id=se-3"); ok(r.shipment.box_value===489.99,"a $0 cost counts as set ("+r.shipment.box_value+")");
kv.set("costs",JSON.stringify({items:{"MS-TRK":300}})); [st,r]=await W("/api/ship/get?id=se-3"); ok(r.shipment.box_value===null,"a part has no cost: no amount offered");
// ----- analytics: money box has no label in the range -----
const day="2026-12-20"; const L=(sid,c)=>({d:day,sd:day,car:"ups",cid:"se-5298013",svc:"ups_ground",c,ins:0,v:false,sid,ret:false});
kv.set("ana:ship",JSON.stringify({"se-1":{n:"4312",p:55,a:1524.98,tx:0,s:0,nm:"Jo",cc:"US"},"se-2":{n:"4312",p:0,a:0,tx:0,s:0,nm:"Jo",cc:"US"},"se-3":{n:"4312",p:0,a:0,tx:0,s:0,nm:"Jo",cc:"US"},"se-4":{n:"4311",p:10.5,a:35.5,tx:0,s:25,nm:"Jo",cc:"US"},"se-6":{n:"W12",p:0,a:0,tx:0,s:0,nm:"Al",cc:"US"}}));
kv.set("ana:m:2026-12",JSON.stringify({a:L("se-1",24),b:L("se-2",18),c:L("se-3",20),d:L("se-4",14),e:L("se-6",9)}));
const [,full]=await W("/api/ship/analytics?from=2026-12-01&to=2026-12-31");
kv.set("ana:m:2026-12",JSON.stringify({b:L("se-2",18),c:L("se-3",20)}));
const [,part]=await W("/api/ship/analytics?from=2026-12-01&to=2026-12-31"); ok(part.rest&&part.rest["se-1"]&&part.rest["se-1"].p===55,"money of the unshipped box comes along");
// ----- page -----
reset(); const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const pg=await b.newPage({viewport:{width:1500,height:1100}}); pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url(); if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
  rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(2500);
const S=await pg.evaluate(D=>{ const s=anCompute(D); return {ch:s.charged,dom:s.dom,free:s.free,loss:s.losses,orders:s.orders}; },full);
ok(S.dom.n===2&&S.dom.charged===65.5&&S.dom.cost===76&&S.free.n===1&&S.free.cost===9&&S.orders===3,"analytics: 2 domestic orders, $65.50 charged, $76 labels, warranty box still separate "+JSON.stringify(S.dom));
ok(S.loss.length===2&&S.loss.find(x=>x.n==="4312").paid===55&&S.loss.find(x=>x.n==="4312").cost===62,"loss list has the order once: paid $55, labels $62");
const P=await pg.evaluate(D=>{ const s=anCompute(D); return {ch:s.charged,dom:s.dom,loss:s.losses}; },part);
ok(P.loss.length===0&&P.dom.cost===38&&P.ch===0,"two of three boxes shipped: not listed as a loss, and the $55 isn't counted until its box ships");
await pg.evaluate(()=>{ $("orderInput").value="4311"; loadOrder(); }); await pg.waitForTimeout(1200); await pg.evaluate(()=>shipOpen({id:"se-3",status:"pending",packages:[]})); await pg.waitForTimeout(800);
const t=await pg.locator("#shipView").innerText(); ok(/paid \$55\.00 for all 3 boxes/.test(t),"Pack screen text: "+(t.match(/[^\n]*paid[^\n]*/)||[""])[0]);
await b.close(); ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
