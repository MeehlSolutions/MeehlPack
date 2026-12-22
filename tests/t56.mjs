// Phase 36: a box that comes with the product (FX-123) keeps its size and recipes but isn't counted.
// node tests/t56.mjs
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith((o&&o.prefix)||"")).map(name=>({name})),list_complete:true}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const S={shipment_id:"se-101",shipment_number:"7001",shipment_status:"pending",created_at:"2026-12-20T10:00:00Z",ship_to:{name:"Jane Doe",address_line1:"1 Main",city_locality:"Boise",state_province:"ID",postal_code:"83702",country_code:"US"},shipping_paid:{amount:30},items:[{sku:"MS-TRK-FX123",quantity:1,name:"Trickler + FX-123",unit_price:500}],packages:[{weight:{value:240,unit:"ounce"}}]};
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("squarespace.com")) return J({inventory:[],pagination:{hasNextPage:false},result:[],products:[]});
  if(u.endsWith("/shipments/se-101")) return J(S);
  if(u.endsWith("/v2/rates/se-9001")) return J({rate_id:"se-9001",shipment_id:"se-101",shipping_amount:{amount:9}});
  if(u.includes("/labels/rates/se-9001")) return J({label_id:"se-777",tracking_number:"1Z999",shipment_cost:{amount:9},service_code:"ups_ground",carrier_code:"ups"});
  if(u.includes("shipstation")) return J({shipments:[],orders:[],labels:[],total:0,pages:0});
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const W=async(path,body)=>{ const r=await worker.fetch(new Request("http://t.local"+path,body?{method:"POST",headers:{"x-pack-pin":"1234"},body:JSON.stringify(body)}:{headers:{"x-pack-pin":"1234"}}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; };
const cron=async()=>{ const w=[]; await worker.scheduled({cron:"*/2 * * * *"},env,{waitUntil:p=>w.push(p)}); await Promise.allSettled(w); };
const sup=()=>JSON.parse(kv.get("supplies")), row=id=>sup().items.find(x=>x.id===id);
const box=(id,name,count,x={})=>Object.assign({id,name,count,low:10,box:name,perLabel:0,lead:14,unit:"boxes",cost:0},x);
kv.set("supfix1","{}");
kv.set("presets",JSON.stringify([{name:"Trickler Box",l:12,w:12,h:6,tare:0,skus:"MS-TRK"},{name:"FX-123 Box",l:12,w:15,h:10,tare:0,skus:"AND-FX123"},{name:"8x8x6",l:8,w:8,h:6,tare:0,skus:""}]));
kv.set("set:recipes",JSON.stringify({items:[{sku:"MS-TRK-FX123",boxes:[{box:"Trickler Box",oz:80},{box:"FX-123 Box",oz:160}],use:[]}],boxUse:{}}));
kv.set("supplies",JSON.stringify({items:[box("trickler-box","Trickler Box",123),box("fx-123-box","FX-123 Box",0),box("8x8x6","8x8x6",5)],log:[]}));
// ----- server -----
await cron(); ok(row("fx-123-box").nt===true && !row("trickler-box").nt, "FX-123 box is marked not counted once, others aren't");
let [st,r]=await W("/api/ship/buy",{shipment_id:"se-101",rate_id:"se-9001",expected_amount:9,guard_ok:true,boxes:["Trickler Box","FX-123 Box"]});
ok(st===200 && r.ok, "label bought ("+st+" "+(r.message||"")+")");
ok(row("trickler-box").count===122 && row("fx-123-box").count===0 && !sup().log.some(l=>l.id==="fx-123-box"), "the label takes a Trickler box, not an FX-123 box");
ok(r.low.map(x=>x.name).join()==="8x8x6", "FX-123 box isn't in the low list, a really low box still is ("+r.low.map(x=>x.name).join()+")");
[st,r]=await W("/api/supplies",{action:"set",id:"fx-123-box",n:4}); ok(st===400 && /isn't counted/.test(r.message), "a count can't be typed in for it");
[st,r]=await W("/api/x/inv/adjust",{reason:"count",key:"adj-fx-0001",lines:[{kind:"sup",id:"fx-123-box",op:"set",qty:4}]}); ok(st===400 && /isn't counted/.test(r.message), "nor from Inventory");
{ const it=row("fx-123-box"); delete it.nt; [st,r]=await W("/api/supplies",{action:"save",items:[it]}); ok(row("fx-123-box").nt===true && sup().items.length===3, "a save from a page that is still on the old version keeps the mark"); }
[st,r]=await W("/api/supplies",{action:"save",items:[Object.assign(row("fx-123-box"),{nt:false})]}); ok(!row("fx-123-box").nt, "counting can be turned back on");
await cron(); ok(!row("fx-123-box").nt, "and the one-time mark doesn't undo that");
await W("/api/supplies",{action:"save",items:[Object.assign(row("fx-123-box"),{nt:true})]});
await W("/api/supplies",{action:"save",items:[Object.assign({},row("fx-123-box"),{nt:undefined,count:4,count0:0})]}); ok(row("fx-123-box").count===0 && row("fx-123-box").nt, "an old editor page can't change its number");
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
ok(await pg.locator("#warnBadge").innerText()==="⚠ 1", "warning badge counts only the 8x8x6 box");
await pg.evaluate(()=>{ PKG.tab="boxes"; setMode("stock"); renderStock(); }); await pg.waitForTimeout(1200);
const line=n=>pg.locator(".pkg-t .bt-row",{hasText:n}).first();
{ const t=await line("FX-123 Box").innerText(); ok(/Not counted/i.test(t) && /In 1 recipe/.test(t) && !/Received/.test(t), "Boxes list: FX-123 box says Not counted, still in its recipe, no count buttons"); }
ok(/Received/.test(await line("Trickler Box").innerText()), "other boxes keep their count buttons");
{ const t=await pg.locator(".note-box").allInnerTexts(); ok(t.some(x=>/Running low: 8x8x6/.test(x)) && !t.some(x=>/FX-123/.test(x)), "Running low leaves it out"); }
await pg.screenshot({path:"/tmp/t56-list.png"});
await pg.click("button:text-is('Add or edit boxes')"); await pg.waitForTimeout(900);
const cks=pg.locator(".mc-modal-open .pkg-e input[type=checkbox]");
ok(await cks.count()===3 && await cks.nth(0).isChecked() && !(await cks.nth(1).isChecked()), "editor: Count stock is off for FX-123 only");
await pg.screenshot({path:"/tmp/t56-edit.png"});
await cks.nth(2).uncheck(); await pg.click("button:text-is('Save boxes')"); await pg.waitForTimeout(900);
ok(row("8x8x6").nt && row("8x8x6").count===5 && row("fx-123-box").nt && row("trickler-box").count===122 && !row("trickler-box").nt, "unticking another box stops counting it; its number and the other counts stay");
ok(await pg.locator("#warnBadge").count()===0, "the warning badge updates right after saving");
await pg.click("button:text-is('Add or edit boxes')"); await pg.waitForTimeout(900); await cks.nth(2).check(); await pg.click("button:text-is('Save boxes')"); await pg.waitForTimeout(900);
ok(!row("8x8x6").nt && row("8x8x6").count===5, "ticking it again brings the count back");
await pg.click("button:text-is('Packing recipes')").catch(()=>{}); await pg.waitForTimeout(300);
ok(/FX-123 Box/.test(await line("MS-TRK-FX123").innerText()), "the recipe still has the FX-123 box and its weight");
ok(await pg.evaluate(()=>{ RO.data={units:{},days:60}; RO.cfg={lead:21,cover:45}; SUP.log=[{t:Date.now(),id:"fx-123-box",d:-3},{t:Date.now(),id:"8x8x6",d:-3}]; const n=reorderRows().filter(x=>x.supply).map(x=>x.name).join(); return n==="8x8x6 (supply)"; }), "the reorder list leaves it out");
await pg.evaluate(()=>{ setMode("batch"); BT.view="inv"; IV.sec="sup"; IV.f="all"; renderBoard(); }); await pg.waitForTimeout(1500);
{ const t=await pg.locator(".iv-r",{hasText:"FX-123 Box"}).innerText(); ok(/Not counted/i.test(t) && !/Adjust|Start tracking/.test(t), "Inventory: FX-123 box says Not counted, no adjust button");
  ok(await pg.evaluate(()=>ivRows().filter(x=>x.kind==="sup" && (ivIsLow(x)||ivFilterOk(x,"out"))).map(x=>x.name).join())==="8x8x6", "Inventory: not low and not out"); }
await pg.screenshot({path:"/tmp/t56-inv.png"});
await b.close(); ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
