import fs from 'fs'; import {chromium} from 'playwright';
const s=fs.readFileSync('/home/user/meehlpack/tools/server14.js','utf8').split('\n');
const pick=(re)=>{const i=s.findIndex(l=>re.test(l));return i;};
const a=pick(/^const PO_DEF/), b=pick(/^const PO_GIF/);
const src=s.slice(a,b).join('\n')+'\n'+s.filter(l=>/^const poEsc|^function poDateTxt|^function poFirst/.test(l)).join('\n')+'\n'+(()=>{const i=pick(/^function poMail/);let j=i;while(!/^}/.test(s[j]))j++;return s.slice(i,j+1).join('\n')})()+'\nreturn {PO_DEF,poMail};';
const {PO_DEF,poMail}=new Function(src)();
const p={n:2004,nm:"Amy Lee",d:"2025-11-03",q:1};
const out={i:poMail(PO_DEF,"i",p,"https://meehl.work","tok12345",false),c:poMail(PO_DEF,"i",p,"https://meehl.work","tok12345",true)};
const br=await chromium.launch();
for(const [k,m] of Object.entries(out)){ for(const [w,nm] of [[680,'desktop'],[390,'phone']]){
 const pg=await br.newPage({viewport:{width:w,height:800},deviceScaleFactor:2}); await pg.setContent(m.html,{waitUntil:'networkidle'}).catch(()=>{});
 await pg.waitForTimeout(1500); await pg.screenshot({path:`/tmp/em/${k}-${nm}.png`,fullPage:true}); await pg.close();}}
await br.close(); console.log(out.i.subject, out.c.subject);
