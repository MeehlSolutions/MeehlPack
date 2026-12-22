// ===== Phase 34: held international orders =====
// ShipStation gives a held order the status "on_hold", so it isn't in the pending list. Unpaid international orders are
// held, so add them to the orders list. The tag comes from ShipStation's own rule for international checkouts.
async function heldIntl34(env, raw, out) {
  const have = new Set(out.map(x => x.shipment_id));
  try {
    for (let page = 1; page <= 3; page++) {
      const r = await ssSend(env, "GET", "/shipments?tag=International%20Order&sort_by=created_at&sort_dir=desc&page_size=100&page=" + page);
      for (const s of r.shipments || []) {
        if (s.shipment_status !== "on_hold" || s.is_return || have.has(s.shipment_id)) continue;
        const sum = shipSummary(s);
        if (!sum.international || !sum.items.length || sum.items.every(i => PRE_SKU.test(i.sku))) continue;
        sum.hold = sum.hold || "on_hold"; sum.status = "pending"; /* the page reads "hold"; any other status means it has a label */ have.add(s.shipment_id); out.push(sum); raw.push(s);
      }
      if (!r.pages || page >= r.pages) break;
    }
  } catch (e) { console.log("held international orders not loaded: " + String(e && e.message || e).slice(0, 200)); } // the rest of the list still shows
}
// "Ship it anyway" on a held international order: ShipStation refuses a label until the hold is off
async function release34(env, req) {
  const b = await req.json().catch(() => ({}));
  if (!/^se-\d+$/.test(b.shipment_id || "")) return json({ error: "bad_id" }, 400);
  const s = await ssSend(env, "GET", "/shipments/" + b.shipment_id);
  if (s.shipment_status === "pending") return json({ ok: true });
  if (s.shipment_status !== "on_hold" || !s.ship_to || s.ship_to.country_code === "US") return json({ error: "not_held", message: "This isn't a held international order." }, 409);
  await ssSend(env, "PUT", "/shipments/" + b.shipment_id + "/restore");
  return json({ ok: true });
}
// ===== Phase 34 end =====
