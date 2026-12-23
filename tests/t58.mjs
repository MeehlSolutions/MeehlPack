// Phase 38: firmware update emails to Trickler owners. node tests/t58.mjs
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright");
const mod=await import(process.cwd()+"/dist/_worker.js?"+Date.now()), worker=mod.default;
const kv=new Map(), PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){ kv.delete(k); }, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith((o&&o.prefix)||"")).map(name=>({name})),list_complete:true}; } };
const doStore=()=>{ const m=new Map(); let al=null; return { async get(k){ return m.has(k)?structuredClone(m.get(k)):undefined; }, async put(k,v){ m.set(k,structuredClone(v)); }, async delete(k){ m.delete(k); }, async list(o){ return new Map([...m].filter(([k])=>k.startsWith(o.prefix)).sort((a,b)=>a[0]<b[0]?-1:1)); }, async getAlarm(){ return al; }, async setAlarm(t){ al=t; }, m }; };
const insts={}, st={}, PRINTQ={ idFromName:n=>n, get:n=>{ insts[n]=insts[n]||new mod.PrintQueue({storage:st[n]=doStore()}); return { fetch:(u,i)=>insts[n].fetch(new Request(u,i)) }; } };
const env={PACK_PIN:"123456",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",RESEND_API_KEY:"r",PACK_KV,PRINTQ};
let now=Date.parse("2026-12-23T18:00:00Z"); const realNow=Date.now; Date.now=()=>now;
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
// ----- customer index -----
const T=[["MS-TRK",1,"Meehl Solutions Trickler"]], PRE=[["MS-TRK-PRE",1,"Meehl Solutions Powder Trickler V1 (Pre Order)"]], rows={};
const ss=(id,n,d,nm,em,it,x={})=>rows["ss:"+id]=Object.assign({src:"ss",sid:id,n:String(n),d,nm,em,ci:"Boise",stt:"ID",cc:"US",st:"label_purchased",it},x), web=(id,n,d,nm,em,it,x={})=>rows["sq:"+id]=Object.assign({src:"web",n:String(n),d,nm,em,ci:"Reno",stt:"NV",cc:"US",st:"fulfilled",tot:600,it},x);
ss("se-1",1001,"2026-07-01","amy able","Amy@x.com",T); ss("se-1b",1050,"2026-08-01","Amy Able","amy@x.com",[["SQ5865384",2,"Meehl Solutions Trickler"]]);
ss("se-2",4300,"2026-12-19","Way Wendy","way@x.com",T); ss("se-3",4200,"2026-12-10","Del Dan","del@x.com",[["MS-TRK-ULT",1,"Meehl Solutions Trickler"]]);
ss("se-4",301,"2026-02-05","Pre Shipped","preship@x.com",PRE); ss("se-5",302,"2026-02-05","Pre Marked","premark@x.com",PRE); ss("se-6",303,"2026-02-05","Pre Released","prerel@x.com",PRE); ss("se-7",304,"2026-02-05","Pre Bought","prebought@x.com",PRE);
ss("se-8",3401,"2026-11-01","Cover Only","cover@x.com",[["MS-TRK-COVER-BLK",1,"Meehl Solutions Trickler Cover – Black"]]); ss("se-9",4001,"2026-12-01","Kit Only","kit@x.com",[["MS-KIT-STD",1,"Meehl Solutions Trickler Standard Kit (Platen Cover)"]]); ss("se-10",3600,"2026-11-13","Kernel Only","kernel@x.com",[["SQ8853900",1,"Vihtavuori \"Kernel Kicker\" Trickler Mod (Free)"]]);
ss("se-11",486,"2026-04-02","Old Invoice","oldinv@x.com",[["69cefe7dae83752252925833",1,"Meehl Solutions Trickler System and Shipping"]]); web("a",99,"2026-01-30","Beta Bob","beta@x.com",[["",1,"Meehl Solutions Trickler Beta Test Unit"]]);
web("b",4310,"2026-12-22","Pending Pat","pend@x.com",T,{st:"pending"}); web("c",512,"2026-04-05","Web Pre","webpre@x.com",PRE,{tot:0}); ss("se-12",1200,"2026-07-05","No Mail","",T); ss("se-13",1201,"2026-07-05","Amy Able","",T); ss("se-14",1300,"2026-07-09","On Hold","hold@x.com",T,{st:"on_hold"});
ss("se-15",1400,"2026-07-10","Web Mail","",T); web("d",1400,"2026-07-10","Web Mail","webmail@x.com",T);
for(let i=0;i<55;i++) ss("se-9"+(100+i),2000+i,"2026-09-"+String(1+i%28).padStart(2,"0"),"Owner"+i+" Lee","owner"+i+"@x.com",T);
const mk=(ms)=>{ const by={}; for(const [k,r] of Object.entries(rows)){ const m=r.d.slice(0,7); (by[m]=by[m]||[]).push(k+"\t"+JSON.stringify(r)); } for(const [m,l] of Object.entries(by)) kv.set("cust:m:"+m,l.join("\n")); kv.set("cust:meta",JSON.stringify({v:2,ss:{done:true,page:1,at:now+9e9,since:"2026-12-01T00:00:00Z"},sq:{done:true,count:9,at:now+9e9,since:"2026-12-01T00:00:00Z"},at:now,srcAt:1,n:90,months:Object.keys(by).sort(),...(ms?{ms}:{})})); }; mk();
kv.set("po:rel",JSON.stringify({303:{t:1}})); kv.set("po:line",JSON.stringify({rows:[{n:"304",st:"bought"},{n:"302",st:"done"}]}));
// ----- outside services -----
let mode="ok", OUT=[], byKey=new Map(), delivered=["se-3"];
globalThis.fetch=async(u,i={})=>{ u=String(u); const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s});
  if(u.includes("resend.com")){ const b=JSON.parse(i.body), key=i.headers["idempotency-key"]||"", L=Array.isArray(b)?b:[b]; if(u.endsWith("/batch")&&byKey.has(key)&&byKey.get(key)!==i.body) return J({name:"invalid_idempotent_request",message:"differs"},409);
    if(mode==="quota") return J({name:"daily_quota_exceeded",message:"You have reached your daily email sending quota."},429); if(mode==="auth") return J({name:"validation_error",message:"The domain is not verified"},403);
    if(mode==="badone" && L.some(x=>x.to[0]==="owner3@x.com")) return J({name:"validation_error",message:"Invalid `to` field"},422);
    const seen=byKey.has(key)&&key; if(!seen){ OUT.push(...L.map(m=>({...m,key}))); if(key) byKey.set(key,i.body); } if(mode==="lost") throw new Error("network"); return J({data:L.map((x,n)=>({id:"em-"+n}))}); }
  if(u.includes("squarespace")) return J({inventory:[],result:[],products:[],pagination:{hasNextPage:false}});
  let m; if((m=u.match(/\/labels\?shipment_id=(se-\w+)/))) return J({labels:m[1]==="se-4"?[{label_id:"L",shipment_id:"se-4"}]:[],pages:1});
  if(u.includes("/labels?")) return J({labels:[{shipment_id:"se-2",tracking_status:"in_transit",status:"completed"},{shipment_id:"se-3",tracking_status:"in_transit",status:"completed"},...delivered.map(s=>({shipment_id:s,tracking_status:"delivered",status:"completed"})),{shipment_id:"se-1",status:"voided",voided:true}],pages:1});
  return J({shipments:[],labels:[],total:0,pages:0}); };
const R=async(path,body,pin="123456",h={},method)=>{ const r=await worker.fetch(new Request("https://meehl.work"+path,{method:method||(body?"POST":"GET"),headers:Object.assign(pin?{"x-pack-pin":pin}:{},{"cf-connecting-ip":"1.1.1.1"},h),body:body?JSON.stringify(body):undefined,redirect:"manual"}),env,{waitUntil(){}}); const t=await r.text(); let j={}; try{ j=JSON.parse(t); }catch(e){} return [r.status,j,r,t]; };
const cron=async()=>{ now+=120000; const w=[]; await worker.scheduled({},env,{waitUntil:p=>w.push(p)}); await Promise.allSettled(w); };
const log=console.log; const quiet=async f=>{ console.log=()=>{}; try{ return await f(); }finally{ console.log=log; } };
for(const [name,role,pin] of [["Tia","packer","1111"],["Mary","lead","2222"]]){ now+=1000; await R("/api/x/staff",{action:"add",name,role,pin}); }
// ----- owners -----
let o; for(let i=0;i<20;i++){ [,o]=await R("/api/x/fw/owners"); if(o.prog.done||o.prog.err) break; } const P=Object.fromEntries((o.rows||[]).map(r=>[r.em,r]));
ok(o.prog.done, "owner list finishes "+JSON.stringify(o.prog));
ok(P["amy@x.com"]&&P["amy@x.com"].st==="own"&&P["amy@x.com"].q===3&&o.rows.filter(r=>r.em==="amy@x.com").length===1, "two orders, one person, 3 units");
ok(P["way@x.com"].st==="way" && P["del@x.com"].st==="own", "in the mail waits, delivered counts");
ok(P["preship@x.com"].st==="own" && P["premark@x.com"].st==="check", "early pre-order: with a label it shipped, without one it's to check");
ok(!P["prerel@x.com"]&&!P["prebought@x.com"]&&!P["webpre@x.com"], "released, bought elsewhere and website-only pre-orders aren't owners");
ok(!P["cover@x.com"]&&!P["kit@x.com"]&&!P["kernel@x.com"]&&!P["pend@x.com"]&&!P["hold@x.com"], "covers, kits, mods and unshipped orders aren't owners");
ok(P["oldinv@x.com"]&&P["beta@x.com"]&&P["webmail@x.com"], "old invoice listing, beta unit, email taken from the website order");
ok(o.noem.length===1&&o.noem[0].n==="1200", "no email: listed once, not when the same person has one");
ok(!JSON.stringify(o).includes("sids"), "no shipment ids sent to the page");
const OWN=o.rows.filter(r=>r.st==="own").length; ok(OWN===61, "owners "+OWN);
// ----- draft -----
let [s,r]=await R("/api/x/fw/state"); const D=Object.assign({},r.def,{ver:"2.2.0",notes:"# New\n- Faster <b>trickle</b>\n# Fixed\n- Drift",warn:"Recalibrate after."});
ok(/do not erase/.test(r.def.steps)&&r.def.links[0].u==="https://www.meehlsolutions.com/fwupdate", "starts from the manual's steps and the updater page");
[s]=await R("/api/x/fw/save",D,"1111"); ok(s===403,"a packer can't write updates"); [s]=await R("/api/x/fw/cfg",{daily:50},"2222"); ok(s===403,"the limit is Admin only");
[s,r]=await R("/api/x/fw/save",Object.assign({},D,{notes:""}),"2222"); const id=r.id; [s,r]=await R("/api/x/fw/send",{id,expect:OWN},"2222"); ok(s===400&&/patch notes/.test(r.message)&&!OUT.length, "no patch notes, no sending");
[s,r]=await R("/api/x/fw/save",Object.assign({id},D,{links:[{t:"x",u:"javascript:alert(1)"}]})); [s,r]=await R("/api/x/fw/send",{id,expect:OWN}); ok(s===400&&/https/.test(r.message), "links must be https");
await R("/api/x/fw/save",Object.assign({id},D)); [s,r]=await R("/api/x/fw/preview",Object.assign({name:"zoe smith"},D)); ok(/Hi Zoe/.test(r.html)&&/&lt;b&gt;trickle/.test(r.html)&&!r.html.includes("/t/f")&&/Recalibrate/.test(r.html)&&r.subject==="Firmware update 2.2.0 for your Meehl Trickler", "preview: name, version, escaped, no tracking");
[s,r]=await R("/api/x/fw/test",Object.assign({to:"me@x.com"},D)); ok(s===200&&OUT.length===1&&OUT[0].to[0]==="me@x.com"&&/^\[Test\]/.test(OUT[0].subject), "test email goes to one address"); OUT=[];
// ----- send -----
[s,r]=await R("/api/x/fw/person",{em:"oldinv@x.com",act:"out"}); [s,r]=await R("/api/x/fw/person",{em:"premark@x.com",nm:"Pre Marked",act:"add"});
[s,r]=await R("/api/x/fw/send",{id,expect:5}); ok(s===409&&r.error==="changed"&&!OUT.length, "a changed list stops the send");
[s,r]=await R("/api/x/fw/send",{id,expect:OWN-1,skip:["beta@x.com"]},"2222"); ok(s===200&&r.queued===60&&OUT.length===25, "send: 60 in line, first 25 out at once ("+r.queued+", "+OUT.length+")");
[s,r]=await R("/api/x/fw/send",{id,expect:0}); ok(s===409, "a second send while sending is refused"); [s]=await R("/api/x/fw/save",Object.assign({id},D)); ok(s===409,"a sent update can't be edited");
mode="lost"; await quiet(cron); ok(OUT.length===50, "answer lost after the emails went out"); mode="ok"; await quiet(cron); ok(OUT.length===50, "nothing else goes out while the answer is unknown");
now+=120000; await quiet(cron); ok(OUT.length===60, "asked again with the same key: no doubles, then the rest"); await quiet(cron);
const tos=OUT.map(x=>x.to[0]); ok(new Set(tos).size===60&&!tos.includes("oldinv@x.com")&&!tos.includes("beta@x.com")&&!tos.includes("way@x.com")&&tos.includes("premark@x.com"), "60 different people; left out, unticked and in-the-mail ones aren't among them");
[s,r]=await R("/api/x/fw/state"); let rel=r.rels[0]; ok(rel.st==="done"&&rel.c.sent===60&&r.today===60, "marked sent "+JSON.stringify(rel.c));
// ----- links in the email -----
const m0=OUT.find(x=>x.to[0]==="amy@x.com"), tok=/\/t\/fc\/([a-f0-9]{32})/.exec(m0.html)[1]; ok(/Hi Amy/.test(m0.html)&&m0.headers["List-Unsubscribe"].includes("/t/fu/"+tok)&&m0.text.includes("https://www.meehlsolutions.com/fwupdate"), "personal email, unsubscribe header, plain text");
let x=await R("/t/fc/"+tok+"?l=1",null,null); ok(x[0]===302&&x[2].headers.get("location")==="https://www.meehlsolutions.com/productinfo", "second link"); x=await R("/t/fc/bad",null,null); ok(x[2].headers.get("location")==="https://www.meehlsolutions.com/fwupdate","unknown token still lands on the updater");
const tk2=/\/t\/fo\/([a-f0-9]{32})/.exec(OUT[1].html)[1]; await R("/t/fo/"+tk2+".gif",null,null); [s,r]=await R("/api/x/fw/state"); ok(r.rels[0].c.c===1&&r.rels[0].c.o===2, "clicks and opens counted");
x=await R("/t/fu/"+tok,null,null); ok(x[0]===200&&/Stop firmware emails\?/.test(x[3])&&!st.firmware.m.has("x:amy@x.com"), "opening the unsubscribe link changes nothing"); x=await R("/t/fu/"+tok,null,null,{},"POST"); ok(/off the list/.test(x[3])&&st.firmware.m.has("x:amy@x.com"), "the button unsubscribes, without signing in");
x=await R("/api/x/fw/people?id="+id); ok(x[1].people.length===60&&!x[3].includes(tok), "people list has no link tokens"); x=await R("/api/x/fw/owners",null,null); ok(x[0]===401||x[0]===403, "owners need a sign-in "+x[0]);
// ----- later owners -----
delivered.push("se-2"); now+=1900000; for(let i=0;i<5;i++){ [,o]=await R("/api/x/fw/owners"); if(o.prog.done) break; } ok(o.rows.find(q=>q.em==="way@x.com").st==="own", "delivered now"); OUT=[];
[s,r]=await R("/api/x/fw/send",{id,expect:2,skip:["beta@x.com"]}); ok(s===409,"count includes the unticked"); [s,r]=await R("/api/x/fw/send",{id,expect:1,skip:["beta@x.com"]}); ok(s===200&&OUT.length===1&&OUT[0].to[0]==="way@x.com", "new owner only");
rows["ss:se-77"]=Object.assign({},rows["ss:se-1"],{sid:"se-77",n:"4400",em:"new@x.com",nm:"New Ned"}); mk({"2026-07":now}); [,o]=await R("/api/x/fw/owners"); ok(o.rows.some(q=>q.em==="new@x.com"), "a changed month is read again");
// ----- limits and trouble -----
kv.set("po:batches","[]"); await R("/api/x/fw/cfg",{daily:70}); const nw=async v=>{ [,r]=await R("/api/x/fw/save",Object.assign({},D,{ver:v})); return r.id; }; const n2=await nw("2.3.0"); OUT=[];
const cnt=async rid=>{ const S=(await R("/api/x/fw/state"))[1], have=(await R("/api/x/fw/people?id="+rid))[1].people.map(p=>p.em); const out=new Set(S.out.map(q=>q.em)); return new Set([...o.rows.filter(q=>q.st==="own"),...S.inc].map(q=>q.em).filter(e=>!out.has(e)&&!have.includes(e))).size; };
await quiet(cron); const N=await cnt(n2); [s,r]=await R("/api/x/fw/send",{id:n2,expect:N}); await quiet(cron); ok(s===200&&OUT.length===9, "daily limit 70: 61 went out before, 9 now ("+OUT.length+")"); await quiet(cron); ok(OUT.length===9,"then it waits");
now+=86400000; kv.set("po:day:2026-12-24",JSON.stringify({n:60})); await quiet(cron); ok(OUT.length===49, "next day carries on by itself, sharing 100 with 60 pre-order emails ("+OUT.length+")");
now+=86400000; mode="quota"; await quiet(cron); [,r]=await R("/api/x/fw/state"); ok(r.hold&&r.rels[0].st==="sending"&&r.rels[0].c.sent===49&&r.today===0, "the email service's own limit: waits for tomorrow, no one marked sent"); mode="ok"; await quiet(cron); ok(OUT.length===49,"holds today");
now+=86400000; await quiet(cron); await quiet(cron); [,r]=await R("/api/x/fw/state"); ok(OUT.length===N&&new Set(OUT.map(q=>q.to[0])).size===N&&r.rels[0].st==="done", "all "+N+" once each");
now+=86400000; const n3=await nw("2.4.0"); OUT=[]; mode="badone"; [s,r]=await R("/api/x/fw/send",{id:n3,expect:await cnt(n3)}); for(let i=0;i<40;i++) await quiet(cron); [,r]=await R("/api/x/fw/state"); ok(r.rels[0].st==="done"&&r.rels[0].c.fail===1&&OUT.length===N-1&&new Set(OUT.map(q=>q.to[0])).size===N-1, "one bad address: only that one fails "+JSON.stringify(r.rels[0].c));
now+=86400000; const n4=await nw("2.5.0"); OUT=[]; mode="auth"; [s,r]=await R("/api/x/fw/send",{id:n4,expect:await cnt(n4)}); [,r]=await R("/api/x/fw/state"); ok(r.rels[0].st==="paused"&&/not verified/.test(r.rels[0].err)&&r.rels[0].c.wait===N, "refused by the service: paused with the reason, all still in line"); mode="lost"; await R("/api/x/fw/resume",{id:n4}); await quiet(cron); ok(OUT.length===25,"resumed, answer lost");
now+=24*3600000; mode="ok"; await R("/api/x/fw/pause",{id:n4}); await quiet(cron); ok(OUT.length===25,"paused: nothing goes out"); await R("/api/x/fw/resume",{id:n4}); await quiet(cron); [,r]=await R("/api/x/fw/state"); ok(r.rels[0].c.unsure===25&&OUT.length===N&&new Set(OUT.map(q=>q.to[0])).size===N, "no answer for a day: marked not sure, never sent twice "+JSON.stringify(r.rels[0].c)+" "+OUT.length);
{ const [,k]=await R("/api/x/aikeys",{action:"add",name:"Claude",mode:"act"}); const H={authorization:"Bearer "+k.key}; [s]=await R("/api/x/fw/owners",null,null,H); const [s2]=await R("/api/x/fw/send",{id:n4,expect:1},null,H); ok(s===200&&s2===403, "Claude can look, can't send"); }
// ----- the page -----
const b=await chromium.launch(), ctx=await b.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:2}), pg=await ctx.newPage(); pg.on("pageerror",e=>{ fails++; log("PAGEERR",e.message); });
const shots=process.env.SHOTS; const shot=async(n,p=pg)=>{ if(shots) await p.screenshot({path:shots+"/"+n+".png",fullPage:true}); };
const wire=async p=>{ await p.route("**/*",async rt=>{ const q=rt.request(),u=q.url(); if(!u.startsWith("https://meehl.work")) return rt.fulfill({body:""}); const a=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env,{waitUntil(){}}); rt.fulfill({status:a.status,headers:Object.fromEntries(a.headers),body:Buffer.from(await a.arrayBuffer())}); }); await p.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","123456"); localStorage.setItem("mcCfg",JSON.stringify({who:"Patrick"})); }); };
const {headers}={headers:(await R("/login",{pin:"123456"}))[2].headers}; const ck=/mps=([^;]+)/.exec(headers.get("set-cookie")||""); if(ck) await ctx.addCookies([{name:"mps",value:ck[1],url:"https://meehl.work"}]);
pg.setDefaultTimeout(8000); await wire(pg); await pg.goto("https://meehl.work/"); await pg.waitForSelector("#nav15"); await pg.click('#nav15 [data-sec=cust]'); await pg.click('#nav15sub [data-for=tabFw]'); await pg.waitForSelector(".x-fw"); await pg.waitForFunction(()=>!FW.busy);
const txt=()=>pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/2\.5\.0/.test(await txt())&&await pg.getAttribute("#nav15sub [data-for=tabFw]","aria-pressed")==="true", "Firmware tab under Customers lists the updates"); await shot("list");
await pg.click("text=New update"); await pg.fill("#fw-ver","2.6.0"); ok(/USB JTAG/.test(await pg.inputValue("#fw-steps")), "steps are filled in"); await pg.fill("#fw-notes","# New\n- Faster trickle on light charges\n- Ladder test remembers your last step\n# Fixed\n- Screen freeze after a long session"); await pg.fill("#fw-warn","Run Calibrate All after updating.");
await pg.waitForFunction(()=>/2\.6\.0/.test(document.querySelector("iframe.po-frame").srcdoc)&&/Ladder/.test(document.querySelector("iframe.po-frame").srcdoc)); ok(true,"preview follows the typing"); await shot("edit");
await pg.click("text=← All updates"); ok(/Tap again to leave/.test(await txt()), "unsaved work isn't lost by one click"); const n0=OUT.length;
await pg.fill("#fwTo","me@x.com"); await pg.click("text=Send me a test"); await pg.waitForFunction(()=>/Test sent/.test(document.body.innerText)); ok(OUT.length===n0+1,"test from the page");
await pg.click("text=See who gets it"); const f1=pg.locator(".x-fwp input").first(); await f1.uncheck(); await shot("pick"); await pg.click(".mc-modal-open >> text=Close"); const want=+/Send to (\d+) p/.exec(await pg.innerText("#fwSend"))[1]; ok(want===N-1, "one unticked: "+want+" of "+N);
now+=86400000; const n1=OUT.length; await pg.click("#fwSend"); ok(OUT.length===n1&&/Tap again to email/.test(await pg.innerText("#fwSend")), "first tap only asks"); await pg.click("#fwSend"); await pg.waitForFunction(()=>/Still to go/i.test(document.body.innerText)); ok(OUT.length===n1+25, "second tap sends"); await pg.waitForSelector(".x-fwr"); await shot("sending");
for(let i=0;i<3;i++) await quiet(cron); await pg.click("#batchView button:has-text(\"Refresh\")"); await pg.waitForFunction(()=>!FW.busy&&/New owners since then/i.test(document.body.innerText)); ok(/Send to 1 person/.test(await txt()), "the unticked one shows as left to email"); await shot("sent");
await pg.click("text=← All updates"); await pg.click("#batchView >> text=Owners"); ok(/Gets updates/.test(await txt())&&/Opted out 2/.test(await txt()), "owners"); await shot("owners"); await pg.click(".qchip >> text=No email"); ok(/No Mail/.test(await txt()),"no-email list");
await pg.click('#nav15sub [data-for=tabPreorders]'); await pg.waitForTimeout(300); ok(await pg.getAttribute("#tabFw","aria-pressed")==="false"&&/pre-orders/i.test(await txt()), "leaves the tab"); await pg.click('#nav15 [data-sec=inv]'); await pg.waitForTimeout(300); await pg.click('#nav15 [data-sec=cust]'); await pg.click('#nav15sub [data-for=tabFw]'); await pg.waitForTimeout(300); ok(/Firmware updates/.test(await txt()),"and comes back");
{ const p=await ctx.newPage(); p.on("pageerror",e=>{ fails++; log("PAGEERR",e.message); }); await p.setViewportSize({width:390,height:844}); await wire(p); await p.goto("https://meehl.work/"); await p.waitForSelector("#nav15"); await p.click('#nav15 [data-sec=cust]'); await p.click('#nav15sub [data-for=tabFw]'); await p.waitForFunction(()=>typeof FW!=="undefined"&&FW.o&&!FW.busy); await p.click("text=New update"); await p.waitForTimeout(500); const w=await p.evaluate(()=>document.documentElement.scrollWidth); ok(w<=391,"phone: no sideways scrolling ("+w+")"); await shot("phone",p); }
await b.close(); console.log(fails?fails+" FAILED":"ALL PASS"); process.exit(fails?1:0);
