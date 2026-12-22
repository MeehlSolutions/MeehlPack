// ===== Phase 37: kit boxes come off when kits are added =====
// Patrick, Dec 21: "we don't actually take the box out when we generate the label for the kits. We take the box out of
// the count when we add the kits to inventory. Because the boxes are already used and sitting on the shelf at that point."
// Every Standard or Ultimate kit added takes one 8x8x6 off (matched by supply id, so renaming the box is fine). The kit's
// label still uses the box for its size, weight and cost, but takes none off. Taking kits off never gives a box back.
const KITBOX37 = "8x8x6", KITS37 = /^MS-PK-(STD|ULT)$/;
// one box per kit off "st" (the supplies doc); returns the history line, or null when there's nothing to count
function kitBoxTake37(st, n, sku, who, t, key) {
  const it = st && (st.items || []).find(x => x.id === KITBOX37); if (!it || it.nt || !(n > 0)) return null;
  const before = +it.count || 0; it.count = Math.max(0, before - n); const note = "Boxes for " + n + " × " + sku + " added";
  st.log = st.log || []; st.log.push({ t, id: it.id, d: it.count - before, what: note, who });
  return { t, key, who, kind: "sup", id: it.id, sku: "", name: clip(it.name, 120), op: "dec", qty: n, before, after: it.count, reason: "kit", note, src: "kit" };
}
// kits added on the Stock tab (/api/prepack: check in, build, or a count that went up because kits were made)
async function kitBoxAdd37(env, n, sku, who) {
  if (!(n > 0) || !KITS37.test(sku)) return;
  const st = await kvGet(env, "supplies", null), e = kitBoxTake37(st, n, sku, who, Date.now(), "kitbox-" + crypto.randomUUID()); if (!e) return;
  st.log = st.log.slice(-600); await kvPut(env, "supplies", st); await invLogAdd(env, [e]);
}
// how many boxes on a label hold a pre-built kit
const kitQty37 = s => { try { return lines27(s).reduce((a, l) => a + (kit27(l.u) ? l.q : 0), 0); } catch (e) { return 0; } };
// One time: the kit recipes named a box that isn't on the box list ("Kit / small box"); it's the 8x8x6 (Patrick, Dec 21)
async function kitRecipes37(env) {
  if (!env.PACK_KV || (await kvGet(env, "kitbox37", null))) return null;
  const presets = await kvGet(env, "presets", null); if (!Array.isArray(presets) || !presets.some(p => p && p.name === "8x8x6") || presets.some(p => p && /^kit \/ small box$/i.test(p.name))) return null;
  let n = 0; const rec = await kvGet(env, "set:recipes", null), old = /^kit \/ small box$/i;
  if (rec && Array.isArray(rec.items)) {
    for (const x of rec.items) for (const b of x.boxes || []) if (old.test(b.box)) { b.box = "8x8x6"; n++; }
    if (rec.boxUse) for (const k of Object.keys(rec.boxUse)) if (old.test(k)) { if (!rec.boxUse["8x8x6"]) rec.boxUse["8x8x6"] = rec.boxUse[k]; delete rec.boxUse[k]; n++; }
    if (n) await kvPut(env, "set:recipes", rec);
  }
  const txt = await kvGet(env, "profiles", null); if (typeof txt === "string" && /kit \/ small box/i.test(txt)) await kvPut(env, "profiles", txt.replace(/kit \/ small box/gi, "8x8x6"));
  await kvPut(env, "kitbox37", { t: Date.now(), n }); return n;
}
// ===== Phase 37 end =====
