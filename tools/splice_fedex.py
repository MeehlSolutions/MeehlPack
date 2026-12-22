# FedEx pickups: the station's FedEx labels come from ShipStation's own FedEx account ("fedex_walleted", se-5298014),
# and ShipStation doesn't schedule US pickups for it (every try came back "Invalid field value in the input" 400).
# The Pickups tab now says so and helps with a drop-off instead, and the server stops the request before it's sent.
# Idempotent. Run after the other splices.
import json, sys
p = sys.argv[1]; s = open(p).read()
def rep(src, old, new, what):
    if new in src: return src
    assert src.count(old) == 1, "anchor: " + what + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)

# server: one check on the picked labels, before any ship-from work
s = rep(s, "      // carriers need a first AND last name and a location note: fill them in",
"""      let fxLab = null; try { fxLab = await ssSend(env, "GET", "/labels/" + ids[0]); } catch (e) {}
      if (fxLab && fxLab.carrier_code === "fedex_walleted") return json({ error: "fedex_no_pickup", message: "ShipStation can't schedule pickups for its FedEx labels. Drop these off at a FedEx location." }, 400);
      // carriers need a first AND last name and a location note: fill them in""", "pickup server")

# station page
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
h = rep(h, ', "se-5298014":"FedEx may charge a pickup fee for Ground; Express pickups are usually free." };', """ };
const PU_NOPICK="se-5298014"; // ShipStation's FedEx account: no US pickups
function puFedex(c,e){
  const b=el("div","note-box"); b.style.marginTop="12px"; b.append(el("b",null,"Drop these off at FedEx. "), el("span",null,"These labels are on ShipStation's FedEx account, and ShipStation can't schedule pickups for it.")); c.append(b);
  c.append(el("p","hint","Don't add them to a pickup booked on another FedEx account: ShipStation says that costs $4.00 per package."));
  const list=e.list.filter(x=>PU.sel.has(x.label_id)&&x.tracking);
  const r=el("div","row"); r.style.cssText="flex-wrap:wrap;gap:8px;margin-top:10px";
  const a=el("a","btn","Find a FedEx drop-off"); a.href="https://local.fedex.com/en-us/or/hillsboro"; a.target="_blank"; a.rel="noopener"; a.style.textDecoration="none"; r.append(a);
  const cp=el("button","btn ghost sm","Copy "+list.length+" tracking number"+(list.length===1?"":"s")); cp.type="button"; cp.disabled=!list.length;
  cp.onclick=()=>navigator.clipboard.writeText(list.map(x=>x.tracking).join("\\n")).then(()=>MC.toast("Copied","ok")).catch(()=>MC.toast("Couldn't copy","bad")); r.append(cp); c.append(r);
}""", "fees")
h = rep(h, "    // window + notes\n    const wr=", "    if(e.id===PU_NOPICK) puFedex(c,e); else {\n    // window + notes\n    const wr=", "window start")
h = rep(h, """    if(!(ct&&ct.phone)) c.append(el("p","hint","Add the pickup contact above to schedule."));
  }""", """    if(!(ct&&ct.phone)) c.append(el("p","hint","Add the pickup contact above to schedule."));
    }
  }""", "window end")
# open on a carrier that can be scheduled when there is one
h = rep(h, "PU.carrier=[...by.keys()].find(k=>!/USPS/.test(by.get(k).name)) ||", "PU.carrier=[...by.keys()].find(k=>k!==PU_NOPICK&&!/USPS/.test(by.get(k).name)) || [...by.keys()].find(k=>k!==PU_NOPICK) ||", "default carrier")
h = rep(h, 'el("button","btn ghost sm","Schedule pickup"); pb.type', 'el("button","btn ghost sm",e.id===PU_NOPICK?"Drop-off info":"Schedule pickup"); pb.type', "end of day button")
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced fedex")
