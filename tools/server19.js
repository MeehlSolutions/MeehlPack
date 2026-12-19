// ===== Phase 19: order payment details =====
// GET /api/x/pay?sid=<shipment id>&n=<order #>: everything about what the customer paid.
// ShipStation shipment (items, unit prices, shipping, tax, amount paid) plus, for website orders,
// the Squarespace order (subtotal, discounts and codes, shipping lines, tax, refunds, grand total).
async function pay19(req, env, url) {
  const w = whoOf(req); if (!w) return json({ error: "bad_pin" }, 401);
  const sid = clip(url.searchParams.get("sid"), 40); let n = clip(url.searchParams.get("n"), 30).replace(/^#/, "").trim();
  const out = { ss: null, sq: null, sqErr: null };
  const m2 = v => Math.round(amt(v) * 100) / 100;
  if (sid && /^se-\d+$/.test(sid) && env.SHIPSTATION_API_KEY) {
    try {
      const s = await ssSend(env, "GET", "/shipments/" + encodeURIComponent(sid));
      n = n || String(s.shipment_number || "");
      const items = (s.items || []).map(i => ({ sku: clip(i.sku, 60), name: clip(i.name, 160), qty: i.quantity || 1, price: m2(i.unit_price), tax: m2(i.tax_amount), ship: m2(i.shipping_amount),
        opts: (i.options || []).map(o => clip((o.name ? o.name + ": " : "") + (o.value || ""), 80)).filter(Boolean).slice(0, 8) }));
      out.ss = { number: s.shipment_number || "", status: s.shipment_status || "", store: s.store_id || "", order_date: s.order_date || s.created_at || "", created: s.created_at || "",
        amount_paid: m2(s.amount_paid), shipping_paid: m2(s.shipping_paid), tax_paid: m2(s.tax_paid), requested: s.requested_shipment_service || "",
        items, items_total: Math.round(items.reduce((a, i) => a + (i.price > 0 ? i.price * i.qty : 0), 0) * 100) / 100,
        email: clip(s.ship_to && s.ship_to.email, 80), phone: clip(s.ship_to && s.ship_to.phone, 30), internal: clip(s.internal_notes, 600), notes: clip(s.notes_from_buyer, 600) };
    } catch (e) { out.ssErr = String(e.message || e).slice(0, 200); }
  }
  // website order: find its Squarespace id in the customer index (month shards), then read the order
  if (/^\d{1,7}$/.test(n) && env.SQUARESPACE_API_KEY && env.PACK_KV) {
    try {
      let oid = (await env.PACK_KV.get("pay:sq:" + n)) || "";
      if (!oid) {
        const meta = await custMeta(env); const months = (meta && meta.months || []).slice();
        const d = out.ss && out.ss.order_date ? out.ss.order_date.slice(0, 7) : "";
        // look in the order's month (and its neighbours) first, then the rest, newest first
        const near = d ? months.filter(m => Math.abs((+m.slice(0, 4) * 12 + +m.slice(5, 7)) - (+d.slice(0, 4) * 12 + +d.slice(5, 7))) <= 1) : [];
        const order = near.concat(months.filter(m => !near.includes(m)).reverse());
        const needle = '"n":"' + n + '"';
        for (const m of order.slice(0, 40)) {
          const txt = await env.PACK_KV.get("cust:m:" + m); if (!txt || txt.indexOf(needle) < 0) continue;
          for (const ln of txt.split("\n")) if (ln.startsWith("sq:") && ln.includes(needle) && ln.includes('"src":"web"')) { oid = ln.slice(3, ln.indexOf("\t")); break; }
          if (oid) break;
        }
        if (oid) await env.PACK_KV.put("pay:sq:" + n, oid, { expirationTtl: 86400 * 60 });
      }
      if (oid) {
        const r = await fetch(SQ_ORD + "/" + encodeURIComponent(oid), { headers: { authorization: "Bearer " + env.SQUARESPACE_API_KEY, "user-agent": "MeehlPackStation/1.0" } });
        const o = await r.json().catch(() => null);
        if (!r.ok || !o) out.sqErr = r.status === 401 || r.status === 403 ? "no_permission" : "HTTP " + r.status;
        else {
          const mv = v => v && v.value != null ? Math.round((+v.value || 0) * 100) / 100 : 0;
          const ad = a => a ? { name: clip([a.firstName, a.lastName].filter(Boolean).join(" "), 80), line1: clip(a.address1, 120), line2: clip(a.address2, 120), city: clip(a.city, 60), state: clip(a.state || a.region, 40), zip: clip(a.postalCode, 20), country: clip(a.countryCode, 4), phone: clip(a.phone || a.phoneNumber, 30) } : null;
          out.sq = { id: o.id, number: String(o.orderNumber || ""), created: o.createdOn || "", modified: o.modifiedOn || "", channel: clip(o.channelName || o.channel, 40), test: !!o.testmode,
            email: clip(o.customerEmail, 100), status: clip(o.fulfillmentStatus, 30), fulfilled: o.fulfilledOn || "",
            subtotal: mv(o.subtotal), shipping: mv(o.shippingTotal), discount: mv(o.discountTotal), tax: mv(o.taxTotal), refunded: mv(o.refundedTotal), total: mv(o.grandTotal),
            taxMode: clip(o.priceTaxInterpretation, 20), currency: (o.grandTotal && o.grandTotal.currency) || "USD",
            lines: (o.lineItems || []).map(i => ({ sku: clip(i.sku, 60), name: clip(i.productName, 160), qty: i.quantity || 1, price: mv(i.unitPricePaid), type: clip(i.lineItemType, 30),
              opts: (i.variantOptions || []).map(v => clip((v.optionName ? v.optionName + ": " : "") + (v.value || ""), 80)).concat((i.customizations || []).map(c => clip((c.label ? c.label + ": " : "") + (c.value || ""), 120))).filter(Boolean).slice(0, 10) })),
            discounts: (o.discountLines || []).map(x => ({ name: clip(x.name || x.description, 120), code: clip(x.promoCode, 60), amount: mv(x.amount) })),
            shipLines: (o.shippingLines || []).map(x => ({ method: clip(x.method, 120), amount: mv(x.amount) })),
            billing: ad(o.billingAddress), shipping_to: ad(o.shippingAddress),
            form: (o.formSubmission || []).map(f => ({ label: clip(f.label, 80), value: clip(f.value, 300) })).slice(0, 20),
            notes: (o.internalNotes || []).map(x => clip(x.content, 400)).filter(Boolean).slice(0, 10),
            fulfillments: (o.fulfillments || []).map(f => ({ date: f.shipDate || "", carrier: clip(f.carrierName, 60), service: clip(f.service, 100), tracking: clip(f.trackingNumber, 60) })).slice(0, 10) };
        }
      } else out.sqErr = "not_found";
    } catch (e) { out.sqErr = String(e.message || e).slice(0, 200); }
  }
  return json(out);
}
// ===== Phase 19 end =====
