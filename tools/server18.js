// ===== Phase 18: shared print queue =====
// Phones and other computers send prints here; the station PC ("prints for everyone") polls, prints through QZ Tray
// and reports back. One Durable Object instance ("main") holds the queue so every device sees the same jobs at once.
export class PrintQueue {
  constructor(state) { this.st = state.storage; }
  async fetch(req) {
    const u = new URL(req.url); const op = u.pathname.slice(1);
    const b = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const now = Date.now(); const J = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "content-type": "application/json" } });
    const meta = (await this.st.get("meta")) || { jobs: [], station: null };
    const pub = j => ({ id: j.id, kind: j.kind, desc: j.desc, who: j.who, t: j.t, st: j.st, err: j.err || "", by: j.by || "", doneAt: j.doneAt || 0 });
    const stationInfo = () => meta.station ? { name: meta.station.name, who: meta.station.who, seen: meta.station.seen, online: now - meta.station.seen < 20000, qz: !!meta.station.qz } : null;
    const dropData = async j => { for (let i = 0; i < (j.chunks || 0); i++) await this.st.delete("d:" + j.id + ":" + i); j.chunks = 0; };
    // keep the last 2 days, at most 200 jobs
    const keep = [];
    for (const j of meta.jobs) { if (now - j.t > 2 * 86400000) { await dropData(j); continue; } keep.push(j); }
    while (keep.length > 200) await dropData(keep.shift());
    meta.jobs = keep;
    const save = () => this.st.put("meta", meta);
    if (op === "add") {
      const data = String(b.data || ""); if (!data) return J({ error: "empty" }, 400);
      if (data.length > 40e6) return J({ error: "too_big", message: "That print job is too big to send to the station PC." }, 413);
      const id = now.toString(36) + Math.random().toString(36).slice(2, 7); const CH = 900000; const n = Math.ceil(data.length / CH);
      for (let i = 0; i < n; i++) await this.st.put("d:" + id + ":" + i, data.slice(i * CH, (i + 1) * CH));
      const j = { id, kind: b.kind === "items" ? "items" : "pdf", desc: String(b.desc || "").slice(0, 120), who: String(b.who || "").slice(0, 40), from: String(b.from || "").slice(0, 60), t: now, st: "new", chunks: n, tries: 0 };
      meta.jobs.push(j); await save();
      return J({ ok: true, id, station: stationInfo() });
    }
    if (op === "status") { const ids = new Set(b.ids || []); return J({ jobs: meta.jobs.filter(j => ids.has(j.id)).map(pub), station: stationInfo() }); }
    if (op === "list") return J({ jobs: meta.jobs.slice(-40).reverse().map(pub), station: stationInfo() });
    if (op === "next") {
      // the station's heartbeat; hands out the oldest job (a job not confirmed within 60 s is offered again, 3 tries)
      meta.station = { name: String(b.name || "Station PC").slice(0, 40), who: String(b.who || "").slice(0, 40), seen: now, qz: !!b.qz };
      let job = null;
      for (const j of meta.jobs) {
        if (!(j.st === "new" || (j.st === "sent" && now - j.claimed > 60000))) continue;
        if (j.tries >= 3) { j.st = "failed"; j.err = j.err || "The station PC didn't confirm it after 3 tries."; await dropData(j); continue; }
        j.st = "sent"; j.claimed = now; j.tries++; j.by = meta.station.name;
        let data = ""; for (let i = 0; i < j.chunks; i++) data += (await this.st.get("d:" + j.id + ":" + i)) || "";
        job = Object.assign(pub(j), { data }); break;
      }
      await save(); return J({ job, station: stationInfo() });
    }
    if (op === "done") {
      const j = meta.jobs.find(x => x.id === b.id); if (!j) return J({ error: "not_found" }, 404);
      j.st = b.ok ? "done" : "failed"; j.err = b.ok ? "" : String(b.err || "Print failed").slice(0, 200); j.doneAt = now; await dropData(j); await save();
      return J({ ok: true });
    }
    if (op === "cancel") {
      const j = meta.jobs.find(x => x.id === b.id); if (!j) return J({ error: "not_found" }, 404);
      if (j.st === "new" || j.st === "sent") { j.st = "cancelled"; j.doneAt = now; await dropData(j); await save(); }
      return J({ ok: true });
    }
    return J({ error: "bad_op" }, 404);
  }
}
async function pq18(req, env, url) {
  const w = whoOf(req); if (!w) return json({ error: "bad_pin" }, 401);
  if (!env.PRINTQ) return json({ error: "no_queue", message: "The print queue isn't set up on the server." }, 503);
  const op = url.pathname.slice("/api/x/pq/".length);
  if (!["add", "status", "list", "next", "done", "cancel"].includes(op)) return json({ error: "not_found" }, 404);
  const b = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  if (op === "add" || op === "next") b.who = w.name;
  const stub = env.PRINTQ.get(env.PRINTQ.idFromName("main"));
  const r = await stub.fetch("https://pq/" + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
// ===== Phase 18 end =====
