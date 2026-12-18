// Team: "dates I can work" requests + 30-day color-coded calendar
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.argv[2]||"/mnt/project-files/pack-station/_worker.js")).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
globalThis.fetch=async(u)=>{ u=String(u); const J=o=>new Response(JSON.stringify(o)); if(u.includes("squarespace.com")) return J({result:[],inventory:[],products:[],pagination:{hasNextPage:false}}); if(u.includes("shipstation")) return J({shipments:[],orders:[],labels:[],total:0,pages:0}); return new Response("{}",{status:404}); };
const errs=[]; let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
async function W(path, body, pin){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env); return [r.status, await r.json()]; }
let st,r;
for(const [n,pin,role] of [["Mary","4444","packer"],["Bob","5555","packer"],["Tia","6666","lead"]]){ [st,r]=await W("/api/x/staff",{action:"add",name:n,role,pin}); }
const ids=Object.fromEntries(r.people.map(p=>[p.name,p.id]));
const today=(await W("/api/x/team"))[1].today; const add=(d,n)=>{ const x=new Date(d+"T12:00:00Z"); x.setUTCDate(x.getUTCDate()+n); return x.toISOString().slice(0,10); };
[st,r]=await W("/api/x/team/req",{action:"add",from:add(today,1),to:add(today,20),start:"09:00",end:"15:00",days:[1,2,3,4,5],note:"school break"},"4444"); ok(st===200&&r.team.reqs.length===1&&r.team.reqs[0].uid===ids.Mary,"Mary submits a date range");
const mreq=r.team.reqs[0].id;
[st,r]=await W("/api/x/team/req",{action:"add",from:add(today,2),to:add(today,1),start:"09:00",end:"15:00"},"4444"); ok(st===400,"end before start refused");
[st,r]=await W("/api/x/team/req",{action:"add",from:add(today,2),to:add(today,4),start:"15:00",end:"09:00"},"4444"); ok(st===400,"bad hours refused");
[st,r]=await W("/api/x/team/req",{action:"add",from:add(today,-1),to:add(today,2),start:"09:00",end:"15:00"},"4444"); ok(st===400,"range starting in the past refused for packer");
[st,r]=await W("/api/x/team/req",{action:"add",uid:ids.Mary,from:add(today,1),to:add(today,3),start:"09:00",end:"15:00"},"5555"); ok(st===403,"Bob can't submit for Mary");
[st,r]=await W("/api/x/team/req",{action:"del",id:mreq},"5555"); ok(st===403,"Bob can't delete Mary's");
[st,r]=await W("/api/x/team/req",{action:"add",from:today,to:add(today,6),start:"12:00",end:"17:00",shifts:true},"5555"); ok(st===200&&r.changed===7,"Bob submits + puts on schedule: "+r.changed);
[st,r]=await W("/api/x/team/closed",{action:"add",date:add(today,8),name:"Christmas",kind:"closed"},"6666");
[st,r]=await W("/api/x/team/off",{action:"request",uid:ids.Mary,from:add(today,9),to:add(today,9),kind:"vacation"},"6666");
[st,r]=await W("/api/x/team/off",{action:"request",from:add(today,5),to:add(today,5),kind:"personal"},"5555");
[st,r]=await W("/api/x/team/req",{action:"shifts",id:mreq},"6666"); const exp=[...Array(20)].map((_,i)=>add(today,i+1)).filter(d=>{ const w=new Date(d+"T12:00:00Z").getUTCDay(); return w>=1&&w<=5&&d!==add(today,8)&&d!==add(today,9); }).length;
ok(st===200&&r.changed===exp,"lead puts Mary's range on schedule, skipping closed + time off: "+r.changed+"/"+exp);
{ [st,r]=await W("/api/x/team/cfg",{cfg:{open:[1,2,3,4,5]}}); const before=Object.values(r.team.shifts).flat().length;
  [st,r]=await W("/api/x/team/req",{action:"add",from:add(today,21),to:add(today,27),start:"08:00",end:"12:00",shifts:true},"6666"); ok(st===200&&r.changed===5,"weekends skipped when shop closed weekends: "+r.changed);
  [st,r]=await W("/api/x/team/req",{action:"del",id:r.id},"6666"); await W("/api/x/team/cfg",{cfg:{open:[0,1,2,3,4,5,6]}});
  const t0=(await W("/api/x/team"))[1].team; for(const d of Object.keys(t0.shifts)) if(d>=add(today,21)) for(const x of t0.shifts[d]) await W("/api/x/team/shift",{action:"del",date:d,id:x.id},"6666"); }
const b=await chromium.launch();
async function as(pin,vp){ const pg=await b.newPage({viewport:vp||{width:1500,height:950}}); pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url(); if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(p=>{ if(window!==window.top) return; localStorage.setItem("packPin",p); localStorage.setItem("tmSub","cal"); },pin);
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2500); return pg; }
const D=process.env.SHOTS||"/tmp/t39/"; fs.mkdirSync(D,{recursive:true});
let pg=await as("6666"); await pg.click("#nav15 button[data-sec=team]"); await pg.waitForTimeout(1200);
let txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," "));
ok(/30 days/.test(txt)&&/Can work/.test(txt)&&/Christmas/.test(txt)&&/Bob 12p–5p/.test(txt),"30-day calendar with legend + chips");
ok(await pg.$$eval(".tm-md:not(.out)",e=>e.length)===30,"30 day cells");
ok(await pg.$$eval(".tm-md .k-sh",e=>e.length)>5 && await pg.$$eval(".tm-md .k-off",e=>e.length)>=1 && await pg.$$eval(".tm-md .k-offp",e=>e.length)>=1,"colors: scheduled, time off, waiting");
await pg.screenshot({path:D+"cal30-lead.png",fullPage:true});
await pg.click(".tm-md.today"); await pg.waitForTimeout(400); await pg.screenshot({path:D+"day.png"}); txt=await pg.$eval(".mc-modal-open",e=>e.innerText); ok(/Bob/.test(txt),"day popup lists Bob");
await pg.click(".mc-modal-open button:has-text('Close')");
await pg.click("#batchView button:has-text('Week')"); await pg.waitForTimeout(500); ok(await pg.$$eval(".tm-grid",e=>e.length)===1,"week view still there");
await pg.click("#batchView button:has-text('30 days')"); await pg.waitForTimeout(300);
// Bob (packer) submits through the form
pg=await as("5555"); await pg.click("#nav15 button[data-sec=team]"); await pg.waitForTimeout(1200);
await pg.click("#batchView button:has-text('I can work these dates')"); await pg.waitForTimeout(300);
const ins=await pg.$$(".mc-modal-open input[type=date]"); await ins[0].fill(add(today,10)); await ins[1].fill(add(today,15));
const tms=await pg.$$(".mc-modal-open input[type=time]"); await tms[0].fill("07:30"); await tms[1].fill("11:00");
await pg.screenshot({path:D+"form.png"});
await pg.click(".mc-modal-open button:has-text('Submit')"); await pg.waitForTimeout(800);
[st,r]=await W("/api/x/team"); ok(r.team.reqs.some(x=>x.uid===ids.Bob&&x.from===add(today,10)&&x.start==="07:30"),"form saved Bob's range");
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/Bob 7:30a–11a/.test(txt),"shows on calendar");
await pg.click("#batchView button:has-text('My schedule')"); await pg.waitForTimeout(500); txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/Dates I can work/i.test(txt)&&/7:30a – 11a/.test(txt),"listed on My schedule");
await pg.screenshot({path:D+"my-schedule.png",fullPage:true});
pg=await as("4444",{width:390,height:844}); await pg.click("#nav15 button[data-sec=team]"); await pg.waitForTimeout(1200); await pg.screenshot({path:D+"phone-cal.png",fullPage:true});
ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=392),"phone: no sideways scroll");
ok(errs.length===0,"no page errors ("+errs.length+")"); console.log("FAILS",fails); await b.close();
