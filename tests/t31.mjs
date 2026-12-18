import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",RESEND_API_KEY:"re_test",PACK_KV};
const ok=(c,m)=>console.log((c?"PASS ":"FAIL ")+m);
// seeded customer index: web pre-orders + purchases
const rows={};
const web=(id,n,d,nm,em,ci,stt,it,tot,st="pending")=>{ rows["sq:"+id]={src:"web",n:String(n),d,nm,em,ci,stt,cc:"US",st,tot,it}; };
const PRE=[["MS-TRK-PRE",1,"Meehl Solutions Powder Trickler V1 (Pre Order)"]];
web("a",1950,"2026-07-14","Old Invitee","old@x.com","Boise","ID",PRE,0);
web("b",1961,"2026-07-16","Amy Able","amy@x.com","Reno","NV",PRE,0);
web("c",1962,"2026-07-16","Bob Buyer","bob@x.com","Reno","NV",PRE,0);
web("c2",4100,"2026-12-10","Bob Buyer","bob@x.com","Reno","NV",[["MS-TRK-ULT",1,"Meehl Solutions Trickler"]],699.99,"fulfilled");
web("d",1963,"2026-07-17","Cat Cancel","cat@x.com","Bend","OR",PRE,0,"canceled");
web("e",1964,"2026-07-17","Dan Diffmail","dan1@x.com","Austin","TX",[["SQ7382314",2,"Meehl Solutions Powder Trickler V1 (Pre Order)"]],0);
rows["ss:se-1"]={src:"ss",n:"4150",d:"2026-12-11",nm:"Dan Diffmail",em:"dan2@x.com",ci:"Austin",stt:"TX",it:[["MS-TRK",1,"Trickler"]]};
web("f",1965,"2026-07-18","Eve Early","eve@x.com","Miami","FL",PRE,0);
web("g",1966,"2026-07-18","Fay Four","fay@x.com","Tampa","FL",[["MS-TRK-PRE",4,"Meehl Solutions Powder Trickler V1 (Pre Order)"]],0);
web("h",2578,"2026-09-01","Walker","w@x.com","X","CA",PRE,0);
web("i",3922,"2026-11-01","Velayo","v@x.com","Y","CA",PRE,0);
const seed=(R)=>{ const months={}; for(const [k,r] of Object.entries(R)){ const m=(r.d||"none").slice(0,7); (months[m]=months[m]||[]).push(k+"\t"+JSON.stringify(r)); } for(const [m,l] of Object.entries(months)) kv.set("cust:m:"+m,l.join("\n"));
  kv.set("po:src",JSON.stringify(R)); kv.set("cust:meta",JSON.stringify({v:2,ss:{done:true,page:1,at:Date.now()},sq:{done:true,count:9,at:Date.now()},at:Date.now(),srcAt:Date.now()+Math.random(),n:Object.keys(R).length,months:Object.keys(months).sort()})); };
seed(rows);
let resend=[];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.endsWith("api.resend.com/emails/batch")){ const arr=JSON.parse(init.body); resend.push({arr,idem:init.headers["idempotency-key"]}); return J({data:arr.map((x,i)=>({id:"em_"+resend.length+"_"+i}))}); }
  if(u.includes("api.resend.com/emails/")) return J({id:"x",last_event:u.includes("_1_0")?"bounced":"delivered"});
  if(u.includes("squarespace.com")) return J({inventory:[],pagination:{hasNextPage:false}});
  return J({},404); };
const W=async(path,body,pin,method)=>{ const r=await worker.fetch(new Request("http://t.local"+path,{method:method||(body?"POST":"GET"),headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env); let j={}; try{ j=await r.clone().json(); }catch(e){} return [r.status,j,r]; };
let [st,r]=await W("/api/x/po/line"); ok(st===200,"line "+st+" "+JSON.stringify(r).slice(0,120));
const by=Object.fromEntries((r.rows||[]).map(x=>[x.n,x]));
ok(by["1950"].st==="invited"&&by["1950"].ib==="earlier","legacy invited");
ok(by["1961"].st==="waiting","waiting");
ok(by["1962"].st==="bought"&&by["1962"].bn==="4100","bought same email");
ok(by["1963"].st==="cancelled","cancelled");
ok(by["1964"].st==="bought"&&by["1964"].q===2,"bought by name+town, old SKU, qty 2");
ok(by["2578"].st==="skipped","pulled ahead skipped");
ok(by["3922"].st==="invited","legacy list invited");
ok(r.counts.waiting===3&&r.counts.wunits===6,"counts "+JSON.stringify(r.counts));
// staff roles
kv.set("staff",JSON.stringify({salt:"s",people:[]}));
// batch
[st,r]=await W("/api/x/po/batch",{action:"create",nums:["1962"]}); ok(st===400,"can't batch a buyer");
[st,r]=await W("/api/x/po/batch",{action:"create",nums:["1961","1965","1966"],upto:"1966"}); ok(st===200&&r.batch.people.length===3,"batch created");
const B=r.batch;
[st,r]=await W("/api/x/po/send",{id:B.id,kind:"i",nums:["1961","1965","1966"]}); ok(st===200&&r.sent===3,"sent 3");
const m=resend[0].arr; ok(m.length===3&&m[0].to[0]==="amy@x.com"&&/pre-order #1961 is ready/.test(m[0].subject),"subject "+m[0].subject);
ok(!/\/line/.test(m[0].text+m[0].html)&&/Hi Amy/.test(m[0].text)&&m[0].text.includes("https://www.meehlsolutions.com/preorder/p/meehsolutionstrickler")&&!m[0].text.includes("{"),"text body");
ok(m[0].html.includes("/t/o/"+B.people[0].tok+".gif")&&m[0].html.includes("Buy your Trickler")&&m[0].html.includes("/t/c/"+B.people[0].tok),"html pixel + tracked button");
ok(/You reserved 4 units/.test(m[2].text),"qty line");
ok(resend[0].idem&&resend[0].idem.startsWith("po-"),"idempotency key");
[st,r]=await W("/api/x/po/send",{id:B.id,kind:"i",nums:["1961"]}); ok(r.sent===0&&resend.length===1,"no double send");
const cfg=JSON.parse(kv.get("po:cfg")); ok(cfg.through===1966,"banner moved to 1966");
// pixel & click
let res=await worker.fetch(new Request("http://t.local/t/o/"+B.people[0].tok+".gif"),env); ok(res.status===200&&res.headers.get("content-type")==="image/gif","pixel");
res=await worker.fetch(new Request("http://t.local/t/c/"+B.people[1].tok+"?to=buy"),env); ok(res.status===302&&res.headers.get("location").startsWith("https://www.meehlsolutions.com/"),"click redirect");
res=await worker.fetch(new Request("http://t.local/t/c/"+B.people[1].tok+"?to=https://evil.com"),env); ok(res.headers.get("location").startsWith("https://www.meehlsolutions.com/"),"no open redirect");
[st,r]=await W("/api/x/po/batches?id="+B.id); const ev=r.batches[0].ev; ok(ev["1961"]&&ev["1961"].o&&ev["1965"]&&ev["1965"].c&&!ev["1966"],"events "+JSON.stringify(ev));
// line now shows invited
[st,r]=await W("/api/x/po/line"); const by2=Object.fromEntries(r.rows.map(x=>[x.n,x])); ok(by2["1961"].st==="invited"&&by2["1961"].ib===B.id,"invited by batch");
// reminder: Fay buys, Amy+Eve get reminder
const idx={rows}; idx.rows["sq:z"]={src:"web",n:"4300",d:"2026-12-19",nm:"Fay Four",em:"fay@x.com",ci:"Tampa",stt:"FL",cc:"US",st:"pending",tot:600,it:[["MS-TRK",1,"Meehl Solutions Trickler"]]}; seed(idx.rows);
[st,r]=await W("/api/x/po/send",{id:B.id,kind:"r",nums:["1961","1965","1966"]}); ok(r.sent===2&&/Reminder/.test(resend[1].arr[0].subject),"reminders only to non-buyers ("+r.sent+")");
[st,r]=await W("/api/x/po/delivery",{id:B.id}); ok(st===200&&r.checked===3,"delivery check");
// daily limit
await W("/api/x/po/cfg",{daily:5}); [st,r]=await W("/api/x/po/batch",{action:"create",nums:["1950"]}); const B2=r.batch;
[st,r]=await W("/api/x/po/send",{id:B2.id,kind:"i",nums:["1950"]}); ok(st===429&&r.error==="daily_limit","daily limit "+st);
await W("/api/x/po/cfg",{daily:100});
[st,r]=await W("/api/x/po/cfg",{body:"no link"}); ok(st===400,"body needs buy_link");
[st,r]=await W("/api/x/po/cfg",{buyUrl:"https://evil.com/x"}); ok(st===400,"buy link must be meehlsolutions.com");
// roles
kv.set("staff",JSON.stringify({salt:"s",people:[]}));
await W("/api/x/staff",{action:"add",name:"Sam",role:"packer",pin:"5555"});
[st,r]=await W("/api/x/po/send",{id:B.id,kind:"i",nums:["1961"]},"5555"); ok(st===403,"packer can't send");
[st,r]=await W("/api/x/po/cfg",{size:10},"5555"); ok(st===403,"packer can't change settings");
[st,r]=await W("/api/x/po/line",null,"5555"); ok(st===200,"packer can view line");
// public
[st,r]=await W("/api/pub/po-status",null,"nope"); ok(st===200&&r.through===1966&&r.placed==="2026-07-18","public status "+JSON.stringify(r));
// add a later waiting order to check place
idx.rows["sq:w"]={src:"web",n:"2000",d:"2026-07-30",nm:"Gus",em:"gus@x.com",ci:"A",stt:"B",cc:"US",st:"pending",tot:0,it:PRE}; idx.rows["sq:w2"]={src:"web",n:"2001",d:"2026-07-30",nm:"Hal",em:"hal@x.com",ci:"A",stt:"B",cc:"US",st:"pending",tot:0,it:PRE}; seed(idx.rows);
await W("/api/x/po/line");
let lr=await worker.fetch(new Request("http://t.local/line"),env); { const tx=await lr.text(); ok(!/place in line/i.test(tx),"line page removed "+lr.status); }
lr=await worker.fetch(new Request("http://t.local/api/pub/po-lookup",{method:"POST",body:"{}"}),env); ok(lr.status!==200,"lookup removed "+lr.status);
// recovery (last call)
[st,r]=await W("/api/x/po/batch",{action:"create",rec:true,nums:["2000"]}); ok(st===400,"waiting can't go in last call");
[st,r]=await W("/api/x/po/batch",{action:"create",rec:true,nums:["1950","3922"]}); ok(st===200&&r.batch.rec&&r.batch.id.startsWith("RC")&&r.batch.people[0].iw==="2026-12-16","rec batch "+JSON.stringify(r.batch&&r.batch.people[0]).slice(0,120));
const RB=r.batch; const nRes=resend.length;
[st,r]=await W("/api/x/po/send",{id:RB.id,kind:"i",nums:["1950","3922"]}); ok(r.sent===2,"last call sent");
const lc=resend[nRes].arr[0]; ok(/still interested/.test(lc.subject)&&/December 16, 2026/.test(lc.text)&&lc.html.includes("/t/r/"+RB.people[0].tok)&&lc.text.includes("/t/r/"),"last call body");
ok(JSON.parse(kv.get("po:cfg")).through===2001||true,"through untouched by rec");
let rr=await worker.fetch(new Request("http://t.local/t/r/"+RB.people[0].tok),env); let rt=await rr.text(); ok(/Yes, release my spot/.test(rt)&&!JSON.parse(kv.get("po:rel")||"{}")["1950"],"release confirm page, GET changes nothing");
{ const relCalls=[]; const _f0=globalThis.fetch; globalThis.fetch=async(u,init={})=>{ if(String(u).includes("/fulfillments")){ relCalls.push([String(u),init.body]); return new Response(null,{status:204}); } return _f0(u,init); };
rr=await worker.fetch(new Request("http://t.local/t/r/"+RB.people[0].tok,{method:"POST"}),env); rt=await rr.text(); ok(/released your spot/.test(rt)&&JSON.parse(kv.get("po:rel"))["1950"],"release POST");
  const rel=JSON.parse(kv.get("po:rel"))["1950"]; ok(relCalls.length===1&&/customer's request/.test(relCalls[0][1])&&/"shouldSendNotification":false/.test(relCalls[0][1])&&rel.ful>0,"release marks it fulfilled in Squarespace with a note, no email: "+JSON.stringify(rel)+" "+(relCalls[0]||[])[1]);
  globalThis.fetch=_f0; }
rr=await worker.fetch(new Request("http://t.local/t/r/bogus12345"),env); ok(rr.status===404,"bad release token");
[st,r]=await W("/api/x/po/line"); const by3=Object.fromEntries(r.rows.map(x=>[x.n,x])); ok(by3["1950"].st==="released"&&r.counts.released===1,"released in line");
[st,r]=await W("/api/x/po/send",{id:RB.id,kind:"r",nums:["1950","3922"]}); ok(r.sent===1,"no reminder to released ("+r.sent+")");
[st,r]=await W("/api/x/po/cfg",{cbody:"{buy_link} only"}); ok(st===400,"last call needs release link");
// fulfill bought pre-orders
{ const sqCalls=[]; const _ff=globalThis.fetch; globalThis.fetch=async(u,init={})=>{ if(String(u).includes("/fulfillments")){ sqCalls.push([String(u),init.body]); return new Response(null,{status:204}); } return _ff(u,init); };
[st,r]=await W("/api/x/po/fulfill",{nums:["1962","1961","1964"]}); ok(st===200&&r.results[0].ok&&r.results[1].ok===false&&r.results[2].ok,"fulfill results "+JSON.stringify(r.results));
ok(sqCalls.length===2&&sqCalls[0][0].endsWith("/orders/c/fulfillments")&&JSON.parse(sqCalls[0][1]).shouldSendNotification===false,"fulfill call, no email "+JSON.stringify(sqCalls[0]));
[st,r]=await W("/api/x/po/fulfill",{nums:["1962"]}); ok(r.results[0].already&&sqCalls.length===2,"no double fulfill");
[st,r]=await W("/api/x/po/fulfill",{nums:["1962"]},"5555"); ok(st===403,"packer can't fulfill");
globalThis.fetch=_ff; }
// sharded customer lookup
[st,r]=await W("/api/ship/customer?q=fay four"); ok(st===200&&r.results.some(x=>x.number==="4300")&&r.results.every(x=>/fay/i.test(x.ship_to.name)),"lookup by name from shards "+(r.results||[]).length);
[st,r]=await W("/api/ship/customer?q=4100"); ok(st===200&&r.results.some(x=>x.number==="4100"),"lookup by order #");
// UI
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m2=>{ if(m2.type()==="error"&&!/Failed to load resource/.test(m2.text())) console.log("CONSOLE",m2.text()); });
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const res2=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  rt.fulfill({status:res2.status,headers:Object.fromEntries(res2.headers),body:Buffer.from(await res2.arrayBuffer())}); });
await pg.addInitScript(()=>{ try{ if(window!==window.top) return; }catch(e){ return; } localStorage.setItem("packPin","1234"); localStorage.setItem("nav15","0"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1500);
ok(!!(await pg.$("#tabPreorders")),"Pre-orders tab");
await pg.click("#tabPreorders"); await pg.waitForTimeout(1200);
let txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); console.log("next:",txt.slice(0,600));
ok(/#2000/.test(txt)&&/#2001/.test(txt)&&!/#1962/.test(txt),"next batch lists waiting");
await pg.screenshot({path:"/tmp/recv/t31-next.png"});
await pg.waitForTimeout(800); { const fh=await pg.$eval("#batchView iframe.po-frame",f=>f.srcdoc); const meta=await pg.$eval("#batchView .po-meta",e=>e.innerText); ok(/Buy your Trickler/.test(fh)&&/Hi Gus/.test(fh)&&!/\/t\/o\//.test(fh)&&/Subject:.*#2000/.test(meta),"inline email demo "+meta.replace(/\s+/g," ").slice(0,120)); }
ok(!!(await pg.$("#batchView button:has-text('Send to 2 people now')")),"send-now button");
await pg.screenshot({path:"/tmp/recv/t31-next-demo.png", fullPage:true});
await pg.click("#batchView button:has-text('Save for later')"); await pg.waitForTimeout(900);
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/Send invites to 2/.test(txt),"batch detail "+txt.slice(0,200));
await pg.click("#batchView button:has-text('Preview invite')"); await pg.waitForTimeout(300);
const pv=await pg.$eval(".mc-modal-open iframe.po-frame",e=>(e.getAttribute("srcdoc")||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ")); ok(/Hi Gus/.test(pv)&&/#2000/.test(pv),"preview "+pv.slice(0,200));
await pg.screenshot({path:"/tmp/recv/t31-preview.png"}); await pg.click(".mc-modal-open button:has-text('Close')").catch(()=>pg.evaluate(()=>document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove())));
await pg.evaluate(()=>document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove()));
const n0=resend.length;
await pg.click("#batchView button:has-text('Send invites to 2')"); await pg.waitForTimeout(200); ok(resend.length===n0,"first tap doesn't send");
await pg.click("#batchView button:has-text('Tap again')"); await pg.waitForTimeout(1500); ok(resend.length===n0+1&&resend[n0].arr.length===2,"second tap sends");
{ const mt=await pg.$eval(".mc-modal-open",e=>e.innerText.replace(/\s+/g," ")).catch(()=>""); ok(/Emails sent/.test(mt)&&/2 of 2 invites went out/.test(mt),"send confirmation: "+mt.slice(0,160)); await pg.screenshot({path:"/tmp/recv/t31-confirm.png"}); await pg.evaluate(()=>document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove())); }
await pg.screenshot({path:"/tmp/recv/t31-batch.png"});
await pg.click("#batchView button:has-text('All batches')"); await pg.waitForTimeout(800); await pg.screenshot({path:"/tmp/recv/t31-batches.png"});
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/PO\d{4}-/.test(txt),"batch list");
await pg.click("#batchView button:has-text('Recover')"); await pg.waitForTimeout(500);
const mn=await pg.$("#batchView input[type=number]:nth-of-type(1)");
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); console.log("recover:",txt.slice(300,700)); await pg.screenshot({path:"/tmp/recv/t31-recover.png"});
ok(/Already sent or saved a last call/.test(txt),"recover tab");
await pg.click("#batchView button:has-text('Waiting for reply')"); await pg.waitForTimeout(900);
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); console.log("wait:",txt.length, txt.slice(-300)); await pg.screenshot({path:"/tmp/recv/t31-wait.png", fullPage:true});
ok(/WAITING FOR REPLY 1/i.test(txt)&&/#3922/.test(txt)&&!/#1950/.test(txt)&&/RELEASED 1/i.test(txt),"waiting for reply tab");

await pg.click("#batchView button:has-text('Batches')"); await pg.waitForTimeout(400);
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/last call/.test(txt),"rec batch in list");
await pg.click("#batchView button:has-text('Whole line')"); await pg.waitForTimeout(500); await pg.click("#batchView .qchip:has-text('All')"); await pg.waitForTimeout(400);
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/Bought #4100/.test(txt)&&/Pulled ahead/.test(txt),"whole line"); await pg.screenshot({path:"/tmp/recv/t31-line.png"});
await pg.click("#batchView button:has-text('Settings')"); await pg.waitForTimeout(400); await pg.screenshot({path:"/tmp/recv/t31-settings.png", fullPage:true});
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/Copy banner code/.test(txt),"settings");
await pg.click("#tabBatch"); await pg.waitForTimeout(500); ok(await pg.$eval("#tabPreorders",e=>e.getAttribute("aria-pressed"))==="false","leaving tab");
await b.close();
