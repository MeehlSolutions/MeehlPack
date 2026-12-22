// Phase 37: a kit added to inventory takes one 8x8x6 off; the kit's label takes none.
// node tests/t57.mjs
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith((o&&o.prefix)||"")).map(name=>({name})),list_complete:true}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const S={shipment_id:"se-101",shipment_number:"7001",shipment_status:"pending",created_at:"2026-12-20T10:00:00Z",ship_to:{name:"Jane Doe",address_line1:"1 Main",city_locality:"Boise",state_province:"ID",postal_code:"83702",country_code:"US"},shipping_paid:{amount:30},items:[{sku:"MS-TRK-FX123",quantity:1,name:"Trickler + FX-123",unit_price:500}],packages:[{weight:{value:240,unit:"ounce"}}]};
const it=(sku,q=1)=>({sku,quantity:q,name:sku,unit_price:100}); const ITEMS={"se-101":[it("MS-KIT-ULT")],"se-102":[it("MS-PLATEN-STD")],"se-103":[it("MS-TRK-STD")],"se-104":[it("MS-KIT-STD")],"se-105":[it("MS-PLATEN-STD")]};
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("squarespace.com")) return J({inventory:[],pagination:{hasNextPage:false},result:[],products:[]});
  const sm=u.match(/\/shipments\/(se-10\d)$/); if(sm) return J(Object.assign({},S,{shipment_id:sm[1],items:ITEMS[sm[1]]}));
  if(u.endsWith("/v2/rates/se-9001")) return J({rate_id:"se-9001",shipping_amount:{amount:9}});
  if(u.includes("/labels/rates/se-9001")) return J({label_id:"se-777",tracking_number:"1Z999",shipment_cost:{amount:9},service_code:"ups_ground",carrier_code:"ups"});
  if(u.includes("shipstation")) return J({shipments:[],orders:[],labels:[],total:0,pages:0});
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const W=async(path,body)=>{ const r=await worker.fetch(new Request("http://t.local"+path,body?{method:"POST",headers:{"x-pack-pin":"1234"},body:JSON.stringify(body)}:{headers:{"x-pack-pin":"1234"}}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; };
const cron=async()=>{ const w=[]; await worker.scheduled({cron:"*/2 * * * *"},env,{waitUntil:p=>w.push(p)}); await Promise.allSettled(w); };
const sup=()=>JSON.parse(kv.get("supplies")), row=id=>sup().items.find(x=>x.id===id);
const box=(id,name,count,x={})=>Object.assign({id,name,count,low:10,box:name,perLabel:0,lead:14,unit:"boxes",cost:0},x);
const n=()=>row("8x8x6").count, kits=k=>(JSON.parse(kv.get("prepack")||"{}").counts||{})[k]||0, logs=()=>JSON.parse(kv.get("invlog")||"[]");
kv.set("supfix1","{}"); kv.set("presets",JSON.stringify([{name:"Trickler Box",l:12,w:12,h:6},{name:"8x8x6",l:8,w:8,h:6}]));
kv.set("set:recipes",JSON.stringify({items:[{sku:"MS-TRK-STD",boxes:[{box:"Trickler Box",oz:80},{box:"Kit / small box",oz:56}],use:[]},{sku:"MS-KIT-ULT",boxes:[{box:"Kit / small box",oz:56}],use:[]}],boxUse:{}}));
kv.set("profiles",JSON.stringify("MS-TRK-STD = Trickler Box @ 80 + Kit / small box @ 56\nMS-KIT-ULT = Kit / small box @ 56"));
kv.set("supplies",JSON.stringify({items:[box("trickler-box","Trickler Box",50),box("8x8x6","8x8x6",100,{cost:0.99})],log:[]}));
kv.set("prepack",JSON.stringify({defs:null,counts:{"MS-PK-STD":5,"MS-PK-ULT":5},log:[],used:{}}));
// ----- recipes -----
await cron(); { const r=JSON.parse(kv.get("set:recipes")); ok(r.items[0].boxes[1].box==="8x8x6" && r.items[0].boxes[1].oz===56 && r.items[1].boxes[0].box==="8x8x6" && !/small box/.test(kv.get("profiles")) && /8x8x6 @ 56/.test(kv.get("profiles")), "kit recipes use the 8x8x6 box, weights unchanged"); }
// ----- labels -----
const buy=async(id,boxes,also)=>{ const [st,r]=await W("/api/ship/buy",{shipment_id:id,rate_id:"se-9001",expected_amount:9,guard_ok:true,boxes,also}); if(st!==200) console.log(st,r); return r; };
await buy("se-101",["8x8x6"]); ok(n()===100, "kit label: no 8x8x6 off");
ok(JSON.parse(kv.get("ana:pkg"))["se-777"]===0.99, "its cost still counts toward the order");
await buy("se-103",["Trickler Box","8x8x6"]); ok(n()===100 && row("trickler-box").count===49, "Trickler + kit label: the Trickler box comes off, the kit's doesn't");
await buy("se-102",["8x8x6"]); ok(n()===99, "any other label with an 8x8x6 still takes one");
await buy("se-105",["8x8x6","8x8x6"],["se-104"]); ok(n()===98, "a kit merged with another order: only the other box comes off ("+n()+")");
// ----- adding kits -----
let c0=n(); let A=(line,reason,key)=>W("/api/x/inv/adjust",{reason,key,lines:[Object.assign({kind:"pp",id:"MS-PK-ULT",sku:"MS-PK-ULT",name:"Ultimate Kit"},line)]});
let [st,r]=await A({op:"inc",qty:10},"received","kit-add-0001"); ok(st===200 && n()===c0-10 && r.entries.length===2 && r.entries[1].id==="8x8x6", "receiving 10 kits takes 10 boxes off");
await A({op:"inc",qty:10},"received","kit-add-0001"); ok(n()===c0-10, "the same save sent twice takes them once");
ok(logs().some(e=>e.kind==="sup" && e.reason==="kit" && e.qty===10), "it's in the history");
c0=n(); await A({op:"set",qty:kits("MS-PK-ULT")+5,box:true},"count","kit-add-0002"); ok(n()===c0-5, "a count that goes up by 5 new kits takes 5");
c0=n(); await A({op:"set",qty:kits("MS-PK-ULT")+3},"count","kit-add-0003"); ok(n()===c0, "a plain count correction takes none");
await A({op:"inc",qty:1},"returned","kit-add-0004"); await A({op:"dec",qty:2},"damaged","kit-add-0005"); await A({op:"set",qty:1,box:true},"count","kit-add-0006"); ok(n()===c0, "returns, removals and counts going down change no boxes");
await W("/api/prepack",{action:"checkin",sku:"MS-PK-STD",n:2}); await W("/api/prepack",{action:"build",sku:"MS-PK-STD",n:3}); ok(n()===c0-5, "Check in and Build on the Stock tab take one box per kit");
await W("/api/prepack",{action:"set",sku:"MS-PK-STD",n:0}); await W("/api/prepack",{action:"set",sku:"MS-PK-STD",n:4,box:true}); ok(n()===c0-9, "Set count there: only when the new-kits box is ticked");
{ const s=sup(); s.items.find(x=>x.id==="8x8x6").nt=true; kv.set("supplies",JSON.stringify(s)); const x=n(); await A({op:"inc",qty:2},"received","kit-add-0007"); ok(n()===x, "if the 8x8x6 isn't counted, nothing changes"); delete s.items.find(x=>x.id==="8x8x6").nt; kv.set("supplies",JSON.stringify(s)); }
// ----- page -----
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const pg=await b.newPage({viewport:{width:1500,height:1000}, deviceScaleFactor:1});
pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(!u.startsWith("http://t.local")) return rt.fulfill({contentType:"application/javascript",body:""});
  const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
  rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(5500);
const inv=async(q,why,go=true)=>{ await pg.evaluate(async()=>{ setMode("batch"); BT.view="inv"; IV.sec="stock"; IV.f="all"; await ivLoad(true); renderBoard(); ivAdjust(ivRows().find(x=>x.id==="MS-PK-ULT"),"set"); }); await pg.waitForTimeout(500);
  await pg.fill("#ivQty",String(q)); if(why) await pg.selectOption("#ivWhy",why); await pg.waitForTimeout(100); };
c0=n(); let k0=kits("MS-PK-ULT"); await inv(k0+4);
ok(await pg.locator(".mc-modal-open .kb37").isChecked() && /take 4 8x8x6 boxes off/.test(await pg.locator(".mc-modal-open").innerText()), "Set shelf count going up shows the box tick, on");
await pg.screenshot({path:"/tmp/t57.png"}); await pg.click(".mc-modal-open button:text-is('Save')"); await pg.waitForTimeout(700); ok(kits("MS-PK-ULT")===k0+4 && n()===c0-4, "saving takes 4 boxes off");
c0=n(); k0=kits("MS-PK-ULT"); await inv(k0+1); await pg.uncheck(".mc-modal-open .kb37"); await pg.click(".mc-modal-open button:text-is('Save')"); await pg.waitForTimeout(700); ok(kits("MS-PK-ULT")===k0+1 && n()===c0, "unticked: kits change, boxes don't");
await inv(0); ok(!(await pg.locator(".mc-modal-open .kb37").isVisible()), "going down: no tick"); await pg.evaluate(()=>document.querySelector(".mc-modal-open").remove());
k0=kits("MS-PK-ULT"); await pg.evaluate(q=>{ IV.count=true; IV.counted={"p:MS-PK-ULT":String(q)}; ivSaveCounts(); },k0+6); await pg.waitForTimeout(400); ok(/take 6 8x8x6 boxes off/.test(await pg.locator(".mc-modal-open").innerText()), "Count mode asks too"); await pg.click(".mc-modal-open button:text-is('Save 1')"); await pg.waitForTimeout(800); ok(kits("MS-PK-ULT")===k0+6 && n()===c0-6, "and saves both");
c0=n(); const ks=kits("MS-PK-STD"); await pg.evaluate(async()=>{ await loadPrepacks(); ppDialog(ppDefs().find(d=>d.sku==="MS-PK-STD"),"set"); }); await pg.waitForTimeout(300); await pg.fill(".mc-modal-open input.qin",String(ks+2)); await pg.click(".mc-modal-open button:text-is('Save')"); await pg.waitForTimeout(800); ok(kits("MS-PK-STD")===ks+2 && n()===c0-2, "Stock tab Set count takes 2 for 2 new kits");
await b.close(); ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
