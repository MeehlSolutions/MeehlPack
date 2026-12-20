// ===== Phase 31: Refresh asks ShipStation to pull new store orders =====
// Patrick (Dec 20): "When we refresh can that call ShipStation to pull from Squarespace as well?"
// The v2 API has no store refresh, so this uses the v1 call POST /stores/refreshstore (no storeId = every store),
// which needs the v1 API key + secret (secrets SHIPSTATION_V1_KEY, SHIPSTATION_V1_SECRET). At most one pull a minute;
// the last pull time is kept in KV "sspull1" so every device shares it.
const SSPULL_GAP = 60000;
async function ssPull31(env) {
  const now = Date.now();
  const last = (await env.PACK_KV.get("sspull1", "json").catch(() => null)) || {};
  if (!env.SHIPSTATION_V1_KEY || !env.SHIPSTATION_V1_SECRET) return { ok: false, error: "no_v1_key", last: last.t || 0 };
  if (last.t && now - last.t < SSPULL_GAP) return { ok: true, skipped: true, last: last.t, next: last.t + SSPULL_GAP };
  await env.PACK_KV.put("sspull1", JSON.stringify({ t: now }));
  let r, body = {};
  try {
    r = await fetch("https://ssapi.shipstation.com/stores/refreshstore", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Basic " + btoa(env.SHIPSTATION_V1_KEY + ":" + env.SHIPSTATION_V1_SECRET) },
      body: "{}",
    });
    body = await r.json().catch(() => ({}));
  } catch (e) {
    await env.PACK_KV.put("sspull1", JSON.stringify({ t: last.t || 0 }));
    return { ok: false, error: "network", message: String(e && e.message || e), last: last.t || 0 };
  }
  if (!r.ok) {
    await env.PACK_KV.put("sspull1", JSON.stringify({ t: last.t || 0 }));
    return { ok: false, error: r.status === 401 ? "bad_v1_key" : "ss_" + r.status, message: body.message || body.Message || "", last: last.t || 0 };
  }
  return { ok: true, started: true, last: now, message: body.message || "" };
}
async function ssPullRoute31(req, env) {
  if (!pinOk(req, env)) return json({ error: "bad_pin" }, 401);
  if (req.method === "GET") { const last = (await env.PACK_KV.get("sspull1", "json").catch(() => null)) || {}; return json({ last: last.t || 0, configured: !!(env.SHIPSTATION_V1_KEY && env.SHIPSTATION_V1_SECRET) }); }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  return json(await ssPull31(env));
}
// ===== Phase 31 end =====
