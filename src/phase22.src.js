/* ---------- Phase 22 (Dec 19): Profit & loss ----------
   Analytics gets three views: Profit & loss (new, Admins), Shipping (the old view) and Calculator.
   P&L is built from Squarespace orders (the station keeps its own copy, KV sal:m:*), on an ORDER basis:
   everything that belongs to the orders placed in the range counts in that range, even when it happens later:
     - product sales, discounts, shipping charged, refunds (sales tax shown apart, not income)
     - international shipping invoices ("International Shipping - Order #NNNN") are matched to their order
     - card fees are the real Squarespace Payments fees (Transactions API), estimated only when missing
     - product cost from Product costs (KV costs); canceled / fully refunded orders count no product cost
     - postage + packaging of every label bought for the order; return labels charged to their order
   Labels for no website order (Venmo/manual orders, warranty and reships, other) are added on their label date.
   Overhead (monthly / yearly / one-off costs) comes off last, spread by days over the range. */
const PL={cogs:store.get("plCogs")||"sold", btab:"list", bq:"", range:store.get("plRange")||"month", cf:store.get("plFrom")||"", ct:store.get("plTo")||"", data:null, key:"", loading:false, err:"", stepping:false, tab:"stmt", sort:"profit"};
AN.view=store.get("anView")||"pl";
const plOK=()=>!!(ME.owner || ME.role==="admin");
function plRange(){ const t=new Date(), y=t.getFullYear();
  if(PL.range==="custom" && PL.cf && PL.ct) return PL.cf<=PL.ct?[PL.cf,PL.ct]:[PL.ct,PL.cf];
  if(PL.range==="lastyear") return [(y-1)+"-01-01",(y-1)+"-12-31"];
  if(PL.range==="lastq"){ const q=Math.floor(t.getMonth()/3); const a=new Date(y,(q-1)*3,1), b=new Date(y,q*3,0); return [anYmd(a),anYmd(b)]; }
  return anRange(PL.range==="custom"?"month":PL.range); }
const plR2=x=>Math.round((+x||0)*100)/100;
const sgn=v=>(v<-0.004?"−":"")+money2(Math.abs(v));
async function plLoad(force){
  const [f,t]=plRange(); const key=f+"|"+t; if(!force && PL.key===key && PL.data) return;
  PL.loading=true; PL.err=""; if(BT.view==="analytics") renderBoard();
  try{ PL.data=await apiJ("/api/x/pl?from="+f+"&to="+t); PL.key=key; }catch(e){ PL.err=errMsg(e); }
  PL.loading=false; if(BT.view==="analytics") renderBoard();
  const s=PL.data&&PL.data.state; if((!s || !s.orders.done || !s.tx.done) && !PL.stepping && !PL.err) plCatchUp();
}
async function plCatchUp(){
  PL.stepping=true;
  for(let i=0;i<120 && BT.view==="analytics" && AN.view!=="ship";i++){
    try{ const r=await apiJ("/api/x/pl/step"); if(r.error){ PL.err=r.error; break; }
      const done=r.orders.done && (r.tx.done || r.tx.err);
      if(i%4===3 || done){ PL.key=""; await plLoad(true); }
      if(done) break; }catch(e){ PL.err=errMsg(e); break; }
  }
  PL.stepping=false; if(BT.view==="analytics") renderBoard();
}
// overhead spread over the range by days. it.by = real monthly amounts (from QuickBooks): used for those months,
// it.amt for months after the last one (before the first one the cost didn't exist yet). The current month's real
// amount is "so far", so it's spread over the days gone by, not the whole month.
function plOpex(items, f, t){
  const out={total:0, below:0, rows:[], byM:{}}; const F=new Date(f+"T12:00:00"), T=new Date(t+"T12:00:00");
  const now=new Date(); const curM=anYmd(now).slice(0,7);
  for(const it of items||[]){ let sum=0; const bk=it.by?Object.keys(it.by).sort():[];
    if(it.per==="once"){ if(it.date && it.date>=f && it.date<=t){ sum=it.amt; const mk=it.date.slice(0,7); if(!it.below) out.byM[mk]=(out.byM[mk]||0)+it.amt; } }
    else { for(let d=new Date(F.getFullYear(),F.getMonth(),1,12); d<=T; d=new Date(d.getFullYear(),d.getMonth()+1,1,12)){
        const mk=anYmd(d).slice(0,7); if((it.from && mk<it.from) || (it.to && mk>it.to)) continue;
        const dim=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
        const a=Math.max(F, new Date(d.getFullYear(),d.getMonth(),1,12)), b=Math.min(T, new Date(d.getFullYear(),d.getMonth(),dim,12));
        const days=Math.round((b-a)/86400000)+1; if(days<=0) continue;
        let mon, base=dim;
        if(bk.length && it.by[mk]!=null){ mon=it.by[mk]; if(mk===curM) base=Math.max(1, now.getDate()); }
        else if(bk.length && mk<bk[0]) mon=0;
        else mon=it.per==="year"?it.amt/12:it.amt;
        const v=mon*Math.min(1, days/base); if(!v) continue; sum+=v; if(!it.below) out.byM[mk]=(out.byM[mk]||0)+v; } }
    if(sum){ out.rows.push({name:it.name, cat:it.cat||"", per:it.per, amt:it.amt, v:sum, below:!!it.below, src:it.src||""}); if(it.below) out.below+=sum; else out.total+=sum; } }
  return out;
}
function plCompute(D){
  const fee=(PF.costs&&PF.costs.fee)||{pct:2.9, fixed:.3}; const ven=(D.opex&&D.opex.venmo)||{pct:0,fixed:0};
  const est=(tot,F)=>tot>0?tot*(F.pct||0)/100+(F.fixed||0):0;
  const byN={}; const rows=[]; const prods={}; const missing=new Map();
  const S={resv:0, feeActAmt:0, feeActPaid:0, feeActN:0, feeEstN:0, retPost:0, otherPost:0, otherN:0, orphInv:0};
  const addProd=(sku,nm,q,rev,c,off)=>{ const k=(sku&&resolve(sku))||sku||nm||"?"; const P=prods[k]||(prods[k]={sku:k, nm:sku?skuName(sku,nm):nm, units:0, rev:0, cost:0, known:true}); P.units+=q; P.rev+=rev; if(off) return; if(c==null) P.known=false; else P.cost+=c*q; };
  const blank=(o)=>Object.assign({prod:0, disc:0, ship:0, svc:0, feeLine:0, ref:0, invShip:0, tax:0, cogs:0, known:true, fee:0, feeAct:false, post:0, pkg:0, labs:0, ret:0, invs:[], kind:"web"}, o);
  for(const r of D.orders||[]){
    const fullRef=r.ref>0 && r.ref>=r.tot-0.01; const off=r.st==="canceled"||fullRef;
    const o=blank({n:r.n, d:r.d, nm:r.nm, em:r.em, cc:r.cc, intl:!!(r.cc && r.cc!=="US"), st:r.st, disc:r.disc, ship:r.ship, codes:r.codes||[], resv:r.tot<=0 && r.sub<=0, off});
    if(o.resv) S.resv++;
    for(const [sku,q,pr,t,nm] of r.L||[]){
      if(t==="SERV"){ if(/fee|surcharge|processing/i.test(nm||"")) o.feeLine+=pr*q; else { o.svc+=pr*q; addProd("",nm||"Invoice item",q,pr*q,null,true); } continue; }
      o.prod+=pr*q; if(pr<=0 && o.resv) continue;
      const c=sku?pfCost(sku):null; const noCost=t==="GIFT"||t==="DIGI";
      addProd(sku,nm,q,pr*q,noCost?0:c,off);
      if(off || noCost) continue;
      if(c==null){ o.known=false; const k=sku||nm; missing.set(k,(missing.get(k)||0)+q); } else o.cogs+=c*q;
    }
    o.ref=fullRef?Math.max(0,r.ref-r.tax):r.ref; o.tax=fullRef?0:r.tax;
    const t=D.tx&&D.tx[r.id]; if(t){ o.fee=t[1]; o.feeAct=true; S.feeActAmt+=t[1]; S.feeActPaid+=t[0]; S.feeActN++; } else if(r.tot>0){ o.fee=est(r.tot,fee); S.feeEstN++; }
    byN[r.n]=o; rows.push(o);
  }
  for(const r of D.inv||[]){ const o=byN[r.intl]; const t=D.tx&&D.tx[r.id]; const f=t?t[1]:est(r.tot,fee); if(t){ S.feeActAmt+=t[1]; S.feeActPaid+=t[0]; S.feeActN++; } else if(r.tot>0) S.feeEstN++;
    const amt=r.sub-r.ref;
    if(o){ o.invShip+=amt; o.fee+=f; o.invs.push(r.n); }
    else { S.orphInv++; rows.push(blank({n:r.n, d:r.d, nm:r.nm, cc:r.cc, intl:true, kind:"inv", invShip:amt, fee:f, note:"Shipping invoice for #"+r.intl+" (order not found)"})); } }
  // labels
  const ships=D.ships||{}; const side={};
  for(const x of D.labels||[]){ if(x.v) continue; const cost=(x.c||0)+(x.ins||0); const sh=ships[x.sid]; const n=sh?String(sh.n||""):""; const o=n?byN[n]:null;
    if(o){ if(x.ret){ o.ret+=cost; } else { o.post+=cost; o.pkg+=x.pk||0; o.labs++; } continue; }
    if(x.ret){ S.retPost+=cost; continue; }
    if(!sh || !n){ S.otherPost+=cost+(x.pk||0); S.otherN++; continue; }
    const kind=/^[RW]/i.test(n)?"wty":(sh.a||0)>0?"off":"free";
    let g=side[n]; if(!g){ g=side[n]=blank({n, d:x.d, nm:sh.nm, cc:sh.cc, intl:!!(sh.cc&&sh.cc!=="US"), kind, sids:new Set()}); rows.push(g); }
    if(x.d<g.d) g.d=x.d; g.post+=cost; g.pkg+=x.pk||0; g.labs++;
    if(!g.sids.has(x.sid)){ g.sids.add(x.sid);
      for(const [sku,q,pr] of sh.it||[]){ const c=pfCost(sku); if(c==null){ g.known=false; if(kind==="off"){ missing.set(sku,(missing.get(sku)||0)+q); } } else g.cogs+=c*q; if(kind==="off") addProd(sku,"",q,(pr||0)*q,c,false); }
      if(kind==="off"){ g.prod+=Math.max(0,(sh.a||0)-(sh.p||0)-(sh.tx||0)); g.ship+=sh.p||0; g.tax+=sh.tx||0; } } }
  for(const g of Object.values(side)) if(g.kind==="off") g.fee=est(g.prod+g.ship+g.tax, ven);
  // totals
  const T={prod:0, disc:0, ship:0, invShip:0, svc:0, feeLine:0, ref:0, tax:0, cogs:0, fee:0, post:0, pkg:0, ret:0, offProd:0, offShip:0, wtyCost:0, wtyPost:0, freePost:0, n:0, offN:0, wtyN:0,
    domShip:0, domPost:0, domN:0, intlCharged:0, intlPost:0, intlN:0, intlUninv:0};
  const months={};
  for(const o of rows){
    o.rev=o.prod-o.disc+o.ship+o.invShip+o.svc+o.feeLine-o.ref;
    o.profit=o.rev-o.cogs-o.fee-o.post-o.pkg-o.ret;
    if(o.kind==="web"||o.kind==="inv"){ T.prod+=o.prod; T.disc+=o.disc; T.ship+=o.ship; T.invShip+=o.invShip; T.svc+=o.svc; T.feeLine+=o.feeLine; T.ref+=o.ref; if(!o.resv) T.n++; }
    else if(o.kind==="off"){ T.offProd+=o.prod; T.offShip+=o.ship; T.offN++; }
    else if(o.kind==="wty"){ T.wtyCost+=o.cogs; T.wtyPost+=o.post+o.pkg; T.wtyN++; }
    else T.freePost+=o.post+o.pkg;
    T.tax+=o.tax; T.fee+=o.fee; T.ret+=o.ret;
    if(o.kind!=="wty"){ T.cogs+=o.cogs; }
    if(o.kind==="web"||o.kind==="off"){ T.post+=o.post; T.pkg+=o.pkg; }
    if(o.kind==="inv"){ T.post+=o.post; T.pkg+=o.pkg; }
    if(o.kind==="web"||o.kind==="off"||o.kind==="inv"){ if(o.intl){ T.intlCharged+=o.invShip+o.ship; T.intlPost+=o.post; T.intlN++; if(!o.invShip && o.labs && o.kind==="web") T.intlUninv++; } else if(o.labs||o.ship){ T.domShip+=o.ship; T.domPost+=o.post; T.domN++; } }
    const mk=String(o.d).slice(0,7); const M=months[mk]||(months[mk]={m:mk, n:0, rev:0, cogs:0, fee:0, post:0, other:0, profit:0}); if(o.kind!=="wty"&&o.kind!=="free"&&!o.resv) M.n++;
    M.rev+=o.rev; M.cogs+=o.cogs; M.fee+=o.fee; M.post+=o.post+o.pkg+o.ret; M.profit+=o.profit;
  }
  // labels with no order at all
  T.other=S.otherPost+S.retPost;
  const om=String(D.to||"").slice(0,7); if(T.other && months[om]){ months[om].post+=T.other; months[om].profit-=T.other; }
  T.netSales=T.prod-T.disc-T.ref+T.ship+T.invShip+T.svc+T.feeLine+T.offProd+T.offShip;
  // dealer invoices dated in the range
  const B={stock:0, parts:0, packaging:0, other:0, open:0, n:0, noUsd:0, rows:[], byV:{}};
  for(const x of ((D.buys||{}).items||[])){ if(!x.d || x.d<D.from || x.d>D.to) continue; B.rows.push(x); if(x.s==="refunded"||x.s==="proforma") continue;
    const u=x.u!=null?x.u:(x.c==="USD"?x.a:null); if(u==null){ B.noUsd++; continue; } B.n++; B[x.k]=(B[x.k]||0)+u; if(x.s==="open") B.open+=u;
    const V=B.byV[x.v]||(B.byV[x.v]={v:x.v, n:0, u:0, open:0}); V.n++; V.u+=u; if(x.s==="open") V.open+=u; }
  T.buys=B;
  if(PL.cogs==="inv"){ T.cogsSold=T.cogs; T.pkgSold=T.pkg; T.cogs=B.stock+B.parts; T.pkg=B.packaging; }
  const OX=plOpex((D.opex||{}).items, D.from, D.to); if(B.other){ OX.rows.push({name:"Equipment & other (dealer invoices)", per:"once", amt:B.other, v:B.other, below:false, src:"invoices"}); OX.total+=B.other; } T.opex=OX.total;
  T.gross=T.netSales-T.cogs;
  T.selling=T.fee+T.post+T.pkg+T.ret+T.wtyCost+T.wtyPost+T.freePost+T.other;
  T.contrib=T.gross-T.selling; T.below=OX.below; T.net=T.contrib-T.opex;
  for(const [mk,v] of Object.entries(OX.byM)){ const M=months[mk]||(months[mk]={m:mk, n:0, rev:0, cogs:0, fee:0, post:0, other:0, profit:0}); M.other+=v; M.profit-=v; }
  S.effPct=S.feeActPaid>0?S.feeActAmt/S.feeActPaid*100:null;
  return {rows, T, S, OX, prods:Object.values(prods), months:Object.values(months).sort((a,b)=>a.m<b.m?-1:1), missing:[...missing.entries()].sort((a,b)=>b[1]-a[1])};
}
const pcOf=(p,r)=>r?(Math.round(p/r*1000)/10)+"%":"–";
function plViewBar(){
  const w=el("div","g-subs pl-views");
  const vs=[["pl","Profit & loss"],["ship","Shipping"],["calc","Profit calculator"]].filter(([k])=>k!=="pl"||plOK());
  if(!plOK() && AN.view==="pl") AN.view="ship";
  vs.forEach(([k,t])=>{ const b=el("button","btn sm "+(AN.view===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ AN.view=k; store.set("anView",k); renderBoard(); }; w.append(b); });
  return w;
}
function plStmt(R, D){
  const T=R.T; const t=el("div","pl-st");
  const line=(k,v,o)=>{ o=o||{}; const r=el("div","pl-ln"+(o.tot?" tot":"")+(o.sub?" sub":"")+(o.head?" head":"")); r.append(el("span",null,k), el("span",o.neg&&v>0?"neg":(o.tot&&v<0?"neg":null), o.head?"":(o.minus&&v?"−"+money2(v):sgn(v)))); if(o.hint) r.title=o.hint; if(o.pct!=null) r.append(el("span","bt-sub",o.pct)); else r.append(el("span")); t.append(r); };
  const pc=v=>T.netSales?pcOf(v,T.netSales):"";
  line("Income",0,{head:true});
  line("Product sales",T.prod,{sub:true, hint:"Website order lines at the price paid, before discounts"});
  if(T.disc) line("Discounts",T.disc,{sub:true, minus:true});
  if(T.ref) line("Refunds",T.ref,{sub:true, minus:true, hint:"Refunded amounts (without tax on full refunds)"});
  line("Shipping charged at checkout",T.ship,{sub:true});
  line("International shipping invoices",T.invShip,{sub:true, hint:"Shipping-only invoices matched to their order"});
  if(T.svc) line("Other invoice sales",T.svc,{sub:true, hint:"Invoice lines with no SKU, e.g. dealer brass"});
  if(T.feeLine) line("Card fees charged on invoices",T.feeLine,{sub:true});
  if(T.offProd||T.offShip) line("Off-site sales (manual ShipStation orders)",T.offProd+T.offShip,{sub:true, hint:"Venmo / phone sales entered as manual orders, counted when the label is bought"});
  line("Net sales",T.netSales,{tot:true, pct:"100%"});
  line("Cost of goods",0,{head:true});
  if(PL.cogs==="inv"){ line("Stock bought (dealer invoices)",T.buys.stock,{sub:true, minus:true, pct:pc(T.buys.stock)}); line("Parts for your products (invoices)",T.buys.parts,{sub:true, minus:true, pct:pc(T.buys.parts)}); }
  else line("Product cost (what sold, at landed cost)",T.cogs,{sub:true, minus:true, pct:pc(T.cogs)});
  line("Gross profit",T.gross,{tot:true, pct:pc(T.gross)});
  line("Selling costs",0,{head:true});
  line("Card processing fees",T.fee,{sub:true, minus:true, pct:pc(T.fee), hint:R.S.feeActN+" orders with real fees, "+R.S.feeEstN+" estimated"});
  line("Postage (domestic + international)",T.post,{sub:true, minus:true, pct:pc(T.post)});
  if(T.pkg) line(PL.cogs==="inv"?"Packaging (invoices)":"Packaging",T.pkg,{sub:true, minus:true});
  if(T.ret) line("Return labels",T.ret,{sub:true, minus:true});
  if(T.wtyN) line("Warranty & reships ("+T.wtyN+"): parts + labels",T.wtyCost+T.wtyPost,{sub:true, minus:true});
  if(T.freePost) line("$0 orders shipped (labels)",T.freePost,{sub:true, minus:true});
  if(T.other) line("Other labels (no order found)",T.other,{sub:true, minus:true});
  line("Profit before overhead",T.contrib,{tot:true, pct:pc(T.contrib)});
  line("Overhead",0,{head:true});
  if(!R.OX.rows.filter(x=>!x.below).length) line("Nothing entered yet (Overhead tab)",0,{sub:true});
  const oxName=x=>x.name+(x.src?" ("+x.src+")":x.per==="once"?"":" ("+money2(x.amt)+"/"+(x.per==="year"?"yr":"mo")+")");
  R.OX.rows.filter(x=>!x.below).forEach(x=>line(oxName(x),x.v,{sub:true, minus:true, pct:pc(x.v)}));
  line("Net profit",T.net,{tot:true, pct:pc(T.net)});
  if(R.OX.below){ line("Kept apart",0,{head:true}); R.OX.rows.filter(x=>x.below).forEach(x=>line(oxName(x),x.v,{sub:true, minus:true, pct:pc(x.v)})); line("Net profit after these",T.net-R.OX.below,{tot:true, pct:pc(T.net-R.OX.below)}); }
  const B=T.buys; const bm=el("p","hint"); bm.textContent=PL.cogs==="inv"
    ? "Product cost here = dealer invoices dated in this range (what you bought, sold or not). Product cost of what actually sold, at landed cost: "+money2(T.cogsSold)+"."+(B.noUsd?" "+B.noUsd+" invoice(s) in euros/złoty have no USD amount yet (Purchases tab).":"")
    : "Dealer invoices in this range: "+money2(B.stock)+" stock, "+money2(B.parts)+" parts, "+money2(B.packaging)+" packaging"+(B.open?" ("+money2(B.open)+" not marked paid)":"")+". That's what you bought; product cost above is what sold.";
  const memo=el("p","hint"); memo.textContent="Sales tax collected "+money2(T.tax)+" is not income (you owe it to the state). Product purchases from suppliers aren't an expense here: the cost of what sold is (Product cost).";
  return [t, bm, memo];
}
function plTable(cols, cls){ const t=el("div","bt-table pl-t "+(cls||"")); const h=el("div","bt-row bt-h"); cols.forEach(s=>h.append(el("span",null,s))); t.append(h); return t; }
function plRowEl(t, cells){ const r=el("div","bt-row"); r.style.cursor="default"; cells.forEach(c=>r.append(typeof c==="string"?el("span",null,c):c)); t.append(r); return r; }
const KIND={web:"", inv:"invoice", off:"off-site", wty:"warranty/reship", free:"$0 order"};
function plCsv(R){ const q=v=>{ const s=String(v==null?"":v); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; };
  const rows=[["order","type","date","customer","country","products","discounts","shipping_charged","intl_shipping_invoice","other_invoice","refunds","net_sales","product_cost","costs_complete","card_fees","fees_actual","postage","packaging","return_labels","profit","sales_tax"]]
    .concat(R.rows.map(o=>[o.n,KIND[o.kind]||"web",o.d,o.nm,o.cc,plR2(o.prod),plR2(o.disc),plR2(o.ship),plR2(o.invShip),plR2(o.svc+o.feeLine),plR2(o.ref),plR2(o.rev),plR2(o.cogs),o.known?"yes":"no",plR2(o.fee),o.feeAct?"yes":"estimated",plR2(o.post),plR2(o.pkg),plR2(o.ret),plR2(o.profit),plR2(o.tax)]));
  const a=el("a"); a.href=URL.createObjectURL(new Blob([rows.map(r=>r.map(q).join(",")).join("\n")],{type:"text/csv"})); a.download="profit-loss-"+PL.key.replace("|","-to-")+".csv"; document.body.append(a); a.click(); a.remove(); }
function renderPL(v){
  const c=el("div","card");
  const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no","Profit & loss"), el("div","who","From Squarespace orders placed in this range: sales, international shipping invoices, real card fees, product cost, postage and packaging, then overhead."));
  head.append(hl, rowOf(xBtn("Product costs…",openCosts), xBtn("Export CSV",()=>PL.data&&plCsv(plCompute(PL.data))), xBtn("Refresh",()=>{ PL.key=""; plLoad(true); }))); c.append(head);
  const chips=el("div","qchips"); [["month","This month"],["last","Last month"],["30","30 days"],["90","90 days"],["lastq","Last quarter"],["ytd","This year"],["lastyear","Last year"],["custom","Custom"]].forEach(([k,t])=>{ const b=el("button","qchip"+(PL.range===k?" on":""),t); b.type="button"; b.onclick=()=>{ PL.range=k; store.set("plRange",k); PL.data=null; plLoad(); renderBoard(); }; chips.append(b); });
  c.append(chips);
  if(PL.range==="custom"){ const [f0,t0]=plRange(); const fi=xIn(PL.cf||f0,"","150px"), ti=xIn(PL.ct||t0,"","150px"); fi.type=ti.type="date";
    c.append(rowOf(el("span",null,"From"), fi, el("span",null,"to"), ti, xBtn("Show",()=>{ PL.cf=fi.value; PL.ct=ti.value; store.set("plFrom",PL.cf); store.set("plTo",PL.ct); PL.data=null; plLoad(); renderBoard(); }))); }
  if(PL.err) c.append(el("div","err",PL.err));
  const D=PL.data; const st=D&&D.state;
  if(!D){ c.append(el("p","hint",PL.loading?"Loading…":"No data yet.")); v.append(c); if(!PL.loading && !PL.err) plLoad(); return; }
  if(!PF.costs){ pfLoad(); }
  if(!st || !st.orders.done) c.append(el("div","note-box","Copying your Squarespace order history ("+((st&&st.orders.n)||0)+" orders so far). Numbers fill in as it goes; this happens once."));
  else if(!st.tx.done && !st.tx.err) c.append(el("div","note-box","Reading card fees from Squarespace Payments ("+(st.tx.n||0)+" payments so far). Until then fees are estimated."));
  if(st && st.tx.err==="no_permission") c.append(el("div","note-box","The Squarespace API key can't read Transactions, so card fees are estimated at "+(((PF.costs||{}).fee||{}).pct||2.9)+"% + "+money2(((PF.costs||{}).fee||{}).fixed||.3)+". To use real fees, give the key Transactions (read) permission in Squarespace > Settings > Developer API keys."));
  if(D.ana && (!D.ana.ldone || !D.ana.sdone)) c.append(el("div","note-box","Label history is still being collected (Shipping view), so postage may be low."));
  const R=plCompute(D); const T=R.T; const [f,t]=plRange();
  if(R.missing.length) c.append(el("div","note-box",R.missing.length+" product"+(R.missing.length===1?" has":"s have")+" no cost set, so profit is overstated: "+R.missing.slice(0,6).map(([s])=>skuName(s)).join(", ")+(R.missing.length>6?"…":"")+". Set them in Product costs."));
  if(T.intlUninv) c.append(el("div","note-box",T.intlUninv+" international order"+(T.intlUninv===1?" has":"s have")+" a label but no paid shipping invoice yet."));
  const tiles=el("div","eod-tiles");
  tiles.append(anTile("Net sales", money2(T.netSales), T.n+" orders"+(T.offN?" + "+T.offN+" off-site":"")),
    anTile("Gross profit", sgn(T.gross), pcOf(T.gross,T.netSales)+" after product cost", T.gross<0?"bad":""),
    anTile("Selling costs", money2(T.selling), "fees, postage, packaging, warranty"),
    anTile("Before overhead", sgn(T.contrib), pcOf(T.contrib,T.netSales)+" margin", T.contrib<0?"bad":""),
    anTile("Overhead", money2(T.opex), R.OX.rows.length?R.OX.rows.length+" costs":"none entered"),
    anTile("Net profit", sgn(T.net), pcOf(T.net,T.netSales)+" margin · "+f.slice(5).replace("-","/")+"–"+t.slice(5).replace("-","/"), T.net<0?"bad":""));
  c.append(tiles);
  const subs=el("div","g-subs"); [["stmt","Statement"],["orders","Orders"],["products","Products"],["months","Months"],["ship","Shipping result"],["buys","Dealer invoices"],["opex","Overhead"]].forEach(([k,t2])=>{ const b=el("button","btn sm "+(PL.tab===k?"":"ghost"),t2); b.type="button"; b.onclick=()=>{ PL.tab=k; renderBoard(); }; subs.append(b); }); c.append(subs);
  if(PL.tab==="stmt"){ const sel=el("select","bt-sel sm"); [["sold","Product cost: what sold, at landed cost"],["inv","Product cost: dealer invoices in this range"]].forEach(([k,t2])=>{ const o=el("option",null,t2); o.value=k; if(PL.cogs===k) o.selected=true; sel.append(o); }); sel.onchange=()=>{ PL.cogs=sel.value; store.set("plCogs",PL.cogs); renderBoard(); }; c.append(rowOf(sel)); c.append(...plStmt(R, D)); if(R.S.effPct!=null) c.append(el("p","hint","Real card fees averaged "+(Math.round(R.S.effPct*100)/100)+"% of what was paid ("+R.S.feeActN+" payments).")); }
  else if(PL.tab==="orders"){
    const srt={profit:(a,b)=>a.profit-b.profit, rev:(a,b)=>b.rev-a.rev, date:(a,b)=>a.d<b.d?1:-1};
    const sel=el("select","bt-sel sm"); [["profit","Lowest profit first"],["rev","Biggest sale first"],["date","Newest first"]].forEach(([k,t2])=>{ const op=el("option",null,t2); op.value=k; if(PL.sort===k) op.selected=true; sel.append(op); }); sel.onchange=()=>{ PL.sort=sel.value; renderBoard(); };
    const showResv=false; const list=R.rows.filter(o=>!(o.resv && !o.labs)).sort(srt[PL.sort]||srt.profit);
    c.append(rowOf(sel, el("span","bt-sub",list.length+" orders · "+R.S.resv+" $0 reservations left out")));
    const tb=plTable(["Order","Customer","Net sales","Product cost","Card fee","Postage + pkg","Profit","Margin"],"pl-o");
    list.slice(0,400).forEach(o=>{ const sub=[KIND[o.kind], o.intl?"intl "+(o.cc||""):"", o.invShip?"ship inv "+money2(o.invShip):"", o.off?"refunded":"", o.ref&&!o.off?"refund "+money2(o.ref):"", o.note||""].filter(Boolean).join(" · ");
      const nm=el("span"); nm.append(el("span",null,o.nm||""), sub?el("div","bt-sub",sub):"");
      plRowEl(tb,[el("b",null,(/^\d/.test(o.n)?"#":"")+o.n), nm, money2(o.rev), money2(o.cogs)+(o.known?"":" ?"), money2(o.fee)+(o.feeAct||!o.fee?"":" est"), money2(o.post+o.pkg+o.ret), el("b",o.profit<0?"neg":"pos",sgn(o.profit)), el("span","bt-sub",pcOf(o.profit,o.rev))]); });
    c.append(tb, el("p","hint","\"?\" = an item has no cost set. \"est\" = card fee estimated. Showing up to 400; Export CSV has all."));
  }
  else if(PL.tab==="products"){
    const tb=plTable(["Product","Units","Sales","Product cost","Gross profit","Margin"],"pl-p");
    R.prods.sort((a,b)=>b.rev-a.rev).forEach(p=>{ const g=p.rev-p.cost; const nm=el("span"); nm.append(el("span",null,p.nm||p.sku), el("div","mono bt-sub",p.sku)); plRowEl(tb,[nm, String(p.units), money2(p.rev), p.known?money2(p.cost):"not set", el("b",g<0?"neg":"pos",p.known?sgn(g):"–"), el("span","bt-sub",p.known?pcOf(g,p.rev):"–")]); });
    c.append(el("p","hint","Line sales before order discounts, shipping and fees. Refunded orders count their sales but no cost."), tb);
  }
  else if(PL.tab==="months"){
    const tb=plTable(["Month","Orders","Net sales","Product cost","Card fees","Postage etc.","Overhead","Net profit"],"pl-m");
    R.months.forEach(M=>plRowEl(tb,[el("b",null,M.m), String(M.n), money2(M.rev), money2(M.cogs), money2(M.fee), money2(M.post), money2(M.other), el("b",M.profit<0?"neg":"pos",sgn(M.profit))]));
    c.append(tb);
  }
  else if(PL.tab==="ship"){
    const tiles2=el("div","eod-tiles"); const dl=T.domShip-T.domPost, il=T.intlCharged-T.intlPost;
    tiles2.append(anTile("Domestic: charged", money2(T.domShip), T.domN+" orders"), anTile("Domestic: postage", money2(T.domPost), ""), anTile("Domestic result", sgn(dl), dl<0?"shipping costs more than customers pay":"", dl<0?"bad":""),
      anTile("Intl: charged", money2(T.intlCharged), T.intlN+" orders (invoices + checkout)"), anTile("Intl: postage", money2(T.intlPost), ""), anTile("Intl result", sgn(il), T.intlUninv?T.intlUninv+" not invoiced yet":"", il<0?"bad":""));
    c.append(tiles2);
    const intl=R.rows.filter(o=>o.intl && (o.kind==="web"||o.kind==="inv"));
    const tb=plTable(["Order","Customer","Country","Invoice","Postage","Shipping result","Order profit",""],"pl-i");
    intl.sort((a,b)=>(a.invShip+a.ship-a.post)-(b.invShip+b.ship-b.post)).forEach(o=>{ const res=o.invShip+o.ship-o.post; plRowEl(tb,[el("b",null,"#"+o.n), o.nm||"", o.cc||"", o.invShip?money2(o.invShip)+(o.invs.length?" (#"+o.invs.join(", #")+")":""):(o.labs?"not paid yet":"–"), money2(o.post), el("b",res<0?"neg":"pos",sgn(res)), el("span",o.profit<0?"neg":null,sgn(o.profit)), el("span")]); });
    c.append(el("div","qhead","International orders ("+intl.length+")"), intl.length?tb:el("p","hint","None in this range."));
  }
  else if(PL.tab==="buys") c.append(plBuys(D, R));
  else c.append(plOpexEd(D));
  v.append(c);
}
function plOpexEd(D){
  const w=el("div"); const items=((D.opex||{}).items||[]).map(x=>Object.assign({},x)); const ven=Object.assign({pct:0,fixed:0},(D.opex||{}).venmo||{});
  w.append(el("p","hint","Costs of running the business that aren't tied to one order: payroll, rent, Squarespace, ShipStation, ads, insurance, software, loan payments. Monthly and yearly costs are spread over the days of the range; one-off costs count on their date. Leave \"From\" / \"To\" empty if it always applies."));
  const tb=plTable(["Name","Amount","Every","Date (one-off)","From month","To month","",""],"pl-x");
  const draw=()=>{ while(tb.children.length>1) tb.lastChild.remove();
    items.forEach((it,i)=>{ const nm=xIn(it.name,"e.g. Payroll"), am=xIn(it.amt,"$","90px"); am.type="number"; am.step="0.01";
      const per=el("select","bt-sel sm"); [["month","Month"],["year","Year"],["once","One-off"]].forEach(([k,t])=>{ const o=el("option",null,t); o.value=k; if(it.per===k) o.selected=true; per.append(o); });
      const dt=xIn(it.date,"","140px"); dt.type="date"; const fm=xIn(it.from,"YYYY-MM","100px"), tm=xIn(it.to,"YYYY-MM","100px");
      nm.oninput=()=>it.name=nm.value; am.oninput=()=>it.amt=+am.value||0; per.onchange=()=>{ it.per=per.value; }; dt.onchange=()=>it.date=dt.value; fm.oninput=()=>it.from=fm.value.trim(); tm.oninput=()=>it.to=tm.value.trim();
      const bl=el("label","bt-chk"); const bc=el("input"); bc.type="checkbox"; bc.checked=!!it.below; bc.onchange=()=>it.below=bc.checked?1:0; bl.append(bc, el("span",null,"Keep apart")); bl.title="Show it under net profit instead of in it (e.g. R&D)";
      const r=plRowEl(tb,[nm, am, per, dt, fm, tm, el("span"), xBtn("Remove",()=>{ items.splice(i,1); draw(); })]); r.children[6].replaceWith(bl);
      if(it.by && Object.keys(it.by).length){ const ks=Object.keys(it.by).sort(); const tot=ks.reduce((a,k)=>a+it.by[k],0);
        const info=el("div","bt-sub pl-by"); info.textContent="Real amounts"+(it.src?" from "+it.src:"")+" for "+ks[0]+" to "+ks[ks.length-1]+" ("+money2(tot)+"): "+ks.map(k=>k.slice(5)+"/"+k.slice(2,4)+" "+money2(it.by[k])).join(" · ")+". The amount is used for later months."; tb.append(info); } }); };
  draw(); w.append(tb);
  const add=xBtn("+ Add a cost",()=>{ items.push({name:"", amt:0, per:"month", date:"", from:"", to:""}); draw(); });
  const quick=el("div","qchips"); ["Payroll","Rent","Squarespace plan","ShipStation","Google Workspace","Advertising","Insurance","Software"].forEach(n=>{ const b=el("button","qchip","+ "+n); b.type="button"; b.onclick=()=>{ items.push({name:n, amt:0, per:"month", date:"", from:"", to:""}); draw(); }; quick.append(b); });
  const vp=xIn(ven.pct,"","70px"), vf=xIn(ven.fixed,"","70px"); [vp,vf].forEach(i=>{ i.type="number"; i.step="0.01"; i.min="0"; });
  const err=xErr(w);
  const save=xBtn("Save overhead",async()=>{ try{ const r=await apiJ("/api/x/pl/opex",{items:items.filter(x=>x.name&&(x.amt||(x.by&&Object.keys(x.by).length))), venmo:{pct:+vp.value||0, fixed:+vf.value||0}}); PL.data.opex=r.opex; MC.toast("Overhead saved","ok"); renderBoard(); }catch(e){ err(errMsg(e)); } },"");
  w.append(rowOf(add), quick, el("div","qhead","Fees on off-site (Venmo / manual) sales"), rowOf(vp, el("span",null,"% +"), vf, el("span",null,"$ per order (0 if personal Venmo)")), rowOf(save));
  return w;
}

function plBuys(D, R){
  const w=el("div"); const all=((D.buys||{}).items||[]).map(x=>Object.assign({},x)); const B=R.T.buys; let dirty=false;
  const tiles=el("div","eod-tiles");
  tiles.append(anTile("Stock to resell", money2(B.stock), ""), anTile("Parts for your products", money2(B.parts), ""), anTile("Packaging", money2(B.packaging), ""), anTile("Equipment & other", money2(B.other), ""),
    anTile("Not marked paid", money2(B.open), B.open?"check these against the bank":"", B.open?"bad":""));
  w.append(tiles, el("p","hint","Supplier invoices found in your email ("+((D.buys||{}).src||"")+"), dated in this range. Fix anything wrong here: mark paid, add the USD amount for euro or złoty invoices, change the type, or add one by hand. CE Products never emails payment receipts, so its invoices show as not paid until you mark them."));
  const q=xIn(PL.bq,"Filter: vendor, invoice, item"); q.oninput=()=>{ PL.bq=q.value; draw(); };
  const tb=plTable(["Date","Vendor","Invoice","What","Type","Status","Amount","USD"],"pl-b");
  const inRange=x=>x.d>=D.from && x.d<=D.to;
  const draw=()=>{ while(tb.children.length>1) tb.lastChild.remove(); const wd=PL.bq.toLowerCase().split(/\s+/).filter(Boolean);
    all.filter(x=>inRange(x) && wd.every(t=>(x.v+" "+x.n+" "+x.it+" "+x.no).toLowerCase().includes(t))).sort((a,b)=>a.d<b.d?1:-1).forEach(x=>{
      const sel=(opts,val,on)=>{ const s2=el("select","bt-sel sm"); opts.forEach(o=>{ const op=el("option",null,o); op.value=o; if(o===val) op.selected=true; s2.append(op); }); s2.onchange=()=>{ on(s2.value); dirty=true; sv.disabled=false; }; return s2; };
      const u=xIn(x.u==null?"":x.u,x.c==="USD"?"":"USD?","90px"); u.type="number"; u.step="0.01"; u.oninput=()=>{ x.u=u.value===""?null:+u.value; dirty=true; sv.disabled=false; };
      const what=el("span"); what.append(el("span",null,x.it||""), x.no?el("div","bt-sub",x.no):""); if(x.g){ const a=el("a","bt-sub","open email"); a.href="https://mail.google.com/mail/u/0/#all/"+x.g; a.target="_blank"; a.rel="noopener"; what.append(" ",a); }
      plRowEl(tb,[x.d.slice(5).replace("-","/"), el("b",null,x.v), el("span","mono bt-sub",x.n||""), what, sel(["stock","parts","packaging","other"],x.k,v=>x.k=v), sel(["paid","open","proforma","refunded"],x.s,v=>x.s=v), (x.a!=null?x.a.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}):"–")+" "+x.c, u]); }); };
  const err=xErr(w);
  const sv=xBtn("Save changes",async()=>{ try{ const r=await apiJ("/api/x/pl/buys",{items:all, src:(D.buys||{}).src}); PL.data.buys=r.buys; MC.toast("Dealer invoices saved","ok"); renderBoard(); }catch(e){ err(errMsg(e)); } },""); sv.disabled=true;
  const add=xBtn("+ Add an invoice",()=>{ const m=modal("Add a dealer invoice",520); const f={}; const row=(k,lab,ph,type)=>{ const i=xIn("",ph); if(type) i.type=type; f[k]=i; m.box.append(lblEl(lab), i); };
    row("v","Vendor","e.g. CE Products"); row("d","Invoice date","","date"); row("n","Invoice #",""); row("it","What","e.g. 10x FX-123"); row("a","Amount","","number"); row("c","Currency","USD"); f.c.value="USD";
    const k=el("select","bt-sel"); ["stock","parts","packaging","other"].forEach(o=>{ const op=el("option",null,o); op.value=o; k.append(op); }); m.box.append(lblEl("Type"), k);
    const e2=xErr(m.box);
    m.box.append(rowOf(xBtn("Add",async()=>{ const a=+f.a.value; if(!f.v.value.trim()||!f.d.value||!(a>0)) return e2("Vendor, date and amount are needed."); const c2=(f.c.value||"USD").toUpperCase();
      all.push({id:"b"+Date.now().toString(36), v:f.v.value.trim(), d:f.d.value, n:f.n.value.trim(), it:f.it.value.trim(), a, c:c2, u:c2==="USD"?a:null, s:"open", k:k.value, no:"added by hand", g:""});
      try{ const r=await apiJ("/api/x/pl/buys",{items:all, src:(D.buys||{}).src}); PL.data.buys=r.buys; m.close(); renderBoard(); }catch(e){ e2(errMsg(e)); } },""), cancelBtn(m.close))); });
  w.append(rowOf(q, add, sv), tb);
  const vt=plTable(["Vendor","Invoices","Total USD","Not marked paid"],"pl-bv"); Object.values(B.byV).sort((a,b)=>b.u-a.u).forEach(V=>plRowEl(vt,[el("b",null,V.v), String(V.n), money2(V.u), V.open?el("span","neg",money2(V.open)):"–"]));
  w.append(el("div","qhead","By vendor"), vt);
  draw(); return w;
}
// ===== Profit calculator =====
const PC=Object.assign({sku:"", price:"", qty:1, cost:"", disc:0, ship:"", label:"", pkg:"", pct:"", fixed:"", target:25}, store.get("plCalc")||{});
function pcHist(sku){
  // averages from the P&L data loaded (any range): price paid, shipping charged and postage on one-product orders
  const D=PL.data; const out={price:null, ship:null, label:null, pkg:null, n:0}; if(!D||!sku) return out;
  const want=(resolve(sku)||sku).toUpperCase(); let ps=0, pn=0, ss=0, sn=0; const labs={}; const ships=D.ships||{};
  for(const x of D.labels||[]){ if(x.v||x.ret) continue; const sh=ships[x.sid]; if(!sh) continue; const L=labs[sh.n]||(labs[sh.n]={c:0,pk:0}); L.c+=(x.c||0)+(x.ins||0); L.pk+=x.pk||0; }
  let ls=0, ln=0, ks=0;
  for(const r of D.orders||[]){ const L=(r.L||[]).filter(l=>l[3]!=="SERV"); const mine=L.filter(l=>((resolve(l[0])||l[0])||"").toUpperCase()===want); if(!mine.length) continue;
    mine.forEach(l=>{ if(l[2]>0){ ps+=l[2]*l[1]; pn+=l[1]; } });
    if(L.length===1 && mine[0][1]===1 && !(r.cc&&r.cc!=="US")){ ss+=r.ship; sn++; const lb=labs[r.n]; if(lb){ ls+=lb.c; ks+=lb.pk; ln++; } } }
  if(pn) out.price=plR2(ps/pn); if(sn) out.ship=plR2(ss/sn); if(ln){ out.label=plR2(ls/ln); out.pkg=plR2(ks/ln); } out.n=pn; return out;
}
function renderCalc(v){
  const c=el("div","card"); c.append(el("div","order-no","Profit calculator"), el("div","who","Work out what one sale makes you. Pick a product to fill in its cost and what it usually sells and ships for, then change anything."));
  if(!PF.costs) pfLoad(); if(!PL.data && plOK() && !PL.loading) plLoad();
  const fee=(PF.costs&&PF.costs.fee)||{pct:2.9, fixed:.3};
  const R=PL.data?plCompute(PL.data):null; const eff=R&&R.S.effPct!=null?Math.round(R.S.effPct*100)/100:null;
  const skus=[...new Set([...Object.keys(CAT.i||{}), ...Object.keys((PF.costs&&PF.costs.items)||{})])].sort();
  const dl=el("datalist"); dl.id="pcSkus"; skus.forEach(s=>{ const o=el("option"); o.value=s; o.label=CAT.i[s]?itemName(s):s; dl.append(o); });
  const f={}; const num=(k,ph,w)=>{ const i=xIn(PC[k],ph,w||"110px"); i.type="number"; i.step="0.01"; i.oninput=()=>{ PC[k]=i.value; store.set("plCalc",PC); calc(); }; f[k]=i; return i; };
  const si=xIn(PC.sku,"SKU or product","260px"); si.setAttribute("list","pcSkus");
  const fill=()=>{ const s=si.value.trim(); PC.sku=s; const h=pcHist(s); const cst=pfCost(s);
    PC.cost=cst!=null?cst:""; PC.price=h.price!=null?h.price:""; PC.ship=h.ship!=null?h.ship:""; PC.label=h.label!=null?h.label:""; PC.pkg=h.pkg!=null?h.pkg:"";
    store.set("plCalc",PC); for(const k of ["cost","price","ship","label","pkg"]) f[k].value=PC[k]; hint.textContent=s?(skuName(s)+(h.n?" · history from "+h.n+" sold in the P&L range":" · no sales in the P&L range: enter price and shipping")):""; calc(); };
  si.onchange=fill;
  const hint=el("p","hint");
  const grid=el("div","pc-grid");
  const fld=(lab,inp,sub)=>{ const d=el("label","pc-f"); d.append(el("span","lbl",lab), inp); if(sub) d.append(el("span","bt-sub",sub)); grid.append(d); };
  fld("Price each", num("price","$")); fld("Quantity", num("qty","1","80px")); fld("Your cost each", num("cost","$"),"landed cost"); fld("Discount %", num("disc","0","80px"));
  fld("Shipping charged", num("ship","$")); fld("Label cost", num("label","$"),"what postage costs you"); fld("Packaging", num("pkg","$"));
  fld("Card fee %", num("pct",String(eff!=null?eff:fee.pct),"80px"), eff!=null?"your real average "+eff+"%":""); fld("Card fee $", num("fixed",String(fee.fixed),"80px")); fld("Target margin %", num("target","25","80px"));
  const out=el("div","eod-tiles");
  const calc=()=>{ const g=k=>{ const x=PC[k]; return x===""||x==null||isNaN(+x)?null:+x; };
    const q=Math.max(1,g("qty")||1), P=g("price")||0, C=g("cost")||0, d=(g("disc")||0)/100, sh=g("ship")||0, lb=g("label")||0, pk=g("pkg")||0;
    const pct=(g("pct")!=null?g("pct"):(eff!=null?eff:fee.pct))/100, fx=g("fixed")!=null?g("fixed"):fee.fixed, m=(g("target")||0)/100;
    const goods=P*q*(1-d); const rev=goods+sh; const fees=rev>0?rev*pct+fx:0; const cost=C*q; const profit=rev-fees-cost-lb-pk;
    const k=q*(1-d)*(1-pct); const be=k>0?(cost+lb+pk+fx-sh*(1-pct))/k:null;
    const den=1-pct-m; const tRev=den>0?(cost+lb+pk+fx)/den:null; const tP=tRev!=null&&q*(1-d)>0?(tRev-sh)/(q*(1-d)):null;
    out.textContent="";
    out.append(anTile("Customer pays", money2(rev), money2(goods)+" goods + "+money2(sh)+" shipping"), anTile("Card fee", money2(fees), Math.round(pct*10000)/100+"% + "+money2(fx)),
      anTile("Product + shipping cost", money2(cost+lb+pk), money2(cost)+" product · "+money2(lb+pk)+" ship/pack"),
      anTile("Profit", sgn(profit), pcOf(profit,rev)+" margin · "+sgn(profit/q)+" each", profit<0?"bad":""),
      anTile("Break-even price", be!=null?money2(Math.max(0,be)):"–", "each, to make $0"),
      anTile("Price for "+Math.round(m*100)+"% margin", tP!=null?money2(Math.max(0,tP)):"–", "each"),
      anTile("Shipping result", sgn(sh-lb-pk), sh-lb-pk<0?"shipping loses money":"charged minus label + box", sh-lb-pk<0?"bad":"")); };
  c.append(dl, rowOf(el("span","lbl","Product"), si, xBtn("Fill from history",fill)), hint, grid, out);
  v.append(c); calc(); if(PC.sku) hint.textContent=skuName(PC.sku);
}
// ===== wiring: the Analytics tab gets the three views =====
if(typeof renderAnalytics==="function"){ const _renderAnalytics22=renderAnalytics;
  renderAnalytics=function(v){ v.append(plViewBar());
    if(AN.view==="calc") return renderCalc(v);
    if(AN.view==="pl" && plOK()) return renderPL(v);
    return _renderAnalytics22(v); }; }
(function(){ const s=document.createElement("style"); s.textContent=
  ".pl-views{margin-bottom:0}.pl-st{display:grid;max-width:720px;margin-top:6px;border:1px solid var(--line);border-radius:12px;overflow:hidden}"+
  ".pl-ln{display:grid;grid-template-columns:1fr 130px 70px;gap:10px;padding:7px 12px;border-top:1px solid var(--line);font-size:14px}.pl-ln>span:nth-child(2){text-align:right;font:600 14px var(--f-mono)}.pl-ln>span:nth-child(3){text-align:right}"+
  ".pl-ln.head{background:var(--surface-2);font:700 11px var(--f-body);letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}.pl-ln.sub>span:first-child{padding-left:14px}"+
  ".pl-ln.tot{font-weight:700;background:var(--surface-2)}.pl-ln.tot>span:nth-child(2){font:800 15px var(--f-mono)}.pl-st .pl-ln:first-child{border-top:0}"+
  ".pl-o .bt-row{grid-template-columns:80px minmax(160px,1.4fr) 100px 110px 90px 110px 100px 70px}.pl-p .bt-row{grid-template-columns:minmax(220px,2fr) 70px 110px 110px 110px 80px}"+
  ".pl-m .bt-row{grid-template-columns:90px 70px repeat(6,minmax(90px,1fr))}.pl-i .bt-row{grid-template-columns:80px minmax(140px,1.3fr) 60px minmax(150px,1.2fr) 90px 110px 110px 10px}"+
  ".pl-x .bt-row{grid-template-columns:minmax(160px,1.5fr) 100px 110px 150px 100px 100px 110px 90px;align-items:center}.pl-by{padding:4px 12px 10px;border-top:0}.pos{color:var(--ok)}.pl-b .bt-row{grid-template-columns:60px minmax(120px,1fr) 120px minmax(200px,2fr) 110px 110px 120px 100px;align-items:center}.pl-bv .bt-row{grid-template-columns:minmax(180px,2fr) 90px 130px 130px}"+
  ".pc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:10px 0}.pc-f{display:grid;gap:4px;align-content:start}.pc-f .txt{width:100%!important;flex:none!important}";
  document.head.append(s); })();
