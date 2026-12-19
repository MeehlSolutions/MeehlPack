/* ---------- Phase 27 (Dec 19): stock tags say Last one / Short ----------
   Stock counts already have open orders taken out, so the number on a counted item is what is left after them.
   "In stock · 0 spare" read as a contradiction (Patrick, order with the last cover): say it plainly, and never
   call a count below zero "In stock". */
const _stockBadge27=stockBadge;
stockBadge=function(skus, row){
  const t=_stockBadge27.apply(this, arguments);
  if(!t || !/^In stock · /.test(t.textContent||"")) return t;
  const sku=(skus||[]).find(k=>stockOf(k)); const s=sku && stockOf(sku);
  if(!s || s.unlimited || s.pack || typeof s.qty!=="number") return t;
  const q=s.qty;
  if(q>0){ t.textContent="In stock · "+q+" spare after open orders"; t.title="The count already has every open order taken out, this one included."; return t; }
  if(q===0){ const n=(row&&row.need)||1; const w=el("span","tag warn stk",(n>1?"Last "+n:"Last one")+" · none spare after open orders"); w.title="The count already has every open order taken out, this one included. Nothing left over: reorder or make more."; return w; }
  const b=el("span","tag bad stk","Short "+(-q)+" · more orders than counted on the shelf");
  b.title="Open orders need "+(-q)+" more than the count says is on the shelf. Check the shelf, then fix the count in Inventory if it is wrong.";
  return b;
};
// queue and board: an order with a counted item below zero says Short, not In stock
function short27(s){ return !!s && !s.unlimited && !s.pack && typeof s.qty==="number" && s.qty<0; }
const _orderStock27=orderStock;
orderStock=function(x){
  const k=_orderStock27.apply(this, arguments); if(k!=="ready") return k;
  try{ const rows=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name}))));
    for(const r of rows){ if(r.np || r.pack || r.unknown) continue; if(typeof kitOfRow==="function" && kitOfRow(r)) continue;
      const st=(r.any||[]).map(stockOf).filter(s=>s && !s.unlimited && !s.pack && typeof s.qty==="number");
      if(st.length && st.every(short27)) return "short"; }
  }catch(e){}
  return k;
};
/* ---------- Phase 27 end ---------- */
