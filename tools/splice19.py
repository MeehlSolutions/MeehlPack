# Phase 19: order payment details. Idempotent: replaces its own blocks each build.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server19.js").read().strip()
a, b = "// ===== Phase 19: order payment details =====", "// ===== Phase 19 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
hook_old = 'const res = url.pathname.startsWith("/api/x/pq/") ?'
hook_new = 'const res = url.pathname === "/api/x/pay" ? withCors(await pay19(req, env, url), corsHeaders(req, env)) : url.pathname.startsWith("/api/x/pq/") ?'
if hook_new not in s:
    assert s.count(hook_old) == 1, "pay hook anchor missing"; s = s.replace(hook_old, hook_new)
# client: own <script> at the end of the station page (after the main script, so it wraps orderExtras last)
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index(";\n", i)
h = json.loads(s[i:j]); M = "<script id=\"phase19\">"
if M in h:
    x = h.index(M); y = h.index("</script>", x) + len("</script>"); h = h[:x] + h[y:].lstrip("\n")
k = h.rindex("</body>"); h = h[:k] + M + "\n" + open("src/phase19.src.js").read() + "\n</script>\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + s[j:]
open(p, "w").write(s); print("spliced phase19")
