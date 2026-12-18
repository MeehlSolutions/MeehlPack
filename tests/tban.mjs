import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const src=fs.readFileSync("/home/user/meehlpack/src/phase14.src.js","utf8"); const m=src.match(/const snip="(.*?)";\n/s); globalThis.location={origin:"http://h.local"}; const snip=eval('"'+m[1]+'"').replace("\"+location.origin+\"","");
const code=snip.replace("'\"+location.origin+\"","'").replace("<script>","").replace("<\/script>","").replace("<\\/script>","");
const b=await chromium.launch(); const pg=await b.newPage();
await pg.route("**/*",r=>{ const u=r.request().url(); if(u.includes("po-status")) return r.fulfill({contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({through:2011,placed:"2026-07-18",updated:"2026-12-18"})}); if(u==="http://h.local/") return r.fulfill({contentType:"text/html",body:'<div class="mh"><div class="status"><a href="/announcements"><span class="dot"></span><span><b>Pre-orders shipping now</b> through #1960 (placed July 15) · Updated Dec 16 →</span></a></div></div><script>'+code.replace(/https?:\/\/[^']*\/api\/pub/,"http://h.local/api/pub")+'</script>'}); r.fulfill({body:""}); });
await pg.goto("http://h.local/"); await pg.waitForTimeout(500); console.log(await pg.$eval(".status",e=>e.innerText)); await b.close();
