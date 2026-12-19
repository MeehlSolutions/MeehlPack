// Phase 22: Profit & loss from Squarespace orders, intl shipping invoices, real card fees, calculator.
// node tests/t43.mjs   (screens to /tmp/t43)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
kv.set("costs",JSON.stringify({items:{"MS-TRK":200,"MS-TRK-HOPPER":10,"ALP-BRASS-6DASHER-OF":0.4},fee:{pct:2.9,fixed:.3}}));
const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const T0=today+"T18:00:00.000Z";
const M=v=>({currency:"USD",value:String(v)});
const ord=(id,n,o)=>Object.assign({id,orderNumber:n,createdOn:T0,modifiedOn:T0,customerEmail:n+"@x.com",fulfillmentStatus:"FULFILLED",testmode:false,subtotal:M(0),shippingTotal:M(0),discountTotal:M(0),taxTotal:M(0),refundedTotal:M(0),grandTotal:M(0),
  shippingAddress:{firstName:"Cust",lastName:n,countryCode:"US"},lineItems:[],discountLines:[]},o);
const li=(sku,q,p,t,nm)=>({sku,quantity:q,unitPricePaid:M(p),lineItemType:t||"PHYSICAL_PRODUCT",productName:nm||sku});
const ORDERS=[
  ord("a1","5001",{subtotal:M(499),shippingTotal:M(10.5),taxTotal:M(30),grandTotal:M(539.5),lineItems:[li("MS-TRK",1,499)]}),
  ord("a2","5002",{subtotal:M(499),grandTotal:M(499),shippingAddress:{firstName:"Kris",lastName:"Talar",countryCode:"PL"},lineItems:[li("MS-TRK",1,499)]}),
  ord("a3","5003",{subtotal:M(120),grandTotal:M(120),fulfillmentStatus:"PENDING",shippingAddress:null,billingAddress:{firstName:"Kris",lastName:"Talar",countryCode:"PL"},lineItems:[li(null,1,120,"SERVICE","International Shipping - Order #5002 (1 packages)")]}),
  ord("a4","5004",{subtotal:M(45),shippingTotal:M(10.5),refundedTotal:M(55.5),grandTotal:M(55.5),fulfillmentStatus:"CANCELED",lineItems:[li("MS-TRK-HOPPER",1,45)]}),
  ord("a5","5005",{fulfillmentStatus:"PENDING",lineItems:[li("MS-TRK-PRE",1,0)]}),
  ord("a6","5006",{subtotal:M(90),shippingTotal:M(10.5),refundedTotal:M(10.5),grandTotal:M(100.5),discountTotal:M(0),lineItems:[li("MS-TRK-HOPPER",2,45)]}),
  ord("a7","5007",{subtotal:M(100),grandTotal:M(100),testmode:true,lineItems:[li("MS-TRK-HOPPER",2,50)]}),
  ord("a8","5008",{subtotal:M(80),grandTotal:M(80),lineItems:[li("MYSTERY-1",1,80)]})];
const TX=[{id:"t1",salesOrderId:"a1",total:M(539.5),totalNetPayment:M(525.85),payments:[{amount:M(539.5),refundedAmount:M(0),processingFees:[{amount:M(13.65),netAmount:M(13.65)}]}]},
  {id:"t3",salesOrderId:"a3",total:M(120),totalNetPayment:M(114.9),payments:[{amount:M(120),refundedAmount:M(0)}]},
  {id:"t4",salesOrderId:"a4",total:M(55.5),totalNetPayment:M(-1.69),payments:[{amount:M(55.5),refundedAmount:M(55.5),processingFees:[{amount:M(1.69),netAmount:M(1.69)}]}]}];
const lab=(id,sid,c,o)=>Object.assign({label_id:id,shipment_id:sid,created_at:T0,ship_date:T0,status:"completed",carrier_code:"usps",service_code:"usps_ground_advantage",shipment_cost:{amount:c},insurance_cost:{amount:0},voided:false,is_return_label:false,tracking_number:"T"+id},o);
const LABELS=[lab("l1","se-1",12),lab("l2","se-2",95,{carrier_code:"fedex",service_code:"fedex_international_connect_plus"}),lab("l3","se-3",20),lab("l4","se-4",15),lab("l5","se-1",8,{is_return_label:true}),lab("l6","se-6",9),lab("l7","se-6",30,{voided:true})];
const sh=(id,n,o)=>Object.assign({shipment_id:id,shipment_number:n,created_at:T0,modified_at:T0,shipment_status:"label_purchased",ship_to:{name:"Ship "+n,country_code:"US"},items:[],amount_paid:{amount:0},shipping_paid:{amount:0},tax_paid:{amount:0}},o);
const SHIPS=[sh("se-1","5001",{items:[{sku:"MS-TRK",quantity:1,unit_price:499}],shipping_paid:{amount:10.5},amount_paid:{amount:539.5}}),sh("se-2","5002",{ship_to:{name:"Kris Talar",country_code:"PL"},items:[{sku:"MS-TRK",quantity:1,unit_price:499}]}),
  sh("se-3","MANUAL-FOX-DASHER-OF",{items:[{sku:"ALP-BRASS-6DASHER-OF",quantity:500,unit_price:0.93}],amount_paid:{amount:465},shipping_paid:{amount:0}}),sh("se-4","W123",{items:[{sku:"MS-TRK-HOPPER",quantity:1,unit_price:0}]}),sh("se-6","5006",{items:[{sku:"MS-TRK-HOPPER",quantity:2,unit_price:45}]})];
let sqCalls=0;
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("squarespace.com/1.0/commerce/orders")){ sqCalls++; const page=u.includes("cursor=p2")?2:1; if(u.includes("modifiedAfter")) return J({result:[],pagination:{hasNextPage:false}});
    return page===1?J({result:ORDERS.slice(0,4),pagination:{hasNextPage:true,nextPageCursor:"p2"}}):J({result:ORDERS.slice(4),pagination:{hasNextPage:false}}); }
  if(u.includes("squarespace.com/1.0/commerce/transactions")) return J({documents:u.includes("modifiedAfter")?[]:TX,pagination:{hasNextPage:false}});
  if(u.includes("squarespace.com")) return J({inventory:[],pagination:{hasNextPage:false},result:[],products:[]});
  if(u.includes("shipstation")){
    if(u.includes("/labels?")) return J({labels:LABELS,pages:1});
    if(u.includes("/track")) return J({status_code:"DE",actual_delivery_date:today});
    if(u.includes("/shipments?")) return J({shipments:u.includes("pending")||u.includes("awaiting")?[]:SHIPS,pages:1,total:SHIPS.length});
    return J({shipments:[],orders:[],labels:[],total:0,pages:0}); }
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
// server: sync + data
const call=async(path,body,pin)=>{ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return {status:r.status, j:await r.json().catch(()=>null)}; };
let s1=await call("/api/x/pl/step"); ok(s1.status===200 && s1.j.orders.done && s1.j.orders.n===8 && s1.j.tx.done,"sync copies all orders (2 pages) and transactions: "+JSON.stringify(s1.j));
await call("/api/ship/anastep"); await call("/api/ship/anastep");
const d=(await call("/api/x/pl?from="+today+"&to="+today)).j;
ok(d.orders.length===6,"test-mode order and invoice left out of orders: "+d.orders.length);
ok(d.inv.length===1 && d.inv[0].intl==="5002","intl invoice matched to #5002");
ok(d.tx.a1 && d.tx.a1[1]===13.65 && d.tx.a3[1]===5.1 && d.tx.a4[1]===1.69,"real fees read (fees list, and paid-minus-net fallback): "+JSON.stringify(d.tx));
ok(d.labels.length===7,"labels for in-range orders + manual + warranty: "+d.labels.length);
// staff can't read it
kv.set("staff",JSON.stringify({salt:"x",people:[]}));
// overhead: QuickBooks starting list until saved
const seed=(await call("/api/x/pl/opex")).j; ok(seed.items && seed.items.length===10 && !seed.items.some(x=>/research/i.test(x.name)),"starting overhead list, no R&D");
const keep=await call("/api/x/pl/opex",{items:[{name:"Only months",amt:0,per:"month",by:{"2025-10":50}}]}); ok(keep.j.opex.items.length===1 && keep.j.opex.items[0].by["2025-10"]===50,"a cost with only monthly amounts is kept");
const ox=await call("/api/x/pl/opex",{items:[{name:"Payroll",amt:3100,per:"month"},{name:"SHOT booth",amt:500,per:"once",date:today},{name:"",amt:5}],venmo:{pct:0,fixed:0}});
ok(ox.j.ok && ox.j.opex.items.length===2,"overhead saved, blanks dropped");
const bs=(await call("/api/x/pl/buys")).j; ok(bs.items.length===186,"dealer invoices from email are the starting list: "+bs.items.length);
const bsv=await call("/api/x/pl/buys",{items:[{v:"CE Products",d:today,n:"1",a:1000,c:"USD",u:1000,s:"paid",k:"stock"},{v:"Uline",d:today,n:"2",a:50,c:"USD",u:50,s:"open",k:"packaging"},{v:"A3X",d:today,n:"3",a:900,c:"EUR",s:"open",k:"stock"},{v:"Uline",d:today,n:"4",a:300,c:"USD",u:300,s:"paid",k:"other"},{v:"",d:today,a:5}]});
ok(bsv.j.ok && bsv.j.buys.items.length===4,"dealer invoices saved, blank vendor dropped");
// UI
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const pg=await b.newPage({viewport:{width:1500,height:1100}, deviceScaleFactor:1});
pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
  rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(2500);
await pg.evaluate(()=>$("tabAnalytics").click()); await pg.waitForTimeout(2500);
const D="/tmp/t43/"; fs.mkdirSync(D,{recursive:true});
ok(await pg.locator(".pl-views").count()===1,"view bar shown");
ok(/Profit & loss/.test(await pg.locator("#batchView").innerText()),"P&L is the default view");
const R=await pg.evaluate(()=>{ const R=plCompute(PL.data); const f=x=>Math.round(x*100)/100; const by={}; R.rows.forEach(o=>by[o.n]=o); return {T:Object.fromEntries(Object.entries(R.T).map(([k,v])=>[k,typeof v==="number"?f(v):v])), by:Object.fromEntries(Object.entries(by).map(([k,o])=>[k,{rev:f(o.rev),cogs:f(o.cogs),fee:f(o.fee),post:f(o.post),ret:f(o.ret),profit:f(o.profit),kind:o.kind,invShip:o.invShip,feeAct:o.feeAct}])), miss:R.missing, eff:R.S.effPct}; });
console.log(JSON.stringify(R.by)); console.log(JSON.stringify(R.T));
const o1=R.by["5001"]; ok(o1.rev===509.5 && o1.cogs===200 && o1.fee===13.65 && o1.post===12 && o1.ret===8 && o1.profit===275.85,"#5001: sales without tax, real fee, label + return label: "+JSON.stringify(o1));
const o2=R.by["5002"]; ok(o2.invShip===120 && o2.rev===619 && o2.post===95 && Math.abs(o2.fee-(499*.029+.3+5.1))<0.02,"#5002 intl: invoice income + its fee + intl label: "+JSON.stringify(o2));
ok(!R.by["5003"],"invoice is not its own row");
const o4=R.by["5004"]; ok(o4.rev===0 && o4.cogs===0 && o4.fee===1.69,"#5004 canceled + refunded: no sales, no cost, fee kept: "+JSON.stringify(o4));
const o6=R.by["5006"]; ok(o6.rev===90 && o6.cogs===20 && o6.post===9,"#5006 partial shipping refund, voided label ignored: "+JSON.stringify(o6));
ok(R.by["MANUAL-FOX-DASHER-OF"] && R.by["MANUAL-FOX-DASHER-OF"].kind==="off" && R.by["MANUAL-FOX-DASHER-OF"].rev===465 && R.by["MANUAL-FOX-DASHER-OF"].cogs===200,"manual Venmo order counted as off-site sale");
ok(R.by["W123"] && R.by["W123"].kind==="wty" && R.T.wtyCost===10 && R.T.wtyPost===15,"warranty: parts + label as a cost");
ok(R.miss.some(([s])=>s==="MYSTERY-1"),"missing cost flagged");
ok(R.T.tax===30,"sales tax kept apart: "+R.T.tax);
ok(await pg.evaluate(()=>{ const o=plOpex([{name:"x",amt:100,per:"month",by:{"2025-10":50}},{name:"y",amt:10,per:"month",by:{"2025-11":30},below:1}],"2025-09-01","2025-12-31"); return Math.abs(o.total-(50+100+100))<0.01 && Math.abs(o.below-(30+10))<0.01; }),"monthly real amounts, typical amount after, nothing before; kept-apart total");
const B=await pg.evaluate(()=>{ const R=plCompute(PL.data); return R.T.buys; }); ok(B.stock===1000 && B.packaging===50 && B.open===50 && B.noUsd===1 && B.other===300,"invoices in range summed, EUR without USD flagged: "+JSON.stringify({s:B.stock,p:B.packaging,o:B.open,n:B.noUsd}));
const inv=await pg.evaluate(()=>{ PL.cogs="inv"; const R=plCompute(PL.data); PL.cogs="sold"; return {c:R.T.cogs, pk:R.T.pkg, sold:R.T.cogsSold, ox:R.OX.rows.some(x=>/Equipment/.test(x.name))}; }); ok(inv.c===1000 && inv.pk===50 && inv.sold===620 && inv.ox,"invoice mode: product cost = stock + parts invoices, packaging from invoices, equipment in overhead");
const exp=R.T.netSales-R.T.cogs-R.T.selling-R.T.opex; ok(Math.abs(exp-R.T.net)<0.02 && R.T.opex>500,"net = sales − cost − selling − overhead, overhead includes one-off + prorated payroll ("+R.T.opex+")");
await pg.screenshot({path:D+"stmt.png", fullPage:true});
for(const t of ["Orders","Products","Months","Shipping result","Dealer invoices","Overhead"]){ await pg.locator(".g-subs:not(.pl-views) button",{hasText:new RegExp("^"+t+"$")}).click(); await pg.waitForTimeout(300); await pg.screenshot({path:D+t.split(" ")[0].toLowerCase()+".png", fullPage:true}); }
ok(await pg.locator(".pl-x .bt-row").count()===3,"overhead editor lists 2 costs");
await pg.locator(".pl-views button",{hasText:"Profit calculator"}).click(); await pg.waitForTimeout(500);
await pg.fill('input[list="pcSkus"]',"MS-TRK"); await pg.locator("button",{hasText:"Fill from history"}).click(); await pg.waitForTimeout(300);
const calc=await pg.evaluate(()=>({price:PC.price, cost:PC.cost, ship:PC.ship, label:PC.label, txt:document.querySelector("#batchView .eod-tiles").innerText}));
console.log(JSON.stringify(calc));
ok(calc.price==499 && calc.cost==200 && calc.ship==10.5 && calc.label==12,"calculator fills price, cost, shipping and label from history");
ok(/Break-even/i.test(calc.txt) && /Profit/i.test(calc.txt),"calculator shows profit and break-even");
await pg.screenshot({path:D+"calc.png", fullPage:true});
await pg.locator(".pl-views button",{hasText:"Shipping"}).click(); await pg.waitForTimeout(800);
ok(/Shipping analytics/.test(await pg.locator("#batchView").innerText()),"old Shipping view still there");
await b.close();
ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
