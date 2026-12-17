import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:900,height:900}, deviceScaleFactor:3});
pg.on("pageerror",e=>console.log("PAGEERR",e.message));
await pg.route("https://cdn.jsdelivr.net/**", r=>{ const u=r.request().url(); r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")}); });
await pg.route("https://fonts.googleapis.com/**", r=>r.fulfill({body:""}));
await pg.route("http://t.local/api/**", r=>r.fulfill({status:200, contentType:"application/json", body:JSON.stringify({ok:true,stock:false})}));
await pg.route("http://t.local/receive", r=>r.fulfill({contentType:"text/html", body:fs.readFileSync("/tmp/recv/receive.html")}));
await pg.addInitScript(()=>localStorage.setItem("packPin","1"));
await pg.goto("http://t.local/receive"); await pg.waitForTimeout(800);
const skus=["MS-PLATEN-CLR","AND-FX123","BER-LRHT-243-109-500","BOT-BRK-MAXI-58-223-TI","RCX-BRK-33-DEADAIR"];
await pg.evaluate(s=>{ const a=document.getElementById("printArea"); a.style.display="flex"; a.style.flexWrap="wrap"; a.style.gap="8px"; a.style.padding="8px"; a.style.background="#ccc";
  document.body.prepend(a); for(const k of s){ const it=resolve(k); a.append(labelEl(it)); } }, skus);
await pg.waitForTimeout(300);
const labs=await pg.$$("#printArea .lab");
for(let i=0;i<labs.length;i++){ await labs[i].screenshot({path:`/tmp/recv/lab${i}.png`}); }
await pg.screenshot({path:"/tmp/recv/labels.png", clip:{x:0,y:0,width:900,height:330}});
// decode each label with ZXing in page (QR + Code128)
for(let i=0;i<labs.length;i++){
  const data=fs.readFileSync(`/tmp/recv/lab${i}.png`).toString("base64");
  const out=await pg.evaluate(async d=>{ const img=new Image(); img.src="data:image/png;base64,"+d; await img.decode();
    const Z=window.ZXing; const res=[];
    for(const f of [Z.BarcodeFormat.QR_CODE, Z.BarcodeFormat.CODE_128]){ const h=new Map(); h.set(Z.DecodeHintType.POSSIBLE_FORMATS,[f]); h.set(Z.DecodeHintType.TRY_HARDER,true);
      try{ const r=await new Z.BrowserMultiFormatReader(h).decodeFromImageElement(img); res.push(r.getText()); }catch(e){ res.push("-"); } }
    return res; }, data);
  console.log(skus[i], out);
}
await b.close();
