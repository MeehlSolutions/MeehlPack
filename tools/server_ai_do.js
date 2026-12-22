// ----- What Claude can do (AI_ACT), the Approvals list and undo -----
// Every action turns into one call to a route the station already has, made as Claude, so the station's own checks, history
// and activity log apply. ok:true (or more than 10 items at once, or 40 in an hour) = it waits until an Admin approves it
// in the station, and then exactly the stored request runs, once. Left out on purpose: staff, PINs, keys, and routes that
// save a whole list over the old one (costs, presets, profiles, customs catalog, dealer invoices, overhead).
const AI_MANY = 10, AI_HOUR = 40;
const aiErr = (message, code, status) => Object.assign(new Error(message), { ai: code || "bad_request", status: status || 400 });
const aiS = d => ({ type: "string", description: d }), aiN = d => ({ type: "number", description: d }), aiI = d => ({ type: "integer", description: d }), aiB = d => ({ type: "boolean", description: d });
const aiE = (list, d) => ({ type: "string", enum: list, description: d }), aiL = (props, req, d) => ({ type: "array", description: d, items: { type: "object", properties: props, required: req, additionalProperties: false } });
const aiSL = d => ({ type: "array", items: { type: "string" }, description: d });
const AI_SID = "Shipment id from the order (se-...)", AI_ITEM = "SKU, kit SKU, supply id or exact name (find_items shows them)";
const aiSvc = (c, v) => { c = String(c || ""); v = String(v || ""); return v.toLowerCase().startsWith(c.toLowerCase()) ? v : c + " " + v; }; // "UPS Ground", not "UPS UPS Ground"
const aiUsd = v => "$" + (+v || 0).toFixed(2);
// One call to a station route as Claude. x: { ok: name of the Admin who approved, sum }
async function aiCall(env, ctx, w, method, path, body, x) {
  const req = new Request("https://meehl.work" + path, body === undefined ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const ok = x && x.ok; WHO.set(req, ok ? Object.assign({}, w, { name: w.name + " (OK " + ok + ")" }) : w);
  AUDX.set(req, Object.assign({ who: w.name, ai: 1 }, ok ? { approved: ok } : {}, x && x.sum ? { sum: clip(x.sum, 300) } : {}));
  const res = await runApi(req, env, ctx, new URL(req.url));
  const type = res.headers.get("content-type") || "";
  if (!type.includes("json")) return { status: res.status, type, res };
  return { status: res.status, type, body: await res.json().catch(() => ({})) };
}
async function aiGet(env, ctx, w, path) { const r = await aiCall(env, ctx, w, "GET", path); if (r.status >= 300) throw aiErr((r.body && (r.body.message || r.body.error)) || "The station answered " + r.status + ".", (r.body && r.body.error) || "lookup_failed", r.status); return r.body; }
// Every counted item in one list, and finding one by what Claude typed
async function aiItems(env, ctx, w, pend) {
  const d = await aiGet(env, ctx, w, "/api/x/inv/all" + (pend ? "" : "?pending=0")), out = [], defs = d.prepack.defs || AI_PACKS, counts = d.prepack.counts || {};
  for (const x of d.inventory) out.push({ kind: "store", id: x.variantId, sku: x.sku || VSKU[x.variantId] || "", name: x.descriptor || x.sku, have: x.unlimited ? null : x.qty, waiting: pend ? (d.pending || {})[x.sku] : undefined });
  for (const k of new Set([...defs.map(x => x.sku), ...Object.keys(counts)])) out.push({ kind: "pp", id: k, sku: k, name: (defs.find(x => x.sku === k) || {}).name || k, have: counts[k] || 0 });
  for (const x of d.supplies || []) out.push({ kind: "sup", id: x.id, sku: x.id, name: x.name, have: x.nt ? null : x.count || 0, nt: !!x.nt });
  if (d.invErr) out.err = d.invErr;
  out.defs = defs; return out;
}
function aiFind(items, q) {
  const t = String(q || "").trim(), u = t.toUpperCase(); if (!t) throw aiErr("Say which item.", "bad_item");
  for (const f of [x => x.kind === "pp" && x.sku === u, x => x.id.toUpperCase() === u || (x.sku && x.sku.toUpperCase() === u), x => x.sku && c27(x.sku) === c27(u), x => String(x.name).toUpperCase() === u]) {
    const m = items.filter(f); if (m.length === 1) return m[0];
    if (m.length > 1) throw aiErr("“" + clip(t, 60) + "” matches " + m.length + " items. Use one of these ids: " + m.slice(0, 8).map(x => x.id + " (" + clip(x.name, 50) + ")").join(", "), "ambiguous");
  }
  throw aiErr("No item “" + clip(t, 60) + "”." + (items.err ? " Store stock couldn't be read: " + items.err : " Use find_items to look it up."), "bad_item", 404);
}
const aiKindTxt = { store: "", pp: " (kit)", sup: " (supply)" };
async function aiShip(env, ctx, w, id) { const s = (await aiGet(env, ctx, w, "/api/ship/get?id=" + encodeURIComponent(id))).shipment, t = s.ship_to || {}; return Object.assign(s, { txt: "Order #" + s.number + " · " + (t.name || "no name") + (t.city ? ", " + t.city + " " + (t.state || t.country || "") : "") }); }
const aiQtyList = l => l.map(i => i.qty + " × " + (i.name && i.name !== i.sku ? i.name + " (" + i.sku + ")" : i.sku) + (i.price != null ? " at " + aiUsd(i.price) : "")).join("\n");
const aiShow = v => v == null ? "(nothing)" : typeof v === "string" ? v : JSON.stringify(v, null, 1);
function aiDiff(a, b) { // what changes, line by line; nothing is cut, so the person approving sees all of it
  const x = aiShow(a).split("\n"), y = aiShow(b).split("\n"), cx = new Map(); x.forEach(l => cx.set(l, (cx.get(l) || 0) + 1));
  const add = y.filter(l => { const n = cx.get(l) || 0; if (n) cx.set(l, n - 1); return !n; }), cy = new Map(); y.forEach(l => cy.set(l, (cy.get(l) || 0) + 1));
  const del = x.filter(l => { const n = cy.get(l) || 0; if (n) cy.set(l, n - 1); return !n; });
  return del.map(l => "− " + l).concat(add.map(l => "+ " + l)).join("\n") || "Same lines, in a different order:\n" + y.join("\n");
}
const aiAdjUndo = entries => { // the opposite change, not the old number, so sales in between stay counted
  const by = new Map(); for (const e of entries || []) { // one line per item: two kits in one save each take an 8x8x6
    const d = e.op === "inc" && e.kind === "store" ? e.qty : e.op === "dec" && e.kind === "store" ? -e.qty : e.before == null || e.after == null ? null : Math.round((e.after - e.before) * 100) / 100;
    if (d == null) return null; const k = e.kind + ":" + (e.vid || e.id), o = by.get(k); if (o) o.d = Math.round((o.d + d) * 100) / 100; else by.set(k, { e, d }); }
  const l = [...by.values()].filter(x => x.d).map(({ e, d }) => Object.assign({ kind: e.kind, op: d > 0 ? "dec" : "inc", qty: Math.abs(d), sku: e.sku, name: e.name }, e.kind === "store" ? { vid: e.vid } : { id: e.id }));
  return l.length ? { type: "adjust", lines: l } : null; };
const aiAdjOut = r => ({ items: (r.entries || []).map(e => ({ item: e.sku || e.id, name: e.name, before: e.before, after: e.after })), squarespace: r.pushed });
const aiDims = { weight_oz: aiN("Total weight in ounces"), length: aiN("Box length, inches"), width: aiN("Box width, inches"), height: aiN("Box height, inches") };
const aiKitBox = (id, n) => KITS37.test(id) ? "\n" + n + " × " + KITBOX37 + " box comes off the box count" : "";
const AI_ACT = {
  adjust_counts: { what: "Change counts of products, kits, shipping supplies or boxes: add, remove, or count (set to the number on the shelf).",
    args: { lines: aiL({ item: aiS(AI_ITEM), op: aiE(["add", "remove", "count"], "count sets the number"), qty: aiN("How many") }, ["item", "op", "qty"], "One line per item, 50 at most"), reason: aiE(["received", "found", "returned", "count", "damaged", "sample", "lost", "personal", "other"], "Why"), note: aiS("Short note for the history. Needed when the reason is other") }, need: ["lines", "reason"],
    async plan(c, a) {
      if (!a.lines.length || a.lines.length > 50) throw aiErr("Send 1 to 50 lines.");
      const items = await c.items(), lines = [], sum = [];
      for (const l of a.lines) { const it = aiFind(items, l.item); if (it.nt) throw aiErr(it.name + " isn't counted. set_supply with count_stock true starts counting it."); if (!(l.qty >= 0)) throw aiErr("Quantities can't be negative. Use op remove.");
        const op = { add: "inc", remove: "dec", count: "set" }[l.op], to = l.op === "count" ? l.qty : it.have == null ? null : it.have + (l.op === "add" ? l.qty : -l.qty);
        lines.push(Object.assign({ kind: it.kind, op, qty: l.qty, sku: it.sku, name: it.name, before: it.have }, it.kind === "store" ? { vid: it.id } : { id: it.id }));
        sum.push(it.name + aiKindTxt[it.kind] + ": " + (it.have == null ? "not counted" : it.have) + " → " + (to == null ? (l.op === "add" ? "+" : "−") + l.qty : Math.round(to * 100) / 100)); }
      return { path: "/api/x/inv/adjust", body: { reason: a.reason, note: a.note || "", key: c.key, lines }, n: lines.length, sum: sum.join("\n") + "\nReason: " + INV_REASONS[a.reason] + (a.note ? ", " + a.note : ""), undo: r => aiAdjUndo(r.entries), out: aiAdjOut,
        // a count that waits is saved as the difference, so what ships before the OK still comes off
        wait: b => Object.assign(b, { lines: b.lines.map(l => l.op !== "set" || l.before == null ? l : l.qty === l.before ? null : Object.assign({}, l, { op: l.qty > l.before ? "inc" : "dec", qty: Math.round(Math.abs(l.qty - l.before) * 100) / 100 }, l.kind === "pp" ? { box: l.box === true } : null)).filter(Boolean) }) };
    } },
  receive_po: { what: "Receive items on a purchase order: stock goes up and the PO shows what arrived. Costs aren't changed.",
    args: { po: aiS("Purchase order id (po-...) or its number"), lines: aiL({ sku: aiS("SKU on the PO"), qty: aiI("How many arrived") }, ["sku", "qty"], "What arrived") }, need: ["po", "lines"],
    async plan(c, a) {
      const p = await c.po(a.po), sum = [], lines = [];
      for (const l of a.lines) { const x = p.lines.find(y => y.sku === String(l.sku).trim().toUpperCase()); if (!x) throw aiErr(l.sku + " isn't on this PO. It has: " + p.lines.map(y => y.sku).join(", ")); if (!(l.qty > 0)) throw aiErr("Type how many arrived."); if (lines.some(y => y.sku === x.sku)) throw aiErr(x.sku + " is in the list twice."); lines.push({ sku: x.sku, qty: l.qty }); sum.push(l.qty + " × " + (x.name || x.sku) + " (" + (x.got || 0) + " of " + x.qty + " received before)"); }
      if (!lines.length) throw aiErr("Say what arrived.");
      return { path: "/api/x/inv2/po", body: { action: "receive", id: p.id, key: c.key, lines, cost: false }, n: lines.length, sum: "Receive on PO " + p.n + (p.vendor ? " from " + p.vendor : "") + ":\n" + sum.join("\n"),
        undo: async () => { const u = aiAdjUndo((await kvGet(c.env, "invlog", [])).filter(e => e.key === c.key)); return { type: "po", id: p.id, key: c.key, lines: u ? u.lines : [] }; }, out: r => ({ po: r.po, counted: r.counted, not_counted: r.notCounted }) };
    } },
  check_in_kits: { what: "Add kits that are already packed and on the shelf. Part counts aren't touched (use build_kits when parts were used now).", args: { kit: aiS("Kit SKU, such as MS-PK-STD"), qty: aiI("How many"), note: aiS("Note") }, need: ["kit", "qty"],
    async plan(c, a) { const it = await c.kit(a.kit); if (!(a.qty > 0 && a.qty <= 500)) throw aiErr("1 to 500 kits.");
      return { path: "/api/x/inv/adjust", body: { reason: "found", note: "Checked in kits" + (a.note ? ": " + a.note : ""), key: c.key, lines: [{ kind: "pp", id: it.id, op: "inc", qty: a.qty, sku: it.sku, name: it.name, box: true }] }, n: 1, sum: "Check in " + a.qty + " × " + it.name + " (" + it.have + " → " + (it.have + a.qty) + ")" + aiKitBox(it.id, a.qty), undo: r => aiAdjUndo(r.entries), out: aiAdjOut }; } },
  build_kits: { what: "Record kits just packed from loose parts: kits go up and their counted parts come off.", args: { kit: aiS("Kit SKU, such as MS-PK-ULT"), qty: aiI("How many kits"), use: aiSL("When a part has a choice (such as the cup's handle color), the SKU used") }, need: ["kit", "qty"],
    async plan(c, a) {
      const items = await c.items(), it = await c.kit(a.kit), def = items.defs.find(d => d.sku === it.id); if (!def) throw aiErr("That kit has no parts list."); if (!(a.qty > 0 && a.qty <= 500)) throw aiErr("1 to 500 kits.");
      const use = (a.use || []).map(s => s.toUpperCase()), lines = [{ kind: "pp", id: it.id, op: "inc", qty: a.qty, sku: it.sku, name: it.name, box: true }], sum = ["Build " + a.qty + " × " + it.name + " (" + it.have + " → " + (it.have + a.qty) + "). Parts used:"];
      for (const p of def.parts) { let sku = p.sku; if (p.any) { sku = p.any.find(s => use.includes(s.toUpperCase())); if (!sku) throw aiErr("Say which one was used for " + (p.label || "a part") + ", in use: " + p.any.join(" or ")); }
        const x = items.find(y => y.kind === "store" && y.sku && c27(y.sku) === c27(sku)), q = p.q * a.qty;
        if (!x || x.have == null) { sum.push(q + " × " + sku + " (not counted, left alone)"); continue; }
        const same = lines.find(l => l.vid === x.id); if (same) same.qty += q; else lines.push({ kind: "store", vid: x.id, op: "dec", qty: q, sku: x.sku, name: x.name, before: x.have }); sum.push(q + " × " + x.name + " (" + x.have + " → " + (x.have - q) + ")"); }
      return { path: "/api/x/inv/adjust", body: { reason: "kit", note: "Built " + a.qty + " × " + it.name, key: c.key, lines }, n: 1, sum: sum.join("\n") + aiKitBox(it.id, a.qty), undo: r => aiAdjUndo(r.entries), out: aiAdjOut };
    } },
  hold_stock: { what: "Hold stock for an order or a customer.", args: { item: aiS(AI_ITEM), qty: aiI("How many"), order: aiS("Order number"), for: aiS("Customer or person"), until: aiS("YYYY-MM-DD"), note: aiS("Note") }, need: ["item", "qty"],
    async plan(c, a) { const it = aiFind(await c.items(), a.item); if (it.kind !== "store") throw aiErr("Only store products can be held."); if (!a.order && !a.for) throw aiErr("Say which order or customer it's for.");
      return { path: "/api/x/inv2/hold", body: { vid: it.id, sku: it.sku, name: it.name, qty: a.qty, order: a.order, who: a.for, until: a.until, note: a.note }, n: 1, sum: "Hold " + a.qty + " × " + it.name + (a.order ? " for #" + a.order.replace(/^#/, "") : "") + (a.for ? " · " + a.for : "") + (a.until ? " until " + a.until : ""), undo: r => r.hold && { type: "call", path: "/api/x/inv2/hold", body: { action: "release", id: r.hold.id } }, out: r => ({ hold: r.hold }) }; } },
  release_hold: { what: "Release a stock hold.", args: { id: aiS("Hold id (h-...) from /api/x/inv2/hold") }, need: ["id"],
    async plan(c, a) { const l = (await c.get("/api/x/inv2/hold")).holds, h = (Array.isArray(l) ? l : Object.values(l || {})).find(x => x.id === a.id); if (!h) throw aiErr("That hold isn't there any more.", "not_found", 404);
      return { path: "/api/x/inv2/hold", body: { action: "release", id: a.id }, n: 1, sum: "Release the hold of " + h.qty + " × " + (h.name || h.sku) + (h.order ? " for #" + h.order : "") + (h.who ? " · " + h.who : ""), undo: () => ({ type: "call", path: "/api/x/inv2/hold", body: { vid: h.vid, sku: h.sku, name: h.name, qty: h.qty, order: h.order, who: h.who, until: h.until, note: h.note } }), out: () => ({}) }; } },
  draft_po: { what: "Make a draft purchase order, or change one that is still a draft. It isn't sent to anyone.", args: { id: aiS("Draft to change (po-...). Leave out for a new one"), vendor: aiS("Vendor"), lines: aiL({ item: aiS(AI_ITEM), qty: aiI("How many to order"), cost: aiN("Cost each, in dollars") }, ["item", "qty"], "All lines (replaces the draft's lines)"), eta: aiS("Expected date, YYYY-MM-DD"), note: aiS("Note") }, need: ["vendor", "lines"],
    async plan(c, a) {
      const old = a.id ? await c.po(a.id) : null; if (old && (old.sent || old.st !== "draft")) throw aiErr("PO " + old.n + " isn't a draft any more.", "not_draft", 409); if (!a.lines.length || a.lines.length > 100) throw aiErr("1 to 100 lines.");
      const items = await c.items(), lines = a.lines.map(l => { const it = aiFind(items, l.item); if (!(l.qty > 0)) throw aiErr("Type how many to order."); return { sku: it.sku, vid: it.kind === "store" ? it.id : "", name: it.name, qty: l.qty, cost: l.cost == null ? null : l.cost }; });
      return { path: "/api/x/inv2/po", body: { action: "save", id: old ? old.id : undefined, vendor: a.vendor, lines, eta: a.eta || (old && old.eta), note: a.note == null ? old && old.note : a.note, sent: false }, n: 0, sum: (old ? "Change draft PO " + old.n : "Draft a PO") + " for " + a.vendor + ":\n" + lines.map(l => l.qty + " × " + l.name + (l.cost == null ? "" : " at " + aiUsd(l.cost))).join("\n"),
        undo: r => old ? null : { type: "call", path: "/api/x/inv2/po", body: { action: "delete", id: r.po.id } }, out: r => ({ po: r.po }) };
    } },
  add_customer_note: { what: "Add a note or tags to a customer. What's there already stays.", args: { customer: aiS("Customer key: their email, or name|zip as listed in /api/x/custnote"), name: aiS("Customer name"), note: aiS("Text to add"), tags: aiSL("Tags to add") }, need: ["customer"],
    async plan(c, a) { const key = a.customer.trim().toLowerCase(), old = (await c.get("/api/x/custnote")).notes[key] || { tags: [], note: "" }; if (!a.note && !(a.tags || []).length) throw aiErr("Add a note or a tag.");
      const note = [old.note, a.note].filter(Boolean).join("\n"), tags = [...new Set([...(old.tags || []), ...(a.tags || [])])]; if (note.length > 1000 || tags.length > 8) throw aiErr("A customer has room for 1000 letters of notes and 8 tags. Now: " + (old.note || "").length + " and " + (old.tags || []).length + ".");
      return { path: "/api/x/custnote", body: { key, tags, note, name: a.name || old.name || "" }, n: 0, sum: "Note on " + key + ": " + [a.note, (a.tags || []).join(", ")].filter(Boolean).join(" · "), out: r => ({ customer: r.notes[key] }) }; } },
  add_case_note: { what: "Add a note to a return (RMA-...) or a carrier claim (CL-...).", args: { id: aiS("RMA-... or CL-..."), note: aiS("The note, 300 letters at most") }, need: ["id", "note"],
    async plan(c, a) { const cl = /^CL-/i.test(a.id); if (!cl && !/^RMA-/i.test(a.id)) throw aiErr("Use an RMA-... or CL-... id."); return { path: cl ? "/api/x/claim" : "/api/x/rma", body: { action: "note", id: a.id.toUpperCase(), note: a.note }, n: 0, sum: "Note on " + a.id.toUpperCase() + ": " + a.note }; } },
  mark_backordered: { what: "Mark orders as backordered, or take the mark off. No email is sent.", args: { orders: aiSL("Order numbers"), on: aiB("true = backordered"), note: aiS("Note") }, need: ["orders", "on"],
    async plan(c, a) { const o = a.orders.map(x => x.replace(/^#/, "")); if (!o.length) throw aiErr("Say which orders."); return { path: "/api/bomark", body: { orders: o, on: a.on, note: a.note, who: c.w.name }, n: o.length, sum: (a.on ? "Mark backordered: #" : "Take off the backorder mark: #") + o.join(", #") + (a.note ? " (" + a.note + ")" : ""), undo: () => ({ type: "call", path: "/api/bomark", body: { orders: o, on: !a.on, who: c.w.name } }), out: () => ({ orders: o }) }; } },
  get_rates: { what: "Compare shipping rates for an order that has no label yet. Saves the box and weight on the order in ShipStation. Buying is buy_label.", quiet: true,
    args: Object.assign({ shipment_id: aiS(AI_SID), ship_date: aiS("YYYY-MM-DD, today to 14 days out") }, aiDims), need: ["shipment_id", "weight_oz"],
    async plan(c, a) { return { path: "/api/ship/rates", body: { shipment_id: a.shipment_id, weight_oz: a.weight_oz, dims: { l: a.length, w: a.width, h: a.height }, ship_date: a.ship_date }, n: 0, sum: "Rates for " + a.shipment_id }; } },
  // ----- these wait for an Admin's OK -----
  buy_label: { ok: true, what: "Buy a shipping label at a rate from get_rates.", args: { shipment_id: aiS(AI_SID), rate_id: aiS("rate_id from get_rates"), boxes: aiSL("Names of the boxes used, so they come off the supplies count") }, need: ["shipment_id", "rate_id"],
    async plan(c, a) {
      const s = await c.ship(a.shipment_id); if (s.status !== "pending") throw aiErr("Order #" + s.number + " is " + String(s.status).replace(/_/g, " ") + ". A label may already exist.", "not_pending", 409); if (!/^se-\d+$/.test(a.rate_id)) throw aiErr("rate_id comes from get_rates.");
      const r = await ssSend(c.env, "GET", "/rates/" + a.rate_id); if (r.shipment_id && r.shipment_id !== a.shipment_id) throw aiErr("That rate belongs to a different order.");
      const amt = Math.round((money(r.shipping_amount) + money(r.insurance_amount) + money(r.confirmation_amount) + money(r.other_amount)) * 100) / 100, raw = await ssSend(c.env, "GET", "/shipments/" + a.shipment_id), t = s.ship_to || {}, pk = (s.packages || [])[0] || {};
      const intl = t.country && t.country !== "US", g = await guardCfg(c.env), warn = !intl && !/^[RW]/.test(String(s.number)) && g.over > 0 ? await guardNote33(c.env, raw, amt, g) : "";
      return { path: "/api/ship/buy", body: { shipment_id: a.shipment_id, rate_id: a.rate_id, expected_amount: amt, guard_ok: true, boxes: a.boxes || [], who: c.w.name }, n: 0, amt,
        sum: "Buy " + aiSvc(r.carrier_friendly_name || r.carrier_code, r.service_type || r.service_code) + " for " + aiUsd(amt) + "\n" + s.txt + "\n" + [t.line1, t.line2, t.city, t.state, t.zip, t.country].filter(Boolean).join(", ") + "\n" + Math.round((pk.weight_oz || 0) * 10) / 10 + " oz" + (pk.l ? ", " + [pk.l, pk.w, pk.h].join(" × ") + " in" : "") + " · customer paid " + aiUsd(s.shipping_paid) + " shipping\n" + aiQtyList(s.items || []) + (warn ? "\n⚠ " + warn : "") };
    } },
  void_label: { ok: true, what: "Void a label and ask for the refund.", args: { label_id: aiS("Label id (se-...)") }, need: ["label_id"],
    async plan(c, a) { if (!/^se-\d+$/.test(a.label_id)) throw aiErr("Label ids look like se-123."); const l = await ssSend(c.env, "GET", "/labels/" + a.label_id), s = l.shipment_id ? await c.ship(l.shipment_id).catch(() => null) : null;
      return { path: "/api/ship/void", body: { label_id: a.label_id }, n: 0, sum: "Void the " + (l.service_code || "").replace(/_/g, " ") + " label " + (l.tracking_number || a.label_id) + " (" + aiUsd(money(l.shipment_cost) + money(l.insurance_cost)) + ")" + (s ? "\n" + s.txt : "") }; } },
  buy_return_label: { ok: true, what: "Buy a return label (customer to the shop) for an order. Uses the cheapest rate unless you name a service. It isn't emailed.", args: Object.assign({ shipment_id: aiS(AI_SID), service: aiS("Part of a service name, such as UPS Ground") }, aiDims), need: ["shipment_id", "weight_oz"],
    async plan(c, a) { const s = await c.ship(a.shipment_id), q = await aiCall(c.env, c.ctx, c.w, "POST", "/api/ship/return/rates", { shipment_id: a.shipment_id, weight_oz: a.weight_oz, dims: { l: a.length, w: a.width, h: a.height } }); if (q.status >= 300) throw aiErr(q.body.message || q.body.error, q.body.error, q.status);
      const drop = q.body.ret_shipment_id ? { path: "/api/ship/return/cancel", body: { ret_shipment_id: q.body.ret_shipment_id } } : null, k = String(a.service || "").toLowerCase(), r = (q.body.rates || []).find(x => (x.carrier + " " + x.service).toLowerCase().includes(k));
      if (!r) { if (drop) await aiCall(c.env, c.ctx, c.w, "POST", drop.path, drop.body); throw aiErr("No rate" + (k ? " matches “" + a.service + "”" : "") + ". " + ((q.body.rates || []).map(x => x.carrier + " " + x.service + " " + aiUsd(x.amount)).join(", ") || (q.body.errors || []).join("; "))); }
      return { path: "/api/ship/return/buy", body: { rate_id: r.rate_id, expected_amount: r.amount, order: s.number, who: c.w.name }, no: drop, n: 0, amt: r.amount, sum: "Buy a return label: " + aiSvc(r.carrier, r.service) + " for " + aiUsd(r.amount) + "\n" + s.txt }; } },
  schedule_pickup: { ok: true, what: "Schedule a carrier pickup.", args: { label_ids: aiSL("Labels to pick up"), start: aiS("Window start, ISO time with offset"), end: aiS("Window end"), notes: aiS("Where the packages are") }, need: ["label_ids", "start", "end"],
    async plan(c, a) { const f = t => { const d = new Date(t); if (isNaN(d)) throw aiErr("Times look like 2026-12-22T13:00:00-08:00."); return new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d); };
      return { path: "/api/ship/pickup", body: { label_ids: a.label_ids, start: a.start, end: a.end, notes: a.notes, who: c.w.name }, n: 0, sum: "Schedule a pickup of " + a.label_ids.length + " package" + (a.label_ids.length === 1 ? "" : "s") + "\n" + f(a.start) + " to " + f(a.end) + (a.notes ? "\n" + a.notes : "") + "\nLabels: " + a.label_ids.join(", ") }; } },
  cancel_pickup: { ok: true, what: "Cancel a carrier pickup.", args: { pickup_id: aiS("From /api/ship/pickups") }, need: ["pickup_id"], async plan(c, a) { return { path: "/api/ship/pickup/cancel", body: { pickup_id: a.pickup_id }, n: 0, sum: "Cancel pickup " + a.pickup_id }; } },
  email_customer: { ok: true, what: "Email a customer from the station's address.", args: { to: aiS("Email address"), subject: aiS("Subject"), text: aiS("The whole message, plain text"), order: aiS("Order number"), attach_label: aiS("Label id of a return label to attach") }, need: ["to", "subject", "text"],
    async plan(c, a) { if (a.text.length > 10000 || a.subject.length > 200) throw aiErr("The email is too long."); return { path: "/api/mail", body: { to: a.to, subject: a.subject, text: a.text, order: (a.order || "").replace(/^#/, ""), kind: "claude", key: c.key, attach_label: a.attach_label, who: c.w.name }, n: 0, sum: "To: " + a.to + (a.order ? " (order #" + a.order.replace(/^#/, "") + ")" : "") + "\nSubject: " + a.subject + (a.attach_label ? "\nAttached: return label " + a.attach_label : "") + "\n\n" + a.text }; } },
  create_order: { ok: true, what: "Create a manual order that ships like any other.", args: { to: { type: "object", description: "Ship to", properties: { name: aiS("Name"), company: aiS("Company"), phone: aiS("Phone"), email: aiS("Email"), line1: aiS("Street"), line2: aiS("Apt or suite"), city: aiS("City"), state: aiS("State"), zip: aiS("ZIP"), country: aiS("2-letter country, US by default") }, required: ["name", "line1", "city", "zip"], additionalProperties: false }, items: aiL({ sku: aiS("SKU"), name: aiS("Name"), qty: aiI("How many"), price: aiN("Price each") }, ["sku", "qty"], "Items, 30 at most"), shipping_paid: aiN("Shipping the customer paid"), note: aiS("Note") }, need: ["to", "items"],
    async plan(c, a) { if (!a.items.length || a.items.length > 30) throw aiErr("1 to 30 items."); const to = Object.assign({}, a.to, { country: a.to.country || "US" }), items = a.items.map(i => ({ sku: i.sku, name: i.name || i.sku, qty: i.qty, price: i.price || 0 }));
      return { path: "/api/ship/manual", body: { to, items, note: a.note, ship: a.shipping_paid, who: c.w.name }, n: 0, sum: "Create an order for " + to.name + "\n" + [to.company, to.line1, to.line2, to.city, to.state, to.zip, to.country, to.phone, to.email].filter(Boolean).join(", ") + "\n" + aiQtyList(items) + (a.shipping_paid ? "\nShipping paid: " + aiUsd(a.shipping_paid) : "") + (a.note ? "\nNote: " + a.note : "") }; } },
  reship_order: { ok: true, what: "Create a free reship of an order.", args: { shipment_id: aiS(AI_SID), items: aiL({ sku: aiS("SKU on the order"), qty: aiI("How many") }, ["sku", "qty"], "Items to send again. Leave out for all"), reason: aiS("Why") }, need: ["shipment_id", "reason"],
    async plan(c, a) { const s = await c.ship(a.shipment_id); return { path: "/api/ship/reship", body: { shipment_id: a.shipment_id, items: a.items, reason: a.reason, who: c.w.name }, n: 0, sum: "Reship, free: " + s.txt + "\n" + aiQtyList(a.items || (s.items || []).map(i => ({ sku: i.sku, name: i.name, qty: i.qty }))) + "\nReason: " + a.reason }; } },
  warranty_order: { ok: true, what: "Create a free warranty order with replacement parts.", args: { shipment_id: aiS("Shipment id of the customer's original order"), parts: aiL({ sku: aiS("SKU"), name: aiS("Name"), qty: aiI("How many") }, ["sku", "qty"], "Parts to send"), reason: aiS("What went wrong"), note: aiS("Note") }, need: ["shipment_id", "parts", "reason"],
    async plan(c, a) { const s = await c.ship(a.shipment_id); return { path: "/api/x/warranty", body: { shipment_id: a.shipment_id, parts: a.parts, reason: a.reason, note: a.note }, n: 0, sum: "Warranty parts, free: " + s.txt + "\n" + aiQtyList(a.parts) + "\nReason: " + a.reason + (a.note ? "\nNote: " + a.note : "") }; } },
  split_order: { ok: true, what: "Split an order into more boxes.", args: { shipment_id: aiS(AI_SID), boxes: { type: "array", description: "One entry per new box", items: aiL({ item_id: aiS("From /api/ship/split"), qty: aiI("How many") }, ["item_id", "qty"], "Items that move to this box") } }, need: ["shipment_id", "boxes"],
    async plan(c, a) { const s = await c.ship(a.shipment_id), have = (await c.get("/api/ship/split?id=" + a.shipment_id)).items; const nm = x => { const i = have.find(y => y.item_id === x.item_id); if (!i) throw aiErr("Item " + x.item_id + " isn't on this order."); return x.qty + " × " + (i.name || i.sku); };
      return { path: "/api/ship/split", body: { shipment_id: a.shipment_id, boxes: a.boxes }, n: 0, sum: "Split " + s.txt + "\n" + a.boxes.map((b, i) => "New box " + (i + 1) + ": " + b.map(nm).join(", ")).join("\n") }; } },
  update_return: { ok: true, what: "Open, receive, close or reopen a return (RMA). Doesn't change counts or refund money.", args: { action: aiE(["create", "receive", "close", "reopen"], "What to do"), id: aiS("RMA-... (not for create)"), shipment_id: aiS("Original order, for create"), items: aiL({ sku: aiS("SKU"), name: aiS("Name"), qty: aiI("How many"), act: aiE(["restock", "repair", "scrap"], "For receive") }, ["sku", "qty"], "For create and receive"), reason: aiS("For create"), refund: aiS("Refund text, for close"), note: aiS("Note") }, need: ["action"],
    async plan(c, a) { const b = { action: a.action, id: a.id, note: a.note }; let t = a.id || ""; if (a.action === "create") { if (!a.shipment_id) throw aiErr("Give the original order's shipment_id."); const s = await c.ship(a.shipment_id), st = s.ship_to || {}; Object.assign(b, { order: s.number, sid: a.shipment_id, name: st.name, email: st.email, items: a.items, reason: a.reason }); t = s.txt; } else if (!a.id) throw aiErr("Give the RMA id.");
      if (a.action === "receive") b.outcomes = (a.items || []).map(i => ({ sku: i.sku, qty: i.qty, act: i.act || "restock", stock: false })); if (a.action === "close") b.refund = a.refund;
      return { path: "/api/x/rma", body: b, n: 0, sum: { create: "Open a return", receive: "Receive a return", close: "Close a return", reopen: "Reopen a return" }[a.action] + ": " + t + (a.items ? "\n" + a.items.map(i => i.qty + " × " + (i.name || i.sku) + (i.act ? " (" + i.act + ")" : "")).join("\n") : "") + [a.reason, a.refund, a.note].filter(Boolean).map(x => "\n" + x).join("") }; } },
  update_claim: { ok: true, what: "Open a carrier claim record or update one. The claim itself is filed on the carrier's site.", args: { action: aiE(["create", "filed", "paid", "denied", "reopen"], "What to do"), id: aiS("CL-... (not for create)"), shipment_id: aiS("The order, for create"), kind: aiE(["lost", "damaged"], "For create"), label_id: aiS("Label"), tracking: aiS("Tracking number"), carrier: aiS("Carrier"), value: aiN("Value claimed"), claim_no: aiS("Carrier's claim number, for filed"), amount: aiN("Paid amount, for paid"), note: aiS("Note") }, need: ["action"],
    async plan(c, a) { const b = { action: a.action, id: a.id, note: a.note, claimNo: a.claim_no, amount: a.amount }; let t = a.id || ""; if (a.action === "create") { if (!a.shipment_id) throw aiErr("Give the order's shipment_id."); const s = await c.ship(a.shipment_id), st = s.ship_to || {}; Object.assign(b, { order: s.number, sid: a.shipment_id, name: st.name, email: st.email, kind: a.kind, label_id: a.label_id, tracking: a.tracking, carrier: a.carrier, value: a.value, desc: a.note }); t = s.txt; } else if (!a.id) throw aiErr("Give the claim id.");
      return { path: "/api/x/claim", body: b, n: 0, sum: "Claim " + a.action + ": " + t + [a.kind, a.carrier, a.tracking, a.value != null ? "Value " + aiUsd(a.value) : "", a.claim_no, a.amount != null ? "Paid " + aiUsd(a.amount) : "", a.note].filter(Boolean).map(x => "\n" + x).join("") }; } },
  mark_intl_invoice: { ok: true, what: "Write on an international order that its shipping invoice was drafted, sent or paid.", args: { shipment_id: aiS(AI_SID), state: aiE(["DRAFT", "SENT", "PAID"], "State"), detail: aiS("Such as the amount and invoice number") }, need: ["shipment_id", "state"], async plan(c, a) { const s = await c.ship(a.shipment_id), line = clip(("INTL INVOICE " + a.state + " " + (a.detail || "")).trim().replace(/\s+/g, " "), 120); return { path: "/api/x/intlnote", body: { shipment_id: a.shipment_id, line }, n: 0, sum: s.txt + "\nAdd to the order's notes: " + line }; } },
  update_squarespace: { ok: true, what: "Send the station's counts to Squarespace (the Update Squarespace button).", args: {}, need: [], async plan() { return { path: "/api/x/inv/push", body: {}, n: 0, sum: "Update Squarespace with the station's counts" }; } },
  set_cost: { ok: true, what: "Change what one product costs you. (Selling prices are set in Squarespace, not here.)", args: { sku: aiS("SKU"), cost: aiN("Cost in dollars"), supplier: aiS("Supplier"), note: aiS("Note") }, need: ["sku", "cost"],
    async plan(c, a) { const sku = a.sku.trim().toUpperCase(), was = ((await c.get("/api/x/costs")).items || {})[sku]; return { path: "/api/x/inv/price", body: { sku, cost: a.cost, sup: a.supplier, note: a.note }, cmp: { path: "/api/x/costs", pick: ["items", sku], was }, n: 0, sum: "Cost of " + sku + ": " + (was == null ? "not set" : aiUsd(was)) + " → " + aiUsd(a.cost) + (a.supplier ? "\nSupplier: " + a.supplier : "") + (a.note ? "\n" + a.note : "") }; } },
  set_item: { ok: true, what: "Change one item's settings: reorder point and amount, lead days, buffer, count schedule, vendor, shelf.", args: { sku: aiS("SKU"), reorder_point: aiI("Reorder at"), reorder_qty: aiI("Order this many"), lead_days: aiI("Days to arrive"), buffer: aiI("Kept back from the website"), count_every_days: aiI("Count every this many days"), vendor: aiS("Vendor"), shelf: aiS("Shelf") }, need: ["sku"],
    async plan(c, a) { const sku = a.sku.trim().toUpperCase(), was = ((await c.get("/api/x/inv2/cfg")).cfg || {})[sku], cfg = Object.assign({}, was); for (const [k, f] of Object.entries({ reorder_point: "rp", reorder_qty: "rq", lead_days: "lead", buffer: "buf", count_every_days: "every", vendor: "vendor", shelf: "loc" })) if (a[k] != null) cfg[f] = a[k];
      return { path: "/api/x/inv2/cfg", body: { sku, sq: cfg.sq, cfg }, cmp: { path: "/api/x/inv2/cfg", pick: ["cfg", sku], was }, n: 0, sum: "Settings of " + sku + "\n" + Object.keys(a).filter(k => k !== "sku").map(k => k.replace(/_/g, " ") + ": " + a[k]).join("\n") }; } },
  set_supply: { ok: true, what: "Add a shipping supply or box, or change its settings. Its count is changed with adjust_counts.", args: { id: aiS("Existing supply id. Leave out for a new one"), name: aiS("Name"), low: aiN("Warn at this many"), box: aiS("Box preset it's used for"), per_label: aiN("Used per label"), lead_days: aiI("Days to arrive"), unit: aiS("Unit"), cost: aiN("Cost each"), count: aiN("Starting count, new ones only"), count_stock: aiB("false = comes with the product: kept for recipes and rates, never counted or shown as low") }, need: [],
    async plan(c, a) { const was = a.id ? ((await c.get("/api/supplies")).items || []).find(x => x.id === a.id) : null; if (a.id && !was) throw aiErr("No supply " + a.id + ".", "not_found", 404); if (!was && !a.name) throw aiErr("A new supply needs a name.");
      const it = Object.assign({}, was || { count: a.count || 0 }); for (const [k, f] of Object.entries({ name: "name", low: "low", box: "box", per_label: "perLabel", lead_days: "lead", unit: "unit", cost: "cost" })) if (a[k] != null) it[f] = a[k];
      if (a.count_stock != null) it.nt = !a.count_stock;
      return { path: "/api/supplies", body: { action: "save", items: [it], who: c.w.name }, n: 0, sum: (was ? "Change supply " + was.name : "Add supply " + a.name) + "\n" + Object.keys(a).filter(k => k !== "id" && !(was && k === "count")).map(k => k.replace(/_/g, " ") + ": " + a[k]).join("\n") }; } },
  change_setting: { ok: true, what: "Change a station setting: rules, customs, lowstock, pickup, protect, reorder, mail or recipes. Read it first with /api/setting?k=...", args: { setting: aiE(["rules", "customs", "lowstock", "pickup", "protect", "reorder", "mail", "recipes"], "Which"), value: { description: "The whole new value, in the same form as it is now" } }, need: ["setting", "value"],
    async plan(c, a) { const path = "/api/setting?k=" + a.setting, was = (await c.get(path)).value; if (JSON.stringify(a.value).length > 19000) throw aiErr("That's too long."); if (was != null && a.value != null && (typeof was !== typeof a.value || Array.isArray(was) !== Array.isArray(a.value))) throw aiErr("Keep the same form as the current value (" + (Array.isArray(was) ? "a list" : typeof was === "object" ? "an object" : "a " + typeof was) + ").");
      return { path, body: { value: a.value }, cmp: { path, pick: ["value"], was }, n: 0, sum: "Change the " + a.setting + " setting\n" + aiDiff(was, a.value) }; } },
  change_guardrails: { ok: true, what: "Change the label guardrails.", args: { over: aiN("Ask when a label costs this much more than the customer paid"), pct: aiN("and is over this % of the products"), big_buy: aiN("Packers need approval over this price"), idle: aiI("Sign out after this many idle minutes"), block: aiSL("Blocked services (the whole list)") }, need: [],
    async plan(c, a) { const was = await c.get("/api/x/guardcfg"), b = { over: a.over, pct: a.pct, bigBuy: a.big_buy, idle: a.idle, block: a.block }; return { path: "/api/x/guardcfg", body: b, cmp: { path: "/api/x/guardcfg", pick: [], was }, n: 0, sum: "Change label guardrails\n" + aiDiff(was, Object.assign({}, was, JSON.parse(JSON.stringify(b)))) }; } },
  create_preorder_batch: { ok: true, what: "Create a batch of pre-orders to invite. Nothing is emailed until send_preorder_emails.", args: { orders: aiSL("Pre-order numbers, 100 at most"), last_call: aiB("A last-call batch for people already invited"), note: aiS("Note") }, need: ["orders"], async plan(c, a) { return { path: "/api/x/po/batch", body: { action: "create", nums: a.orders, rec: !!a.last_call, note: a.note }, n: 0, sum: "Create a " + (a.last_call ? "last-call" : "pre-order") + " batch of " + a.orders.length + ": #" + a.orders.join(", #") }; } },
  send_preorder_emails: { ok: true, what: "Email a pre-order batch: invites or reminders, 25 at a time.", args: { batch: aiS("Batch id"), kind: aiE(["invite", "reminder"], "Which email"), orders: aiSL("Pre-order numbers in the batch, 25 at most") }, need: ["batch", "kind", "orders"],
    async plan(c, a) { const b = (await c.get("/api/x/po/batches")).batches.find(x => x.id === a.batch); if (!b) throw aiErr("Batch not found.", "not_found", 404); const p = b.people.filter(x => a.orders.map(String).includes(String(x.n))); if (!p.length || p.length > 25 || p.length !== new Set(a.orders).size) throw aiErr("Give 1 to 25 orders that are in this batch.");
      return { path: "/api/x/po/send", body: { id: b.id, kind: a.kind === "reminder" ? "r" : "i", nums: p.map(x => x.n) }, n: 0, sum: "Send " + p.length + " pre-order " + (b.rec ? "last-call " : "") + a.kind + " email" + (p.length === 1 ? "" : "s") + " (batch " + b.id + ")\n" + p.map(x => "#" + x.n + " " + (x.nm || "") + " · " + x.em).join("\n") }; } },
};
// Small check of the arguments against the action's own schema, so a typo is an error and not a silent skip
function aiCheck(sch, v, at) {
  const bad = m => { throw aiErr((at || "The request") + " " + m, "bad_args"); };
  if (sch.enum && !sch.enum.includes(v)) bad("must be one of: " + sch.enum.join(", "));
  if (sch.type === "string" && typeof v !== "string") bad("must be text");
  if ((sch.type === "number" || sch.type === "integer") && !(typeof v === "number" && isFinite(v) && (sch.type === "number" || Number.isInteger(v)))) bad("must be a " + (sch.type === "integer" ? "whole " : "") + "number");
  if (sch.type === "boolean" && typeof v !== "boolean") bad("must be true or false");
  if (sch.type === "array") { if (!Array.isArray(v)) bad("must be a list"); if (v.length > 200) bad("is too long"); v.forEach((x, i) => aiCheck(sch.items, x, (at ? at + " " : "") + "#" + (i + 1))); }
  if (sch.type === "object") { if (!v || typeof v !== "object" || Array.isArray(v)) bad("must be an object"); for (const k of sch.required || []) if (v[k] == null) bad("needs " + k);
    for (const k of Object.keys(v)) { if (!Object.prototype.hasOwnProperty.call(sch.properties, k)) bad("doesn't take “" + clip(k, 40) + "”. It takes: " + (Object.keys(sch.properties).join(", ") || "nothing")); if (v[k] == null) delete v[k]; else aiCheck(sch.properties[k], v[k], (at ? at + "." : "") + k); } }
}
const aiHas = name => Object.prototype.hasOwnProperty.call(AI_ACT, name);
const aiSchema = name => ({ type: "object", properties: Object.assign({}, AI_ACT[name].args, AI_ACT[name].quiet ? {} : { why: aiS("One sentence for the person who reads or approves this") }), required: AI_ACT[name].need, additionalProperties: false });
const aiReqOut = r => ({ id: r.id, action: r.action, summary: r.sum, why: r.why, status: { wait: "waiting for an OK", run: "running", ok: "done", fail: "failed", no: "declined", back: "withdrawn", expired: "expired, nobody approved it in time", unsure: "may or may not have run, check before asking again" }[r.st] || r.st, by: r.ok, asked: new Date(r.t).toISOString(), result: r.res });
// Claude asks for an action: run it now, or put it on the Approvals list
async function aiDo(env, ctx, w, name, args, key) {
  if (!aiHas(name)) throw aiErr("There's no action “" + clip(name, 40) + "”. GET /api/x/ai lists them.", "no_action", 404);
  if (!w.act) throw aiErr("This key can only look things up. An Admin can allow changes under Staff & roles > Claude & tools.", "look_only", 403);
  const A = AI_ACT[name], a = JSON.parse(JSON.stringify(args || {})); aiCheck(aiSchema(name), a); const why = clip(a.why, 400); delete a.why;
  const id = crypto.randomUUID(), ik = key ? w.kid + ":" + clip(key, 80) : "", sig = ik ? await sha256hex(name + JSON.stringify(a)) : "";
  if (ik) { const x = await aiStore(env, { op: "idem", k: ik, sig }); if (x) { if (x.sig !== sig) throw aiErr("That key was already used for a different request.", "key_reused", 409); if (x.res) return Object.assign({ repeat: true }, x.res); throw aiErr("The same request is still running, or stopped halfway. Check the history before trying again with a new key.", "in_progress", 409); } }
  let started = false;
  const save = async res => { if (ik) await aiStore(env, { op: "idemset", k: ik, sig, res }); return res; };
  try {
    let items; const c = { env, ctx, w, key: "ai-" + id, get: p => aiGet(env, ctx, w, p), items: async () => items || (items = await aiItems(env, ctx, w)), ship: async sid => { if (!/^se-\d+$/.test(sid)) throw aiErr("Shipment ids look like se-123. /api/lookup?code=<order number> finds it."); return aiShip(env, ctx, w, sid); },
      kit: async s => { const l = await c.items(), it = l.find(x => x.kind === "pp" && x.sku === String(s).trim().toUpperCase()); if (!it) throw aiErr("Kits: " + l.filter(x => x.kind === "pp").map(x => x.sku).join(", "), "bad_item"); return it; },
      po: async s => { const p = (await c.get("/api/x/inv2/po")).po.find(x => x.id === s || String(x.n) === String(s).replace(/^(PO|#)\s*/i, "")); if (!p) throw aiErr("No purchase order " + clip(s, 40) + ".", "not_found", 404); return p; } };
    const p = await A.plan(c, a), n = p.n || 0;
    const many = !A.ok && n > AI_MANY, busy = !A.ok && !many && n > 0 && (await aiStore(env, { op: "use", id: w.kid, n, max: AI_HOUR })).over;
    if (A.ok || many || busy) {
      const body = p.wait ? p.wait(p.body) : p.body; if (body.lines && !body.lines.length) return save({ status: "done", summary: p.sum, note: "The counts already match." });
      const r = await aiStore(env, { op: "ask", rec: { id, by: { id: w.kid, name: w.name }, action: name, why, sum: p.sum, amt: p.amt, path: p.path, body, cmp: p.cmp && Object.assign(p.cmp, { was: JSON.stringify(p.cmp.was) }), no: p.no || null, note: many ? "More than " + AI_MANY + " items at once" : busy ? "More than " + AI_HOUR + " items this hour" : "" } });
      if (r.error) throw aiErr("50 requests are already waiting. An Admin has to go through those first.", "too_many", 429);
      return save({ status: "waiting", id, summary: p.sum, message: "Nothing has changed yet. An Admin approves it in the station: https://meehl.work/#approvals (it waits 3 days)." });
    }
    started = true; const r = await aiCall(env, ctx, w, "POST", p.path, p.body, { sum: p.sum });
    if (r.status >= 300 || (r.body && r.body.ok === false)) { started = false; throw aiErr((r.body && (r.body.message || r.body.error)) || "The station answered " + r.status + ".", (r.body && r.body.error) || "failed", r.status >= 400 ? r.status : 409); }
    let undo = null; if (!A.quiet) { try { undo = p.undo ? await p.undo(r.body) : null; } catch (e) {} await aiStore(env, { op: "chg", rec: { id, by: { id: w.kid, name: w.name }, action: name, why, sum: p.sum, undo } }); }
    return save(Object.assign({ status: "done" }, A.quiet ? {} : { id, summary: p.sum, can_undo: !!undo }, { result: p.out ? p.out(r.body) : r.body }));
  } catch (e) { if (ik && !started) await aiStore(env, { op: "idemset", k: ik }); throw e; } // nothing ran: the same key may try again
}
// An Admin answers a request. Claimed first, so two taps or two people never run it twice.
async function aiAnswer(env, ctx, w, id, yes) {
  const c = await aiStore(env, { op: "claim", id, to: yes ? "run" : "no", who: w.name });
  if (c.error) throw aiErr(c.error === "not_found" ? "That request isn't there any more." : { ok: "It was already approved and done.", no: "It was already declined.", back: "Claude withdrew it.", expired: "It expired.", run: "It's running right now.", fail: "It already ran and failed.", unsure: "It was approved before, but its result never came back. Check before doing it again." }[c.st] || "It's already answered.", c.error, 409);
  const r = c.req, me = { id: "ai:" + r.by.id, kid: r.by.id, name: r.by.name, role: "admin", ai: true };
  if (!yes) { if (r.no) { try { await aiCall(env, ctx, me, "POST", r.no.path, r.no.body); } catch (e) {} } return { ok: true, status: "no" }; }
  const end = async (st, res) => { await aiStore(env, { op: "finish", id, st, res }); return { ok: st === "ok", status: st, result: res, message: st === "ok" ? undefined : res.message }; };
  if (r.cmp) { let v; try { v = await aiGet(env, ctx, me, r.cmp.path); for (const k of r.cmp.pick) v = v == null ? undefined : v[k]; } catch (e) { return end("fail", { message: "Couldn't read the current value, so nothing changed: " + e.message }); }
    if (JSON.stringify(v) !== r.cmp.was) return end("fail", { message: "It was changed by someone else after Claude asked, so nothing was done. Ask Claude to look again." }); }
  const x = await aiCall(env, ctx, me, "POST", r.path, r.body, { ok: w.name, sum: r.sum }); // if this throws, it stays "run" and later shows as unsure
  const b = x.body || {}; if (x.status >= 300 || b.ok === false) return end("fail", { message: clip(b.message || b.error || "The station answered " + x.status + ".", 400) });
  let undo = null; if (r.path === "/api/x/inv/adjust") undo = aiAdjUndo(b.entries); else if (r.path === "/api/x/inv2/po" && r.body.action === "receive") { const u = aiAdjUndo((await kvGet(env, "invlog", [])).filter(e => e.key === r.body.key)); undo = { type: "po", id: r.body.id, key: r.body.key, lines: u ? u.lines : [] }; }
  await aiStore(env, { op: "chg", rec: { id: r.id, by: r.by, ok: w.name, action: r.action, why: r.why, sum: r.sum, undo } });
  const small = {}; for (const [k, v] of Object.entries(b)) if (JSON.stringify(v === undefined ? null : v).length < 3000) small[k] = v; return end("ok", small);
}
async function aiUndo(env, ctx, w, id) {
  const c = await aiStore(env, { op: "undo", id, who: w.name, by: w.ai ? w.kid : undefined });
  if (c.error) throw aiErr({ not_found: "That change isn't there any more.", cant: "This change can't be undone from here.", already: "It was already undone." }[c.error] || c.error, c.error, 409);
  const u = c.chg.undo, key = "undo-" + id; let r = { status: 200, body: {} };
  try {
    if (u.type === "call") r = await aiCall(env, ctx, w, "POST", u.path, u.body, { sum: "Undo: " + c.chg.sum });
    else {
      if (u.lines.length) r = await aiCall(env, ctx, w, "POST", "/api/x/inv/adjust", { reason: "other", note: "Undid a change by " + clip(c.chg.by.name, 40), key, lines: u.lines }, { sum: "Undo: " + c.chg.sum });
      if (r.status < 300 && u.type === "po") { const all = await kvGet(env, "purch", {}), p = all[u.id], rec = p && (p.rec || []).find(x => x.key === u.key);
        if (rec) { for (const g of rec.lines) { const l = p.lines.find(x => x.sku === g.sku); if (l) l.got = Math.max(0, (l.got || 0) - g.qty); } p.rec = p.rec.filter(x => x !== rec); await kvPut(env, "purch", all); } }
    }
  } catch (e) { r = { status: 500, body: { message: e.message } }; }
  if (r.status >= 300) { await aiStore(env, { op: "unundo", id }); throw aiErr("Couldn't undo it: " + ((r.body && (r.body.message || r.body.error)) || r.status), "failed", 409); }
  return { ok: true, undone: c.chg.sum };
}
const aiChgOut = c => ({ id: c.id, t: c.t, by: c.by.name, ok: c.ok, action: c.action, sum: c.sum, why: c.why, can_undo: !!c.undo && !c.undone, undone: c.undone });
async function aiRoutes(req, env, ctx, url, w, b) {
  const op = url.pathname.slice("/api/x/ai".length), post = req.method === "POST";
  try {
    if (!op) return json({ name: w.name, can: w.ai && !w.act ? "look" : "look and change", lookups: AI_READ, how: "Look up: GET a path below. Change: POST /api/x/ai/do {action, args, key}; key is any text of yours that makes a retry safe. An action with needs_ok, or more than " + AI_MANY + " items at once, waits on the Approvals list; GET /api/x/ai/req?id=... shows the answer. Undo your own change: POST /api/x/ai/undo {id}. Withdraw a request: POST /api/x/ai/req {id, action: \"withdraw\"}.",
      actions: Object.fromEntries(Object.keys(AI_ACT).map(k => [k, { what: AI_ACT[k].what, needs_ok: !!AI_ACT[k].ok, args: aiSchema(k) }])) });
    if (!env.PRINTQ) return json({ error: "not_configured" }, 501);
    if (op === "/do" && post) { if (!w.ai) return json({ error: "ai_only", message: "This is for Claude and tools with their own key." }, 403); return json(await aiDo(env, ctx, w, String(b.action || ""), b.args, b.key)); }
    if (!w.ai && w.role !== "admin") return json({ error: "role", message: "Only an Admin can see and approve what Claude asks for." }, 403);
    if (op === "/req" && !post) {
      const id = clip(url.searchParams.get("id") || "", 40), by = w.ai ? w.kid : undefined, reqs = await aiStore(env, { op: "reqs", by, id: id || undefined });
      if (w.ai) return json({ requests: reqs.map(aiReqOut), changes: id ? undefined : (await aiStore(env, { op: "chgs", by, n: 50 })).map(aiChgOut) });
      const waiting = reqs.filter(r => r.st === "wait").length; if (url.searchParams.get("count")) return json({ waiting });
      return json({ waiting, requests: reqs.map(r => ({ id: r.id, t: r.t, exp: r.exp, by: r.by.name, action: r.action, sum: r.sum, why: r.why, note: r.note, st: r.st, ok: r.ok, at: r.at, msg: r.st === "fail" && r.res ? r.res.message : "" })), changes: (await aiStore(env, { op: "chgs" })).map(aiChgOut) });
    }
    if (op === "/req" && post) {
      const id = clip(b.id, 40);
      if (w.ai) { if (b.action !== "withdraw") return json({ error: "role", message: "Only a person who is an Admin can approve." }, 403); const c = await aiStore(env, { op: "claim", id, to: "back", who: w.name, by: w.kid }); if (c.error) throw aiErr("That request isn't waiting any more.", c.error, 409); return json({ ok: true, status: "withdrawn" }); }
      if (b.action !== "ok" && b.action !== "no") return json({ error: "bad_action" }, 400);
      const [r0] = await aiStore(env, { op: "reqs", id }); AUDX.set(req, { ref: "", act: b.action === "ok" ? "approved" : "declined", sum: r0 ? clip(r0.by.name + ": " + r0.sum, 300) : "" });
      return json(await aiAnswer(env, ctx, w, id, b.action === "ok"));
    }
    if (op === "/undo" && post) { if (w.ai && !w.act) throw aiErr("This key can only look things up.", "look_only", 403); const u = await aiUndo(env, ctx, w, clip(b.id, 40)); AUDX.set(req, { ref: "", sum: clip(u.undone, 300) }); return json(u); }
    return json({ error: "not_found" }, 404);
  } catch (e) { return json({ error: e.ai || "server_error", message: clip(String(e.message || e), 600) }, e.status >= 400 && e.status < 600 && e.status !== 401 ? e.status : 500); }
}
