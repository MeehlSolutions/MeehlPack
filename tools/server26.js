// ===== Phase 26: manual orders =====
// Any order name opens its shipment, not only numbers and M/R codes (Patrick, Dec 19: "manual orders with parts not
// kept in the system, I should still be able to choose a box and ship it", e.g. MANUAL-FOX-DASHER-OF).
// An order picked from a list also sends its shipment id, so that exact shipment opens.
const looksTrack26 = c => { const x = String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return /1Z[0-9A-Z]{16}/.test(x) || /^\d{10,40}$/.test(x) || /^420\d{5}/.test(x) || /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(x); };
async function byNumber26(env, raw) {
  const n0 = String(raw || "").replace(/^#/, "").trim(); if (!n0 || n0.length > 50) return [];
  for (const n of [...new Set([n0, n0.toUpperCase()])]) {
    const r = await ss(env, "/shipments?shipment_number=" + encodeURIComponent(n) + "&page_size=25");
    const list = live(r.shipments).filter(s => String(s.shipment_number || "").toUpperCase() === n0.toUpperCase());
    if (list.length) return list;
  }
  return [];
}
const found26 = (list, sel) => json({ kind: "order", shipments: list.map(slim), selected: sel || (list.length === 1 ? list[0].shipment_id : null) });
async function lookup26(env, code, sid, late) {
  const n = String(code || "").replace(/^#/, "").trim();
  if (!late && /^se-\d{1,15}$/.test(sid || "")) {
    // picked from the order list: that exact shipment (and its other boxes), when its number is the one asked for
    let s = null; try { s = await ss(env, "/shipments/" + encodeURIComponent(sid)); } catch (e) { s = null; }
    if (s && s.shipment_id && s.shipment_status !== "cancelled" && String(s.shipment_number || "").toUpperCase() === n.toUpperCase()) {
      let list = []; try { list = await byNumber26(env, s.shipment_number); } catch (e) { list = []; }
      if (!list.some(x => x.shipment_id === s.shipment_id)) list.push(s);
      return found26(list, s.shipment_id);
    }
  }
  // an order name with letters that is not a tracking number: try it as an order first; anything else only after no label matched
  if (late || (/[A-Za-z]/.test(n) && !looksTrack26(n) && /^[\w#./ -]{2,50}$/.test(n))) {
    const list = await byNumber26(env, n);
    if (list.length) return found26(list);
  }
  return null;
}
// ===== Phase 26 end =====
