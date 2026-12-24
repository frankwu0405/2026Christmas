#!/usr/bin/env python3
"""Christmas Town regression harness — prototype (static tier, no browser).

Usage (from repo root or anywhere):
  python3 tools/check.py [--repo PATH] [--json] [--pages] [--exec] [--golden FILE]
  (--repo defaults to the repo containing this script)

Default tier is pure file parsing: build consistency, asset existence,
GLB/clip inventory, spot/tour/music registries, collider-push census,
memories API contract. It never executes repo code.
  --exec   also run node --check on extracted scripts, tools/build_multiplayer.py
           --check, and node multiplayer/test_mp.mjs (trusted-repo context only).
  --pages  also fetch the GitHub Pages copies and byte-compare with the tree.
  --golden compare registries against a golden JSON (write one with --write-golden).

Exit 0 = all FAIL-level checks pass (WARNs allowed), 1 otherwise.
"""
import argparse, hashlib, json, re, struct, sys
from collections import Counter
from pathlib import Path

R = []  # (level, name, detail)
def ok(name, detail=""): R.append(("PASS", name, detail))
def warn(name, detail=""): R.append(("WARN", name, detail))
def fail(name, detail=""): R.append(("FAIL", name, detail))
def check(cond, name, detail=""):
    (ok if cond else fail)(name, detail); return cond

def glb_info(p: Path):
    """Parse GLB header + JSON chunk only (no decode). Returns dict or raises."""
    data = p.read_bytes()
    if len(data) < 20 or data[:4] != b"glTF":
        raise ValueError("bad magic")
    ver, length = struct.unpack_from("<II", data, 4)
    if length != len(data):
        raise ValueError(f"header length {length} != file size {len(data)}")
    clen, ctype = struct.unpack_from("<II", data, 12)
    if ctype != 0x4E4F534A:  # 'JSON'
        raise ValueError("first chunk not JSON")
    g = json.loads(data[20:20 + clen])
    ext_uri = [i.get("uri") for i in g.get("images", []) if i.get("uri") and not i["uri"].startswith("data:")]
    ext_uri += [b.get("uri") for b in g.get("buffers", []) if b.get("uri") and not b["uri"].startswith("data:")]
    return {
        "bytes": len(data), "version": ver,
        "clips": [a.get("name", "") for a in g.get("animations", [])],
        "nodes": [n.get("name", "") for n in g.get("nodes", [])],
        "meshes": len(g.get("meshes", [])), "skins": len(g.get("skins", [])),
        "extensions": g.get("extensionsUsed", []), "external_uris": ext_uri,
    }

def quoted_map(src, name):
    m = re.search(name + r"\s*=\s*\{([^}]*)\}", src)
    return dict(re.findall(r"(\w+):\s*'([^']+)'", m.group(1))) if m else {}

def main():
    ap = argparse.ArgumentParser()
    here = Path(__file__).resolve().parent.parent
    ap.add_argument("--repo", default=str(here if (here / "street/src.html").exists()
                                         else Path.home() / "workspace/repos/2026Christmas"))
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--pages", action="store_true")
    ap.add_argument("--exec", action="store_true", dest="exec_")
    ap.add_argument("--golden"); ap.add_argument("--write-golden")
    a = ap.parse_args()
    repo = Path(a.repo); street = repo / "street"
    src = (street / "src.html").read_text(encoding="utf-8")
    built = (street / "index.html").read_text(encoding="utf-8")
    mp = (repo / "multiplayer/index.html").read_text(encoding="utf-8")
    mem = (street / "memories/memories.js").read_text(encoding="utf-8")
    golden = {}

    # ---- 1. build consistency: src -> street/index (HDRI substitution only) ----
    check(src.count("__HDRI__") == 1, "src: exactly one __HDRI__ placeholder",
          f"count={src.count('__HDRI__')}")
    m = re.search(r'<script type="text/plain" id="hdri">(data:[^<]+)</script>', built)
    if check(bool(m), "street/index: inlined HDRI data URI present"):
        check(src.replace("__HDRI__", m.group(1)) == built,
              "street/index == src + HDRI (byte-exact; else index is stale/hand-edited)",
              f"src={len(src)} built={len(built)} hdri={len(m.group(1))}")
    # Deep-fix 2026-12-23: a literal procStep pose name that is not a POSES
    # key stored undefined and Person.update threw every frame before the
    # proc could expire -- frozen gift (giant hug 'holdplush', locker
    # 'payphone', both GLB clips). Every literal must resolve.
    _pi = src.index("const POSES = {"); _pj = src.index("\n};", _pi)
    _poses = set(re.findall(r"(?m)^  (\w+):", src[_pi:_pj]))
    _lits = set(re.findall(r"procStep\([^,]+,\s*'(\w+)'(?!\s*\+)", src)) | set(re.findall(r"(?<![\w])POSES\.(\w+)", src))  # any caller + direct POSES.x; 'waveHold'+sd[0] concatenations resolve to L/R variants
    check(not (_lits - _poses), "procStep literal poses all in POSES (no undefined-pose freeze)",
          f"missing={sorted(_lits - _poses)} poses={len(_poses)}")
    check("typeof pose === 'function'" in src, "procHold/procEmote unknown-pose guard present")
    # ---- multiplayer generated page invariants (full regen check needs --exec) ----
    stamp = re.search(r"GENERATED by tools/build_multiplayer\.py.*?Build ([0-9a-f]{10})", mp)
    check(bool(stamp), "multiplayer: GENERATED banner + build stamp")
    if stamp:
        s = stamp.group(1)
        check(f"mp.js?v={s}" in mp, "multiplayer: mp.js cache-bust == build stamp", s)
        check(mp.count(s) >= 3, "multiplayer: stamp in banner/__MP_BUILD__/mp.js", f"count={mp.count(s)}")
    for bad in ("__HDRI__", "'assets/", '"assets/', "'chars/", '"chars/', "../street/../street"):
        check(bad not in mp, f"multiplayer: no leftover {bad!r}")
    # MP regen must never drop the universal-cancel / empty-steps guards again
    # (round5: the runSeq anchor replacement silently removed both, so solo/
    # waiting multiplayer sequences had no ✕ and empty steps soft-locked).
    check("toast without clinking is fine" in src and "_clinked" not in src, "etoile toast: raise/hold/sip, no fake clink")
    check("universal ✕" in mp, "multiplayer: universal cancel survives regen")
    check("if (!steps.length)" in mp, "multiplayer: empty-steps guard survives regen")
    # Relay whitelist must forward every client protocol type: midnight was
    # missing in the worker, so real-relay midnight sync silently dropped
    # while the fake-relay protocol test forwarded it.
    worker = (repo / "multiplayer/worker/party/server.ts").read_text(encoding="utf-8")
    check('msg.t === "midnight"' in worker, "worker: midnight forwarded by relay whitelist")
    # Round15 invariants (glue has no harness; these pin the generated page):
    # lockMove buttons exit-only together, runSeq gate is the explicit exit
    # latch (not blanket lockMove), terminal convergence latch present,
    # ticket put-back hidden together, set-down pick-up local-hand only.
    for needle, why in [("__mpExitBtn", "lockMove state buttons filtered to exits together"),
                        ("!window.__mpExitAllow", "runSeq together-gate uses explicit exit latch"),
                        ("actPendingCancel", "terminal end/cancel/clear convergence latch"),
                        ("!window.__MP_PEER && typeof DYN", "ticket put-back hidden together"),
                        ("pickup:/.test(b.id", "set-down pick-up together into local hand only"),
                        ("srv-old", "old-relay srv warning wired")]:
        check(needle in mp, f"multiplayer round15: {why}", needle)
    check('srv: "act3"' in worker and "evicted" in worker,
          "worker: srv act3 + stale ghost eviction in source (deploy owed separately)")
    for needle, why in [("window.__boothStripSync = boothStripSync",
                         "printed strip collection syncs locations on save"),
                        ("POCHA_META[name]) {   // set-down Pochacco catalog piece",
                         "set-down catalog restore branch"),
                        ("recloneWhenLoaded(item, name); } }",
                         "pocket/set-down re-clone poll shared with purchases")]:
        check(needle in src, f"street round15: {why}", needle[:60])
    # Round16 invariants: refresh duplication/paid windows, MP return
    # convergence (bfcache, dormant beat, handhold state), music resume.
    for needle, why in [("scheduleActConverge", "welcome/peer-join act convergence vs lost terminal"),
                        ("holdFalseSince", "handhold let-go converges from state after lost event"),
                        ("actActive.dormant", "dormant beat retained across peer leave, solo supersede guarded"),
                        ("Partner cannot hold hands right now", "handhold refusal caption, not a fake let-go")]:
        check(needle in mp, f"multiplayer round16: {why}", needle)
    mpjs = (repo / "multiplayer/mp.js").read_text(encoding="utf-8")
    for needle, why in [("addEventListener('pageshow', resume)", "bfcache pageshow reconnects"),
                        ("terminal && !MP.peerPresent", "terminal queued while partner absent, not broadcast to empty room"),
                        ("flushPendingAct", "queued terminal flushes on partner return")]:
        check(needle in mpjs, f"mp.js round16: {why}", needle)
    check("if (me?.evicted) return" in worker,
          "worker: evicted ghost cannot relay (source; deploy owed separately)")
    for needle, why in [("p.userData.inBag ||", "purchases save owns in-bag/held only (no pocket/set-down duplicate)"),
                        ("ACT.pendingPaid = items.slice()", "till paid-window pieces survive refresh"),
                        ("paidPending = true", "ticket paid-window survives refresh"),
                        ("ACT.sushiPaidPending = n", "sushi paid-window not charged twice on refresh"),
                        ("restoreMusic", "playlist track+position resume after refresh")]:
        check(needle in src, f"street round16: {why}", needle[:60])
    # Round17 invariants: paid-serve latch, bouquet/carousel/met persistence,
    # tour closed-guard, MP propose tie + terminal queue through empty welcome.
    for needle, why in [("servePaidLatch(DYN.teaCup", "tea paid-serve window survives refresh"),
                        ("servePaidLatch(DYN.popcorn, popDest.who", "combo paid-serve window survives refresh"),
                        ("ACT.bouquetPaid = true", "bouquet paid window + held bouquet survive refresh"),
                        ("ACT.carouselPaid = true", "carousel paid ride credit survives refresh"),
                        ("met: Object.keys(ACT.met", "welcome-back greetings persist across refresh"),
                        ("tourBusy || !tourOn()", "tourGo refuses while tour card closed")]:
        check(needle in src, f"street round17: {why}", needle[:60])
    check("ev.nonce === actPending.nonce && MP.role === 'frank'" in mp,
          "multiplayer round17: simultaneous-propose nonce tie has a winner")
    check("welcome into an empty room must not drop it" in mpjs,
          "mp.js round17: queued terminal kept through empty-room welcome")
    # Round18 invariants: tourGo gen/prevI declaration must not sit inside
    # the round17 guard comment (that made every tour tap throw), hung
    # ornament/strip survive refresh, MP ack/start cannot double-run.
    for needle, why in [("\n  const gen = ++tourGen, prevI = tourI;", "tourGo gen/prevI declared, not commented out"),
                        ("ornHung: !!hungOrnament.item", "hung paid ornament survives refresh"),
                        ("stripWall:", "hung photo strip survives refresh"),
                        ("BOOTH_STRIPS.filter(q => q.userData.wallSpot", "booth re-shoot protects wall strips")]:
        check(needle in src, f"street round18: {why}", needle[:60])
    check("actPending.nonce !== ev.nonce || actActive || actArmed" in mp,
          "multiplayer round18: stale ack cannot double-run a beat")
    check("!actActive && !actPending && !actArmed && actFree(sc)" in mp,
          "multiplayer round18: start fallback never overrides a pending propose")
    # Round19 invariants: seated resting edibles (café table / cinema
    # armrest), boxed-unpaid cookie box and Frank's worn ears survive
    # refresh; MP propose/recon never run a beat whose gate has closed.
    for needle, why in [("restingEdible", "café-table/armrest paid edibles survive refresh"),
                        ("restWho", "armrest item returns to the hand that carried it in"),
                        ("cookieHeld:", "boxed-unpaid cookie box survives held refresh"),
                        ("earsWorn:", "Frank's worn bunny ears survive refresh")]:
        check(needle in src, f"street round19: {why}", needle[:60])
    check("!(rsp.when && !rsp.when())" in mp,
          "multiplayer round19: recon-join never runs a closed-gate beat")
    check("spot.when && !spot.when()) { sc.say('Not right now" in mp,
          "multiplayer round19: propose refuses a closed gate locally")
    # Round20 invariants: must-draw cap bounded at base CR_MAX, raised-
    # camera zone Y-bands cover max camera height, parked cars solid,
    # dine inside-mark occupancy, save-on-pay, ghost evict-before-flip.
    for needle, why in [("Math.min(CR_MAX, Math.max(Math.round(CR_MAX * GOV.pop[GOV.tier]), must.length))",
                         "must-draw overflow bounded at base cap (crash/thermal)"),
                        ("[-1, 24])", "shop zone Y-band covers raised camera (no shell pop)"),
                        ("[CF - 1, 24])", "cinema lobby/theatre Y-band covers raised camera"),
                        ("for (const [px, pz] of PARKED) BLK.push",
                         "parked cars solid to heroes/NPCs"),
                        ("first FREE inside mark", "dine shuffle head never walks into an inside guest"),
                        ("window.__xtSave = saveState", "pay latches save immediately (crash window)")]:
        check(needle in src, f"street round20: {why}", needle[:60])
    check(worker.index("Evict a STALE same-role") < worker.index('const taken = new Set'),
          "worker round20: stale ghost evicted before free-role flip (no identity flip)")
    # Round21 invariants: photographer wave hides camera, tour corner
    # close/reopen race, music-dead resume record dropped, governor
    # restore EMA reset, MP speed clamp + creep send rate + real-dt stride.
    for needle, why in [("wave hides the camera too", "photographer wave/blank prop rule reachable"),
                        ("cornerGen !== tourGen", "tour corner close/reopen cannot skip the resumed stop"),
                        ("st.musicDead ? null", "all-tracks-failed drops stale music resume record"),
                        ("GOV.ema = 16.7", "context-restore demotes one tier, not two on stale EMA")]:
        check(needle in src, f"street round21: {why}", needle[:60])
    check("st.speed > .05 ? 66" in mpjs and "clamped in cleanState, not a reject reason" in mpjs,
          "mp.js round21: creep send rate + speed clamp not reject")
    check("Math.min(5, Math.max(0, msg.speed))" in worker,
          "worker round21: state speed clamped before broadcast (rides next deploy, srv stays act3)")
    # Round22 npcworld invariants: cap-overflow/zone-off people never
    # invisible-solid, proxy seated tables keep their items, roamer
    # proxies while loading, prop carry between marks, floor-gated
    # greet, yaw-flick repick, prefetch backoff, bell wall factor.
    for needle, why in [("nearHero(e) || (e.kind === 'crewCopy'",
                         "zone-off cap-overflow near hero keeps proxy (not invisible-solid)"),
                        ("const crDrawn = e =>",
                         "table items follow full-or-proxy drawn body"),
                        ("roamProxy = CREW.filter",
                         "Santa/caroler proxy while loading / beyond full cap"),
                        ("IMP_N - roamProxy.length",
                         "roamer proxies reserve slots inside IMP_N cap"),
                        ("fashionclerk': return want === 'fold' || want === 'walk'",
                         "fashion clerk garment carried between marks"),
                        ("giftclerk': return want === 'wrap' || e.pose === 'showArm' || e.pose === 'scan'",
                         "gift clerk piece held between customers"),
                        ("greetNear && T - c.hi > (c.greetCd || 14)",
                         "crew greet per-hero floor-gated (no wave through slab, either hero round34; entry-box posts override radius/cooldown)"),
                        ("Math.abs(angDiff(yaw, crowdPickYaw)) > .35",
                         "yaw flick repicks crowd (no .25 s invisible view; proxy-preload cadence)"),
                        ("lod-scarf", "proxy scarf/hands/hem parts (grey mannequin fix)"),
                        ("totalEmissiveRadiance += diffuseColor.rgb * .30",
                         "proxy coloured self-light like full models (no white grey wash)"),
                        ("centre reserve INSIDE the existing cap",
                         "centre-screen full-model reserve inside cap (no cap raise)"),
                        ("flat 30 s prefetch failure blocked must-draw loading",
                         "prefetch failure uses exponential backoff"),
                        ("Math.exp(-cd / 14) * carouZone",
                         "carousel bell follows shop wall factor")]:
        check(needle in src, f"street round22: {why}", needle[:60])
    # Round23 npcworld invariants: hero tangential anti-phase against
    # furniture-pinned bodies, proxy boundary hysteresis, barista/boba/
    # cinema prop carry, loading-roamer proxy settle, queue join FIFO,
    # tour-hold blob, waiter graph hoist, car tail colour on change.
    for needle, why in [("ring point inside a counter/wall clearance",
                         "Sydney slides tangentially, never phases through pinned NPC"),
                        ("ring inside furniture: tangential slide only",
                         "Frank follow never ends a step inside someone"),
                        ("proxy hysteresis (full pick has e.on bonus)",
                         "72-proxy boundary does not blink people in/out"),
                        ("jug/cup stays in hand between pours",
                         "barista prop carried between beats"),
                        ("cup stays in hand between serves",
                         "bobavendor prop carried between beats"),
                        ("ticket in hand at the counter between serves",
                         "cinema prop carried between serves"),
                        ("settle to passing at standstill, no split-leg statue",
                         "loading Santa/caroler proxy not frozen mid-straddle"),
                        ("duplicate join (leave-seq fn + capacity loop)",
                         "queue member cannot occupy two slots"),
                        ("earliest waiter joins (CROWD order let a later arrival jump the tail)",
                         "queue capacity freed FIFO"),
                        ("blobTick drew a contact shadow for the hidden held actor",
                         "tour-held actor leaves no shadow"),
                        ("dineWaiterTick rebuilt the graph + adjacency for 4 waiters every frame",
                         "waiter aisle graph built once"),
                        ("rewriting + re-uploading the colour buffer every frame for 21 cars",
                         "car tail colour only on level change")]:
        check(needle in src, f"street round23: {why}", needle[:60])
    # Round24 world invariants: proxy baked-prop parity with crPropOn
    # (chef/bartender/security/cinema/waiter/vendor twins, barista/boba
    # rest-beat cup), propBlankT duplicate blanking on proxies, wave
    # briefcase/guitar carry, every queue capacity waiter posed.
    for needle, why in [("chef pan / bartender shaker / security torch / cinema ticket",
                         "proxy baked twins for every crPropOn role/state"),
                        ("proxy keeper + customer held duplicates for 3.5 s",
                         "propBlankT blanks the proxy keeper twin at handover"),
                        ("briefcase/guitar stay in hand through the wave",
                         "wave does not vanish briefcase/guitar on proxies"),
                        ("EVERY capacity waiter waits like a person",
                         "later queue waiters sway/scan, not frozen statues")]:
        check(needle in src, f"street round24: {why}", needle[:60])
    # Round33 hands-npc invariants: exact barista mug node names, proxy
    # second-hand twins, full hall-waiter tray arm pin.
    for needle, why in [("'prop_mug_handle', 'prop_mug_rim'", "barista mug handle/rim suppressed with the mug"),
                        ("'prop_steam_0', 'prop_steam_1'", "barista steam nodes suppressed (prop_steam never existed)"),
                        ("baked2 = clip === 'placefood' ? 'plate'", "proxy waiter plate/pot/bottle second-hand twin"),
                        ("baked = 'cup'; bakedSide = 'L'; baked2 = 'pitcher'", "proxy barista mug L + pitcher R"),
                        ("tray arm pin: baked tray rides hand.L", "full hall waiter tray cradled, not walk-swung")]:
        check(needle in src, f"street round33: {why}", needle[:60])
    # Round34 hands-npc invariants: slim merged-prop index split, coupe/pan
    # slim hides, proxy gift tape, roamer pool order, tray-pin capture.
    for needle, why in [("Slim merged prop_prop split (round34)", "slim barista/bartender/chef/giftclerk per-piece suppression"),
                        ("group !== 'coupe'", "slim bartender coupe hidden, bar coupe only"),
                        ("group === 'pan' && e.post === 'potChef'", "slim potChef pan hidden, real pot only"),
                        ("baked2 = 'tape'", "proxy gift tape in R wrapping hand"),
                        ("claim pooled items in centre order", "roamer bell/book pool claim not appended last"),
                        ("the idle-only capture never fired", "hall tray pin captures on standing loco")]:
        check(needle in src, f"street round34: {why}", needle[:60])
    # Round35 hands-npc invariants: waiter stream duplicate/envelope, proxy
    # potChef/businessman/cinema parity, tray-top third piece, pool eviction,
    # seated toe/sushi counter, slim go-pose props, tray-pin capture guard.
    for needle, why in [("no stream_wine: refill clip keys it 0", "refill one stream, not coffee+wine"),
                        ("stream keys .38-.72 of the pour clip", "full stream envelope"),
                        ("briefcase L + phone R together like slim commute", "proxy businessman both hands"),
                        ("proxy pan was the second vessel full/slim hide", "proxy potChef spoon only"),
                        ("proxy held a programme book the model never carries", "proxy cinema ticket"),
                        ("tray-top glass/cup rides too", "proxy waiter third piece"),
                        ("any-age oldest-unused eviction", "pool cap44 near holder wins after venue change"),
                        ("centre .13h so toe (.13+.12)h matches slim toe .249k", "proxy seated toe parity"),
                        ("toe .428 m ahead clipped the counter face", "sushi sitter clear of counter, no footrest"),
                        ("blocked/stopped mid-leg want went idle and torch+radio vanished", "slim security carryBoth props"),
                        ("capture only from the neutral standing arm with tray on", "hall tray pin target guard")]:
        check(needle in src, f"street round35: {why}", needle[:60])
    # Round36 hands-npc invariants: proxy pour stream fourth piece, slim
    # waiter traytop split, bare serve/hall tray, carried-tray top state,
    # businessman commute phone, chat L dangle, pour pitch/envelope timing.
    for needle, why in [("fourth piece: stream only mid-pour, deferred after baked3", "proxy pour stream tier-4, saturation loses stream first"),
                        ("Slim waiter tray-top split (round36)", "slim cup/coffee/pastry refill only, not serve/wine/hall"),
                        ("serve/hall tray bare full/slim", "proxy serve/hall traybare parity"),
                        ("carried-tray state mirrors slim", "hall bare / dine cleared tray at proxy"),
                        ("pose==='lookdown' here was unreachable", "proxy businessman commute phone through photo/cheer/clap"),
                        ("chat R-only: L prop dangles", "proxy chat L cup/pan/box/garment/tray dangle parity"),
                        ("pot/bottle tilts into/out of the pour", "proxy pour pitch envelope, no tilted pop"),
                        ("elapsed / full 2.0 s clip", "slim/proxy stream window matches full .72-1.48 s")]:
        check(needle in src, f"street round36: {why}", needle[:60])
    # Round37 hands-npc invariants: seated/holding businessman briefcase,
    # hall tray dangle plane, dine tray grow at proxy, pitcher pitch envelope.
    for needle, why in [("must not regrow it in his lap (round37)", "seated businessman briefcase stays suppressed on wave/blank"),
                        ("holding gate vanished the briefcase at the proxy swap (round37)", "proxy holding businessman briefcase L + item R"),
                        ("hall tray dangles vertical beside the thigh", "proxy hall traybare plane matches slim/full idle FK"),
                        ("dine tray grows onto the palm on slim, proxy popped full-size (round37)", "proxy dine tray grow scale parity"),
                        ("pitcher pitch envelopes at pour-window edges", "proxy barista pitcher tilt in/out, no pop")]:
        check(needle in src, f"street round37: {why}", needle[:60])
    # Round38 hands-npc invariants: proxy pour roll/itemPitch sign, ambient
    # sip cup parity, fork/cup not waved in chat gesture, pitcher hold envelope.
    for needle, why in [("pour roll toward the L mug/tray", "proxy pitcher/bottle/pot rolls over L cup/tray, not back into chest"),
                        ("itemPitch sign = slim rotateX(+pitch)", "proxy fork/glass pitch parity with slim"),
                        ("ambient LIFE sipper", "proxy student/hipster ambient sip cup parity"),
                        ("waitClear keeps the fork in hand", "diner fork not waved in chat gesture"),
                        ("baked cup rides the gesturing R hand", "standing seq cup not waved in chat"),
                        ("proxy pitcher pitch envelope reads hold elapsed", "crewServe pour envelope not ambient-cycle phase")]:
        check(needle in src, f"street round38: {why}", needle[:60])
    # Round39 hands-npc invariants: R-prop staff sway not chat-gesture,
    # seated lap hands, support hand only under a real prop, guitar dangle.
    for needle, why in [("R-hand work prop (pitcher/spoon/shaker/tape/ticket) dangles through sway", "ambient staff chat gesture no longer waves R prop"),
                        ("tape in gesturing R hand: sway, box/tape dangle (round39)", "stall giftclerk sway not chat"),
                        ("seated listen fork / popcorn lap: hands rest on thighs/bucket", "proxy seated lap hands not waist cradle"),
                        ("L support only under a real mug/cup/box", "vendor/operator empty L support mime off"),
                        ("R support only under the garment stack", "staff reachL empty R support mime off"),
                        ("guitar neck-up only while strumming", "performer chat/wave guitar dangles at thigh")]:
        check(needle in src, f"street round39: {why}", needle[:60])
    # Round40 hands-npc invariants: bar-stool toe clear of bar face +
    # damped high-seat pendulum, radio torch dangle, ticket sway not chat,
    # standing holding sway/scan/listen dangle parity.
    for needle, why in [("root back on the disc (centre -17.75)", "bar-stool toe clear of bar face"),
                        ("bar stool .82: no seatAct, full pendulum speared toes", "slim high-seat pendulum damped"),
                        ("high-seat (bar stool) pendulum damped like slim (round40)", "proxy high-seat pendulum damped"),
                        ("radio: L torch dangles like slim idle arm", "security radio torch proxy parity"),
                        ("ticket/book in R hand: chat gestured with it, sway dangles it", "cinema ticket not waved in chat"),
                        ("standing sway/scan/listen: slim arms hang, item dangles at the thigh", "proxy holding dangle parity")]:
        check(needle in src, f"street round40: {why}", needle[:60])
    # Round41 hands-npc invariants: clerk garment arm static in L,
    # proxy arm pose rate-limit, proxy bow torso/head/shoulder pitch.
    for needle, why in [("garment in L hand static, R folds/supports", "clerk fold/show garment not swung antiphase"),
                        ("rate-limit pose/clip arm targets (round41)", "proxy arm pose changes no longer snap in one frame"),
                        ("proxy bowed with arms back and torso/head bolt upright", "proxy bow torso/head pitch parity"),
                        ("bow shoulders ride the pitched torso (round41)", "proxy bow shoulders/hands stay attached")]:
        check(needle in src, f"street round41: {why}", needle[:60])
    # Round42 hands-npc invariants: proxy chest/head pitch + head yaw
    # parity (scan/lookdown/reachLow/fold/counter/chair/dine/chat),
    # waiter clip-bow pitch, FF-scaled pitch/head/yaw/asy rates.
    for needle, why in [("Proxy chest/head pitch + head yaw parity (round42)", "proxy scan/lookdown/reachLow/dine head-chest beats not bolt-upright"),
                        ("clip-bow waiter/host added round42", "waiter/host clip-bow torso/head pitch, not only pose-bow"),
                        ("hair offset rotates by head-over-chest pitch", "proxy hair/head stay attached through pitch+yaw"),
                        ("scan/point chest yaw swings the shoulder line", "proxy scan/point shoulders/hands/items follow chest yaw"),
                        ("pitch/head/yaw/asy rates scale too", "FF seq pitch/head/yaw/asy rates scale x6 like arm rx/inw")]:
        check(needle in src, f"street round42: {why}", needle[:60])
    # Round36 world invariants: crew preload/cap, other queue marks,
    # MP traffic wall-clock/seeded spawn, pool eviction rank stamp.
    for needle, why in [("crew preload round36", "crew preload skips cached SRC + dedupes role, 2 fetches"),
                        ("crew either-hero round36", "crew cap eligibility either hero/floor, local-distance priority, cap unchanged"),
                        ("waitLine: name === 'cocoaW' ? [-1.9, -16.45, 0, -.85, .85, -.85] : [1.9, -34.45, 0, -.85, -.85, -.85]", "cocoa/globe waiter marks folded column, off hero entry + street centre (round37)"),
                        ("waitLine: [-13.9, -2.6, .85, 0, 0, .85]", "cafe waiter marks off rejoin/exit lanes, folded (round37)"),
                        ("vacate hero guard round36", "queue vacate mark not walked into a standing hero"),
                        ("signal wall-clock round36", "MP traffic signal phase wall-clock, not load-offset local T"),
                        ("car spawn seeded round36", "MP car spawn/speed/colour own seeded PRNG"),
                        ("pool eviction rank round36", "pool eviction frame-rank stamp, near kind not evicted first"),
                        ("72 + (tier - 2) * 56 + Math.min(i2, 55)", "tier-banded rank: stream evicts before baked3/baked2/mains")]:
        check(needle in src, f"street round36-world: {why}", needle[:60])
    # Round37 world invariants: MP car drift accumulator, crew floor/
    # distance pairing, waitLine fold, pool saturation anti-cascade.
    for needle, why in [("car drift round37 (protocol-safe, no wire change)", "cars wall-clock fixed-substep + 120 s catch-up, no hitch/background drift"),
                        ("crew zone pairing round37", "crew floor+distance same hero, no through-slab cap/preload"),
                        ("waitLine fold round37", "capacity waiter marks fold 3-wide, bounded"),
                        ("pool saturation round37", "evicted kind not recreated same frame, no dispose/build cascade"),
                        ("tier-aware eviction round37", "stream/baked tiers cannot evict higher-tier kind claimed last frame")]:
        check(needle in src, f"street round37-world: {why}", needle[:60])
    # Round38 world invariants: crew preload failure backoff, dine
    # refill->clear upgrade at swap, bounded pool switch recreation.
    for needle, why in [("crew preload backoff round38", "failing role file not re-fetched every pick; dead/retryAt respected"),
                        ("dine refill-clear upgrade round38", "need upgraded to clear during refill fetch swaps as a clear, no empty-fork phases"),
                        ("pool switch-recreate round38", "evicted kind recreates only against stale/previous-venue near victim, no cascade/stream break")]:
        check(needle in src, f"street round38-world: {why}", needle[:60])
    # Round39 world invariants: file/model-level load-failure backoff
    # recorded once (same-role crew rotation + per-person crowd catches
    # must not multiply it), MP half-open socket watchdog.
    for needle, why in [("crew preload role backoff round39", "failing role file backoff is role-wide, same-role colleague cannot rotate past it"),
                        ("crowd fail once round39", "shared crowd model failure counted once per attempt, not per person in cap")]:
        check(needle in src, f"street round39-world: {why}", needle[:60])
    check("Half-open watchdog (round39)" in mpjs and "msg.t === 'pong'" in mpjs,
          "mp.js round39-world: open-no-welcome + act3 ping/pong silence reconnect, pre-act3 no ping verdict")
    # Round40 world invariant: crowd pick heroD pairs each hero with the
    # person's floor (split-floor companion above must not must-draw /
    # prefetch street people at their xz).
    check("crowd pick hero pairing round40" in src,
          "street round40-world: heroD per-hero floor pairing, caps unchanged", "crowd pick hero pairing round40")
    # Round41 world invariants: nearHero/prefetch per-hero floor
    # completion, crew preload dead-revival, MAKEQ build-failure bound.
    for needle, why in [("crowd nearHero per-hero floor round41", "Frank-floor person must-draws/prefetches while Sydney a floor away, r40 exclusion intact"),
                        ("crew preload revival round41", "transient outage no longer kills role preload for the session, 120 s bounded revival"),
                        ("MAKEQ build guard round41", "crowdMake throw cannot escape tick or latch loading, 2 bounded retries then proxy-only")]:
        check(needle in src, f"street round41-world: {why}", needle[:60])
    # Round42 world invariants: MAKEQ partial-build teardown + 120 s
    # revival, crew preload dead-latch revival.
    for needle, why in [("MAKEQ partial-build cleanup round42", "mid-build throw leaves no origin body / per-frame render throw, proxy covers, bounded retry really runs"),
                        ("crew preload dead revival round42", "ensureCrew c.dead latch no longer defeats the 120 s preload revival")]:
        check(needle in src, f"street round42-world: {why}", needle[:60])
    # Fixer batch1 (2026-12-22): corner midnight P0, fitting-room walls,
    # hotpot order, sushi direction, booth credit, empty-cup remedy.
    for needle, why in [("__invite.triggerMidnight(boom, show)", "corner midnight routes through the card, tree done-or-current"),
                        ("fitStepIn(-33.55, PI)", "Sydney steps inside the fitting room, no fade in front of the curtain"),
                        ("header fascia", "fitting rooms have walls/posts/fascia/roof, plaque mounted"),
                        ("checkout LAST, after sauce + eat", "hotpot buttons: sauce/eat before checkout"),
                        ("北邊櫃台結帳", "sushi unpaid names the north-end till direction"),
                        ("ACT.boothPaid", "photo booth NT$100 entry + paid credit kept on cancel"),
                        ("丟掉' + e.trashLabel", "empty-cup trash buttons name the remedy")]:
        check(needle in src, f"street fixer-batch1: {why}", needle[:60])
    invite = (repo / "street/assets/invite/invite.js").read_text()
    for needle, why in [("state.done.tree && !state.midnight", "card next clue is the corner after fireworks complete the tree"),
                        ("triggerMidnight: triggerMidnight", "card exports the midnight route")]:
        check(needle in invite, f"invite fixer-batch1: {why}", needle[:60])
    # NPC life (Frank 2026-12-21): sparse quiet-corner people, corner
    # exclusion, belt-carried escalator riders exempt from stride (not glide).
    for needle, why in [("sparse life in the quiet corners", "14 guest-deck NPCs, caps/pool unchanged"),
                        ("kind: 'treeBrowse'", "two browsers behind the big tree, not photo subjects"),
                        ("kind: 'stairSit'", "steps sitters clear of the corner SPOT"),
                        ("kind: 'grassChat'", "lawn chat trio on the grass deck"),
                        ("kind: 'streetArtist'", "artist + easel on east pavement next to grass"),
                        ("kind: 'escRide'", "escalator loop riders, no teleport"),
                        ("kind: 'ticketMachine'", "fake-interacting at corridor ticket machines"),
                        ("kind: 'atriumKiosk'", "customer at ground-floor atrium kiosk"),
                        ("extra(G(), -40, -66.33, { ry: 0, kind: 'atriumKiosk'", "kiosk customer north side z-66.33 facing counter, no force inside CIRC"),
                        ("counter footprint, not one r1.6 disc", "kiosk CIRC matches 3.2x1.0 counter, customer support passes unforced"),
                        ("heroAhead on-belt lane only", "escalator blocker only on belt lane (beside/other-floor/landing hero never freezes rider)"),
                        ("NPC-NPC belt spacing: queue at .85, never overlap", "rider queues behind rider/hero on belt, no pass-through"),
                        ("hero camping landing: out the side, now", "landing/exit-flat camp resolves via side lane, no deadlock"),
                        ("entryClear", "boarding waits for first metre of belt to clear (queue at board mark)"),
                        ("!e.belt", "belt displacement excluded from stride trigger (legs stand on the step)")]:
        check(needle in src, f"street npc-life: {why}", needle[:60])
    # Round22 invariants: ears paid-window latch, restore overflow goes to
    # the partner's hand then set-down (never deleted), MP ry/seq poison.
    for needle, why in [("ACT.earsPaid = true", "booth ears paid window latched + saved before the tap"),
                        ("const restoreHand", "restore overflow uses all four hands before giving up"),
                        ("const restoreSetDown", "restore overflow set-down fallback, never deleted"),
                        ("restore-overflow edible set down", "set-down edible restore keeps portions/trash/label")]:
        check(needle in src, f"street round22: {why}", needle[:60])
    check("Math.atan2(Math.sin(m.ry), Math.cos(m.ry))" in mpjs and "2147483647" in mpjs,
          "mp.js round22: unbounded ry normalised + huge seq rejected (no freeze/poison)")
    check("Math.atan2(Math.sin(msg.ry), Math.cos(msg.ry))" in worker,
          "worker round22: ry normalised before broadcast (rides next deploy, srv stays act3)")
    # Round23 invariants: printed strips survive refresh mid-booth,
    # corrupt set-down bounds/grip, MP actRun refusal + late-start guard.
    for needle, why in [("xt-booth-strips-v2", "strip collection latched + saved (refresh mid-booth keeps keepsakes)"),
                        ("Math.abs(x) > 200 || Math.abs(z) > 200", "corrupt set-down position bounds rejected"),
                        ("item.userData.setDownOff = sdOffOk", "set-down restore keeps recorded pick-up grip"),
                        ("s.purchases.slice(0, 64)", "corrupt restore arrays capped")]:
        check(needle in src, f"street round23: {why}", needle[:60])
    bmp = (repo / "tools/build_multiplayer.py").read_text(encoding="utf-8")
    check("sc.ACT.state === stateBefore" in bmp and "late/duplicate start" in bmp,
          "mp glue round23: actRun refusal vs pre-existing holding state + late-start suppress guard")
    # Round24 invariants: hidden tour buttons inert, refund latch saved,
    # film pick latched at pay + film audio under town mute/hide,
    # MP burst extrapolation cap + armed-beat start guard.
    for needle, why in [("if (!tourOn() || tourBusy || tourBlocked())",
                         "hidden tour Next cannot run midnight/finish with no tour UI"),
                        ("crash in the 2 s interval must not resurrect the paid credit",
                         "refund clears pay latch and saves immediately"),
                        ("FILM_PICK = film || null; CINE_PLAY.watched = false; if (window.__xtSave)",
                         "film pick latched at the pay tap (ambient null clears old pick), refresh keeps picked film"),
                        ("the film <video> bypasses the WebAudio master",
                         "film audio follows town mute/hide, pauses unseen")]:
        check(needle in src, f"street round24: {why}", needle[:60])
    check('id="hint"' not in src and "hideHint" not in src and "Drag on the left to walk" not in src,
          "street: initial bottom-left hint block removed entirely (Frank)")
    invcss = (street / "assets/invite/invite.css").read_text(encoding="utf-8")
    check('id="ib"' not in src and "$('ib')" not in src and 'aria-label="Credits">ⓘ' not in src,
          "street: top-right info button removed entirely (Frank)")
    check("body.card-mini #top{right:calc(max(12px,env(safe-area-inset-right)) + 76px)}" in src and "body:has(#invite-mini.on) #top{right:calc(max(12px,env(safe-area-inset-right)) + 76px)}" in src and "body.booth #invite-mini{" in invcss and "calc(100dvh - 196px)" in src
          and "#invite-mini{position:fixed;right:max(12px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));" in invcss,
          "street: card thumbnail top-right corner, top bar clears it, safe-area aware (Frank)")
    check('<div id="top"><button class="pill" id="soundb"' in src and 'id="townpill"' in src and "#townpill{display:none}" in src and "#top .pill:first-child" not in src,
          "street: sound button extreme top-left, town pill hide rules cannot hide it (Frank correction)")
    check("cap the extrapolated offset at 100 ms of max speed" in mpjs,
          "mp.js round24: burst-delivered states cannot extrapolate partner metres away")
    check("armed for another beat: a stale/duplicate start" in bmp,
          "mp glue round24: start fallback never runs over an armed beat")
    # Round25 invariants: cinematic browse-moment director (opening once
    # per session, exact camera return, local-only in MP) + desktop
    # sliding (even panel cadence, governor dead zone, amp-comp cap,
    # allocation hysteresis).
    for needle, why in [("const CINE_SHOTS = {", "data-driven cine shot registry"),
                        ("xt-opening-v1", "opening once-per-session latch"),
                        ("'xt-state-v1','xt-invite-v1','xt-unlock-v1','xt-fw-main'", "?fresh clears state+invite+unlock+fireworks-seen early"),
                        ("xt-fresh-epoch", "?fresh epoch stale-tab latch"),
                        ("window.__town.stageFrankBeside", "intro: Frank beside her on pavement before pan/handover"),
                        ("prop.userData.doneStop = 'cafe'", "intro: cafe real completion hook (treat eaten up, Frank 12/23), no dwell proxy"),
                        ("inviteDone('film')", "intro: film real completion hook"),
                        ("window.__xtStaleTab", "stale tab cannot resurrect cleared state"),
                        ("cineCamRestore(CINE_CAM.snap)", "cine exit restores exact follow snapshot"),
                        ("cineCamStep('tree-photo')", "tree photo cinematic browse wired"),
                        ("cineCamStep('tower')", "101 bridge cinematic browse wired"),
                        ("setCineSwell", "music swell floor coordinated, no abrupt cut"),
                        ("cineCamHermite", "cine velocity-continuous Hermite, no key-join lurch"),
                        ("comfort damps excursion in the sampler", "reduced motion never speeds the lens or desyncs clips"),
                        ("CINE_CAM.pending = true", "blocked gate crossing pending, not consumed"),
                        ("window.__MP_PEER && !CINE_CAM.returning", "partner join eases opening home, no frozen player"),
                        ("Render on an even divisor of the panel instead",
                         "desktop even cadence vs 75/100/144Hz judder-slide"),
                        ("desktop dead zone: 45-59fps at tier0",
                         "landscape governor demotes before tier0-forever"),
                        ("comp capped: uncapped decel-to-creep",
                         "amp-ramp phase-step cap at queue pulses"),
                        ("desktop churn: bonus 3 let mid-distance periphery flip",
                         "allocation incumbent hysteresis vs full/proxy flip"),
                        ("panel interval = near-MINIMUM callback interval",
                         "round25 desktop residue: misses must not halve estimated panel Hz / drop divisor"),
                        ("Governor thresholds are RELATIVE to the render target",
                         "round25 desktop residue: high-refresh governor dead zone + promote backoff"),
                        ("missed vsync, not a slower panel",
                         "round26 desktop: div1 bound panels must not poison panelMs / promote at 37-50fps"),
                        ("Round26 ceilings",
                         "round26 desktop: VRR GPU-bound governor ceilings, no promote trap"),
                        ("monitor move / zoom: tier DPRs follow the panel",
                         "round26 desktop: DPR recompute on monitor move/zoom, caps unchanged"),
                        ("36 consecutive STABLE",
                         "round27 desktop: refresh drop while div>=2 snaps panelMs (120->60 stuck 30fps)"),
                        (".68-.72 hysteresis band keeps the snapshot FOV",
                         "round27 desktop: cine exit FOV hysteresis, no 62->68 pop in narrow window"),
                        ("elapsed-panel countdown",
                         "round28 desktop: render work > panel interval ate skip callback (144Hz/10ms 48fps)"),
                        ("valid panel sample",
                         "round28 desktop: period-interval rd is not a panel sample, valid samples adapt fast"),
                        ("DPR/pointer poll",
                         "round28 desktop: DPR/pointer change without resize event re-tiers governor"),
                        ("post-render stretch is not one",
                         "round29 desktop: GPU-bound CPU-light frame must not inflate panelMs (144 cpu6/gpu13 48fps DEMOTE)"),
                        ("VRR stretch: display already waited",
                         "round29 desktop: VRR stretch render-now, no skip waste (144 gpu11 55.7->90.9fps)"),
                        ("latch trap: monitor move to a near-boundary panel",
                         "round29 desktop: div-latch trap band escapes (144->100Hz stuck div2 50fps)"),
                        ("decode hitch capped at the dt clamp",
                         "round29 desktop: governor hitch cap, 200ms decode hitch/s must not demote tier1->3"),
                        ("probe-skip sample is the true panel interval",
                         "round30 desktop: integer-ratio monitor move estimator starvation, probe-skip discriminator (540->60 tier3 at perfect 60fps)"),
                        ("probe-confirmed genuine slow panel",
                         "round30 desktop: genuine 50/48/40Hz panel must not demote to tier3 at perfect cadence"),
                        ("VRR rd 9-11ms at 120/144Hz passed the 1.35 test",
                         "round30 desktop: VRR estimator inflation killed render-now (144 gpu10 59fps, 165 gpu9 tier3)"),
                        ("live pointer caps (round30)",
                         "round30 desktop: dock/undock pointer change follows live coarse full/proxy caps, values unchanged"),
                        ("stable-stretch snap poison",
                         "round31 desktop: constant-load VRR period must not snap panelMs/target==ema tier0 no relief (144 gpu17/18, 100 gpu16)"),
                        ("probe truth sets the divisor",
                         "round31 desktop: probe panel sets divisor, no latch-trap wait; stable period>target arms discriminator"),
                        ("large-ratio monitor move accepts in 3 callbacks",
                         "round31 desktop: 540->60 div7 latch render gaps 50-117ms, VRR hover hysteresis unchanged"),
                        ("live ANISO (round31)",
                         "round31 desktop: dock/undock anisotropy follows coarse pointer, values 2/4 unchanged"),
                        ("period-as-panel, the snap-poison twin",
                         "round32 desktop: refresh-up div1 period must not become panelMs/target==ema tier0 (60->165/240, boot-heavy 165)"),
                        ("panel-evidence revalidation (round32",
                         "round32 desktop: stale panel evidence probe, genuine div1 one dropped frame per revalidation"),
                        ("bound slow panel keeps the 19.8 ceiling",
                         "round32 desktop: slow-confirm ceilings lift only at perfect cadence on probe panel (50Hz gpu22)"),
                        ("latch trap under bound/jitter",
                         "round32 desktop: period/jitter samples count toward latch escape under trap distress (108Hz jitter div2 52fps)"),
                        ("repeat-probe hitch cadence",
                         "round33 desktop: probe-result memory suppresses repeat distress/evidence probes on unchanged bound panel/period (165 gpu14 probes8->2/120s)"),
                        ("governor dead-zone trap",
                         "round33 desktop: sustained ema below demote line slow-promotes stuck tier (540 VRR gpu14 div7 ema14 tier1->0)"),
                        ("cine probe settle",
                         "round33 desktop: evidence probe settles 2s past cinematic end, slow-confirm held through shot"),
                        ("stall-poison guard",
                         "round33 desktop: stall rd on skip callback is not panel sample/evidence"),
                        ("boundary probe float trap",
                         "round34 desktop: exact-boundary probe divisor epsilon, no tier3/probe-every-15s cycle (180 VRR gpu14 probes29->5/600s)"),
                        ("genuine-panel evidence memory",
                         "round34 desktop: genuine 60/75Hz evidence probe memory 120s, not every 45s forever (probes14->5/600s)"),
                        ("slow-confirm renewal memory",
                         "round34 desktop: repeat genuine slow panel confirm 120s (50Hz probes23->6/600s)"),
                        ("dead-counter keep",
                         "round34 desktop: ema jitter across promote line must not reset dead streak, tier recovers"),
                        ("cine distress-probe deferral",
                         "round34 desktop: no probe arm inside cinematic or 2s settle (165 gpu14 probe@5.8s->11.4s)"),
                        ("boundary want-flip probe storm",
                         "round34 desktop: sticky boundary want div<=2 bound only (108 gpu11 probes33->1, capable fps unchanged)"),
                        ("round35 sticky div>=3",
                         "round35 desktop: sticky boundary want div>=3 at/above .98x target (180/540 bound gpu17 probes29->7/600s, capable unchanged)"),
                        ("round35 boundary promote guard",
                         "round35 desktop: tier1->0 promote held while boundary divisor drop pending, no sticky-release cycle"),
                        ("round35 jitter probe memory",
                         "round35 desktop: ema-within-3% probe memory under callback jitter (cbjit144 probes20->3/300s)"),
                        ("round35 stale slow-confirm memory",
                         "round35 desktop: silent 50->100Hz stale confirm must not disable probe suppression (probes25->6/600s)"),
                        ("round35 probe-stall sample guard",
                         "round35 desktop: stall on probe-skip discarded, panel not snapped to stall interval"),
                        ("round35 non-relGov dead-zone promote",
                         "round35 desktop: coarse/portrait dead-zone slow-promote, tier not stuck forever"),
                        ("loader textures registered round35",
                         "round35 desktop: banner/poster/booth/vault loader textures re-aim ANISO on dock/undock"),
                        ("round36 bound-period memory",
                         "round36 desktop: bound-period probe memory under load variation (osc60 probes31->6/600s)"),
                        ("round36 genuine-slow-panel memory exception",
                         "round36 desktop: exact-stable rd==ema silent refresh-down re-probes, no tier3 until memory expiry"),
                        ("round36 small probe-stall divisor guard",
                         "round36 desktop: 5ms stall on fast-panel probe-skip keeps divisor, no tier churn (ch5->0/300s)"),
                        ("round36 ANISO",
                         "round36 desktop: cinema screen/LED/crowd face ANISO registered, caps 2/4 unchanged"),
                        ("round36 boot FOV",
                         "round36 desktop: boot aspect in .68-.72 hysteresis band uses .7 midpoint FOV"),
                        ("round36 allocation",
                         "round36 desktop: crowd pick inDine/array literals hoisted, pick3 Set lookup"),
                        ("round37 anchor-stable period streak",
                         "round37 desktop: jittered silent refresh-down discovers, osc plateaus do not fire exception (osc144 probes20->5/600s)"),
                        ("round37 ambiguous-probe suspect resolution",
                         "round37 desktop: ambiguous genuine panel resolves by skip samples, no 41.7fps kept divisor (144->100 gpu14)"),
                        ("round37 ANISO",
                         "round37 desktop: disposed crowd-face texture deregistered, no ANISO re-upload"),
                        ("round37 allocation",
                         "round37 desktop: pick3 spread/filter/slice replaced by fill loop, order/cap identical"),
                        ("round37 viewport guard",
                         "round37 desktop: zero-height viewport aspect/FOV guard"),
                        ("function impPut(mesh",
                         "round25 desktop residue: pooled proxy placement, no per-proxy closures"),
                        ("hero shuffle step owns movers this frame",
                         "inspect25 world: hero-queue freeze drives waiting members, no stale march-in-place"),
                        ("const CR_CELL = 1.8",
                         "inspect25 world: hash cell covers 1.75m threat radius, no predictive-steering blind band"),
                        ("tour-return walk had NO body boundary",
                         "inspect25 world: Frank tour-return rings round crowd like follow/handhold"),
                        ("cineCamMarkOpeningSeen(); cineCamEnd('interrupted')",
                         "inspect25 world: interrupted opening still latches once-per-session"),
                        ("const _fineMQ = matchMedia('(pointer:fine)')",
                         "inspect25 world+desktop: pointer:fine MQL cached (_fineMQ), no per-RAF allocation")]:
        check(needle in src, f"street round25: {why}", needle[:60])
    # Round25 venues invariants: music targets are gradients at every
    # venue threshold (shop depth, north plaza, corner, carousel door),
    # restaurant seated refusals keep the drawer, cine step cannot kill
    # another shot or strand on a comfort toggle.
    for needle, why in [("smooth(9, 11, depth)", "shop-depth music floor eases, no halving step in the Étoile hall"),
                        ("smooth(-78, -86, z)", "north-plaza music bed eased in, no z=-82 step"),
                        ("smooth(-104, -116, z)", "corner music/cutoff/wind gradients, no z=-110 steps"),
                        ("smooth(XS, XS + 2.5, Math.abs(P.x))", "carousel wash/bell door muffle eased over 2.5 m"),
                        ("FILM_PICK = null; if (window.__xtSave) __xtSave(); refundCaption(640)",
                         "round25 integrator: ticket refund clears latched film pick (venues residue, post-upload)"),
                        ("info: true, label: '🥂 敬酒'", "restaurant toast stand-first refusal keeps drawer + Stand up"),
                        ("info: true, label: eatLabel(RSV.course)", "restaurant eat stand-first refusal keeps drawer"),
                        ("started = cineCamStart(id); dur = CINE_CAM.dur", "cine step comfort read at start, refused start collapses")]:
        check(needle in src, f"street round25-venues: {why}", needle[:60])
    # Round26 cinematic invariants: carousel key table parses as keys
    # (ba missing comma soft-locked the wave), follow march uses the
    # snapshot yaw (lens-heading feedback spiralled the return target),
    # exit does not rewind settled zoom/lift actuals.
    for needle, why in [("[2.9, [6.2, 4.4, -94.7], [-0.3, 3.4, -86.5], 68, .7],",
                         "carousel-wave wide key is a key, not member access (ba soft-lock)"),
                        ("bad-keys", "malformed cine key table refuses the shot, never throws in frame"),
                        ("const marchYaw = CINE_CAM.active && CINE_CAM.snap ? CINE_CAM.snap.yaw : yaw",
                         "follow march on snapshot yaw, no lens-heading feedback spiral"),
                        ("zoom/camLift ACTUALS are not rewound",
                         "cine exit keeps settled zoom/lift, no re-settle pop"),
                        ("camera.position.distanceTo(camPos) > 1.5",
                         "cancel/interrupt parks at settled follow same frame, no wide FOV-pop frame (round29: camPos, not stale snap.cam)"),
                        ("st > shot.flashAt + .6",
                         "FF past the wide fires no shutter on the return leg")]:
        check(needle in src, f"street round26-cinematic: {why}", needle[:60])
    # Frank opener rework invariants: trigger in FRONT of the gate with
    # an approach/restore dwell (never under the arch, never a spawn
    # pop, never an in-town ambush), top-front establishing key south
    # of the department stores with 101 + red buildings + central lane.
    for needle, why in [("standing IN FRONT of",
                         "opening triggers before entering, couple in front of the gate"),
                        ("CINE_CAM.dwell < (CINE_CAM.approach ? .45 : 1.2)",
                         "approach dwell short, restored-in-band standing dwell longer, no spawn pop"),
                        ("if (P.z <= 3.6)",
                         "restore inside town never arms the opening, no mid-street ambush"),
                        ("[10.2, [-10.0, 21.0, 29.5], [2.0, 12.0, -50], 79, .95]",
                         "grand establishing key: top-front SE, lane centre, red buildings + Taipei 101 in frame")]:
        check(needle in src, f"street opener-v2: {why}", needle[:60])
    # Round27 cinematic invariants: east-crosswalk opening offset,
    # gentle skip return, keyboard hygiene, carousel comfort keys,
    # swell opens music muffle, trigger yaw gate.
    for needle, why in [("CINE_CAM.xOff = id === 'opening' ? clamp(P.x, 0, 4.3) : 0",
                         "east-crosswalk opening shifts authored keys, couple stays in frame"),
                        ("clamp(CINE_CAM.pos.distanceTo(camPos) / 9, .5, 3.2)",
                         "skip return peaks ~13.5 m/s, not the 36 m/s whip"),
                        ("clamp(CINE_CAM.pos.distanceTo(camPos) / 5, .8, 3.2)",
                         "round28 cinematic: comfort skip return peaks ~7.5 m/s, reduced motion never whips home"),
                        ("no cine keypress is a walk command",
                         "held key during browse/returning cannot rescue-cancel or walk off"),
                        ("[2.3, [4.2, 3.4, -95.3], [-0.2, 3.2, -87], 67, .7]",
                         "carousel comfortKeys keep both heads in frame"),
                        ("Math.max(zm.cutoff, cineSwell * 9000, floorEff * 9000)",
                         "tower exterior swell opens bridge muffle"),
                        ("Math.abs(angDiff(yaw, 0)) > 1.2",
                         "opening pending while camera is east/west/north of her")]:
        check(needle in src, f"street round27-cinematic: {why}", needle[:60])
    # Round28 cinematic invariants: extreme-framing opening stretches
    # instead of whipping, skip latches before the return (refresh
    # mid-return must not replay), comfort toggle is live, flash glints
    # at the photographer spot, held finger survives the shot.
    for needle, why in [("CINE_CAM.tScale = 1 / scale",
                         "extreme yaw/zoom/pitch opening stretches to 17.4 s max, peaks ~9-11 m/s not 14-17"),
                        ("if (CINE_CAM.id === 'opening') cineCamMarkOpeningSeen()",
                         "skip latches once-per-session at the skip, refresh mid-return never replays"),
                        ("_comfortMQ.addEventListener",
                         "OS reduced-motion toggle applies mid-session, no reload"),
                        ("flashPos: [2.3, 1.75, -52.4]",
                         "tree flash at the photographer angle spot, not a centre-frame orb"),
                        ("flashPos: [0, 1.75, 5.3]",
                         "arch flash at the photographer spot south of the couple"),
                        ("origin tracks the held finger",
                         "finger held through a cine shot re-anchors after it, never dead until re-touch"),
                        ("[7.6, [-7.35, 14.65, -50.6]",
                         "tower hold ends .3 s earlier, return corridor peak 10.9 -> 10.4 m/s")]:
        check(needle in src, f"street round28-cinematic: {why}", needle[:60])
    # Round29 cinematic invariants: held-key repeat cannot skip, Escape
    # cancels browse, right-half held finger re-anchors look, return FOV
    # follows current aspect, skip cap keeps the /9 peak design, comfort
    # enable mid-opening eases home, dead skip pill hidden while returning.
    for needle, why in [("if (!e.repeat)",
                         "round29 cinematic: held W auto-repeat cannot auto-skip the opening at t=.35"),
                        ("e.code === 'Escape') cancelSeq()",
                         "round29 cinematic: Escape cancels a browse shot, seqctl parity on desktop"),
                        ("re-anchor look",
                         "round29 cinematic: right-half finger held through a shot re-anchors look, never dead"),
                        ("lerp(r.fov, cineCamHomeFov(), k)",
                         "round29 cinematic: skip-return FOV follows current aspect, no 62<->68 pop on rotate"),
                        ("clamp(CINE_CAM.pos.distanceTo(camPos) / 9, .5, 3.2)",
                         "round29 cinematic: grand-hold skip peaks 13.5 m/s, 2.6 cap whipped 16.1"),
                        ("comfort toggle mid-shot",
                         "round29 cinematic: enabling reduced motion mid-opening eases home at comfort speed"),
                        ("body.cine-returning #cineskip{display:none}",
                         "round29 cinematic: committed skip hides the dead Skip pill during ease-home"),
                        ("CINE_CAM.rendered && (reason === 'cancel'",
                         "round29 cinematic: natural/skip ends never teleport back to the stale snapshot lens")]:
        check(needle in src, f"street round29-cinematic: {why}", needle[:60])
    # Round30 cinematic invariants: pre-held finger registers on move,
    # second tap/key ends the ease-home now, held keys stay suppressed
    # until keyup, stale focus blurred, credits pend the trigger,
    # comfort enable during return stretches the ease-home.
    for needle, why in [("register on move too: a thumb held from BEFORE the shot",
                         "round30 cinematic: pre-held stick/look finger re-anchors after the shot, never dead"),
                        ("second tap/key: control now, parked at the settled follow",
                         "round30 cinematic: second tap/key/Escape ends the 3.2 s ease-home instantly"),
                        ("e.repeat && cineHeldKeys.has(e.code)",
                         "round30 cinematic: held W repeat after cine end cannot walk her off the mark"),
                        ("document.activeElement.blur()",
                         "round30 cinematic: stale hidden-button focus cannot fire over a cine shot"),
                        ("reading credits in the band",
                         "round30 cinematic: credits open pends the opening trigger, no ambush"),
                        ("comfort toggle during return",
                         "round30 cinematic: enabling reduced motion during ease-home stretches it, no full-speed whip")]:
        check(needle in src, f"street round30-cinematic: {why}", needle[:60])
    # Round31 cinematic invariants: MP tour-close mid-shot lift, Escape
    # focus, non-primary/modifier skip, title safe-area.
    for needle, why in [("CINE_CAM.snap.camLiftT = 0",
                         "round31 cinematic: MP tour-close mid-browse-shot cannot resurrect tour lift at restore"),
                        ("if (actTabEl && !CINE_CAM.active) actTabEl.focus()",
                         "round31 cinematic: Escape during a shot does not focus the hidden drawer tab"),
                        ("actTabEl.onclick = () => { if (CINE_CAM.active) return;",
                         "round31 cinematic: hidden drawer tab cannot open under the letterbox"),
                        ("if (e.button > 0 || e.ctrlKey || e.metaKey || e.altKey) return;",
                         "round31 cinematic: right/middle click is not a skip tap"),
                        ("e.ctrlKey || e.metaKey || e.altKey",
                         "round31 cinematic: browser-command keys do not skip/cancel a shot"),
                        ("max(24px,env(safe-area-inset-left))",
                         "round31 cinematic: cine title clears a landscape notch")]:
        check(needle in src, f"street round31-cinematic: {why}", needle[:60])
    # Round32 cinematic invariants: hover is not a held finger, held
    # Enter cannot re-click Skip/FF, swell never carries between shots.
    for needle, why in [("if (!(e.buttons & 1)) { if (pp) ptrs.delete(e.pointerId); return; }",
                         "round32 cinematic: no-button hover during a shot cannot re-anchor joy/look after landing"),
                        ("/^(Enter|NumpadEnter)$/.test(e.code)",
                         "round32 cinematic: held Enter auto-repeat cannot re-click Skip/FF during a shot"),
                        ("CINE_CAM.swell = 0;   // swell is sampler-written",
                         "round32 cinematic: pre-render skip cannot swell music from the previous shot")]:
        check(needle in src, f"street round32-cinematic: {why}", needle[:60])
    # Round33 cinematic invariants: pinch intent is not a second tap,
    # pinch re-forms after landing, pending dwell cannot ambush, title
    # one line + fast fade-out, photo pair releases while wide.
    for needle, why in [("CINE_CAM.standalone && ptrs.size === 1 && (CINE_CAM.returning || CINE_CAM.t > .35)",
                         "round33 cinematic: second held finger (pinch) cannot instant-end the ease-home"),
                        ("two same-half fingers held through a shot",
                         "round33 cinematic: same-half fingers held through a shot re-form pinch on landing"),
                        ("CINE_CAM.dwell = Math.min(CINE_CAM.dwell, (CINE_CAM.approach ? .45 : 1.2) - .35)",
                         "round33 cinematic: blocker clear cannot fire opening on preserved dwell, .35 s fresh dwell"),
                        ("white-space:nowrap",
                         "round33 cinematic: cine title one line at phone width, no two-line wrap"),
                        ("photo pair steps back in while the lens is still wide",
                         "round33 cinematic: photo-pair hold releases on the wide return leg, no landing pop")]:
        check(needle in src, f"street round33-cinematic: {why}", needle[:60])
    # Round34 cinematic invariants: mouse capture during a shot, pinch
    # re-forms with three held fingers, photo pair releases on comfort /
    # early-skip return legs, title clears right-notch Skip pill.
    for needle, why in [("mouse has no implicit capture",
                         "round34 cinematic: mouse drag landing during a shot keeps pointermove over pills after landing"),
                        ("three same-half fingers held through a shot",
                         "round34 cinematic: pinch re-forms on landing with three held fingers, none dead"),
                        ("comfort tree/arch excursion is damped inside 4.5 m",
                         "round34 cinematic: photo-pair hold releases on comfort/early-skip return, no landing pop"),
                        ("calc(84px + env(safe-area-inset-right))",
                         "round34 cinematic: cine title clears Skip pill under a right landscape notch")]:
        check(needle in src, f"street round34-cinematic: {why}", needle[:60])
    # Round35 cinematic invariants: tower lookout/point pockets keepsakes
    # and asides bag+keepsake inside the sequence (MP wrapper skips
    # auto-pocket; bag splice only fires bags-only), bags reattach /
    # watcher on cancel. Carousel-wave pattern (round34 venues).
    for needle, why in [("keepsakes tuck away before lookout/point (MP skips wrapper auto-pocket; round35)",
                         "round35 cinematic: tower lookout/point pockets keepsakes, bag beside legs"),
                        ("hadBagsTower", "round35 cinematic: tower bag+keepsake internal aside gate"),
                        ("bag beside his legs, never pointed through",
                         "round35 cinematic: tower bag aside before point, reattach after")]:
        check(needle in src, f"street round35-cinematic: {why}", needle[:60])
    # Round36 cinematic invariants: an open action drawer must not paint
    # over the standalone opening (its visibility:visible out-specified
    # the body.cine #act hide); drawer state preserved, CSS only.
    for needle, why in [("body.cine #act #actDrawer{visibility:hidden}",
                         "round36 cinematic: open action drawer hidden under the letterbox"),
                        ("walking into the gate with the sheet open left it painted over the opening",
                         "round36 cinematic: drawer-over-opening root recorded")]:
        check(needle in src, f"street round36-cinematic: {why}", needle[:60])
    # Round37 cinematic invariants: injected overlays (memories relock
    # button, multiplayer bar) must not paint over / take taps during a
    # cine shot; CSS in src carries into the generated MP page.
    for needle, why in [('body.cine #mp-bar,body.cine button[aria-label="打開回憶"]',
                         "round37 cinematic: relock + MP bar hidden under the letterbox"),
                        ("tapping it mid-opening landed the lock veil over the shot",
                         "round37 cinematic: relock-over-opening root recorded"),
                        ("body.cine #mp-bar *{pointer-events:none!important}",
                         "round37 cinematic: MP bar children take no taps during a shot")]:
        check(needle in src, f"street round37-cinematic: {why}", needle[:60])
    # Round38 cinematic invariants: the opening is the couple in front
    # of the gate (Frank beside her, not metres south), and no browser
    # context menu over the letterbox.
    for needle, why in [("Math.hypot(FR.x - P.x, FR.z - P.z) > 2.6",
                         "round38 cinematic: opening pends until Frank is beside her, no solo grand hold"),
                        ("intimate start + grand hold framed her solo",
                         "round38 cinematic: Frank-far opening root recorded"),
                        ("addEventListener('contextmenu', e => { if (CINE_CAM.active) e.preventDefault(); })",
                         "round38 cinematic: right-click/long-press menu cannot cover a shot, normal play unchanged")]:
        check(needle in src, f"street round38-cinematic: {why}", needle[:60])
    # Round39 cinematic invariants: the context-menu guard covers the
    # visible Skip/seqctl pills too (document-level, still cine-gated),
    # and a modifier left-click is not a skip tap.
    for needle, why in [("Skip pill and seqctl ⏭/✕ pills are the only visible controls",
                         "round39 cinematic: context menu on a cine pill cannot cover a shot"),
                        ("if (e.button > 0 || e.ctrlKey || e.metaKey || e.altKey) return;",
                         "round39 cinematic: modifier click does not skip the opening"),
                        ("modifier left-click is a browser/OS command",
                         "round39 cinematic: modifier-click root recorded")]:
        check(needle in src, f"street round39-cinematic: {why}", needle[:60])
    # Round40 cinematic invariants: the visible cine pills are not
    # canvas descendants, so canvas-only input guards missed them --
    # ctrl+wheel over a pill zoomed the page mid-shot and a modifier
    # click on a pill still activated Skip/FF/cancel.
    for needle, why in [("addEventListener('wheel', e => { if (CINE_CAM.active) e.preventDefault(); }, { passive: false })",
                         "round40 cinematic: ctrl+wheel over a cine pill cannot zoom the page mid-shot"),
                        ("ctrl+wheel / trackpad pinch over the Skip/seqctl pills zoomed the PAGE",
                         "round40 cinematic: pill wheel-zoom root recorded"),
                        ("e.target.closest('#cineskip,.seqctl')",
                         "round40 cinematic: modifier click on a cine pill does not activate it"),
                        ("modifier click ON a cine pill still activated it",
                         "round40 cinematic: modifier pill-click root recorded")]:
        check(needle in src, f"street round40-cinematic: {why}", needle[:60])
    # Round41 cinematic invariants: browser gestures that act on a shot
    # without touching the canvas guards -- touch pinch/double-tap/
    # pull-to-refresh starting on a cine pill (touch-action was auto),
    # Safari gesturestart pinch zoom (not ctrl+wheel), and middle-click
    # autoscroll / mouse back-forward over the letterbox.
    for needle, why in [("#cineskip,.actb.seqctl{touch-action:none}",
                         "round41 cinematic: touch pinch on a cine pill cannot zoom or pull-refresh a shot"),
                        ("pinch with a finger on the Skip/seqctl pill",
                         "round41 cinematic: pill touch-action root recorded"),
                        ("['gesturestart', 'gesturechange']",
                         "round41 cinematic: Safari pinch cannot zoom the page mid-shot"),
                        ("Safari pinch fires gesturestart, not ctrl+wheel",
                         "round41 cinematic: gesture-zoom root recorded"),
                        ("e.button === 1 || e.button === 3 || e.button === 4",
                         "round41 cinematic: middle/back/forward mouse buttons cannot autoscroll or navigate a shot"),
                        ("middle-click still started browser autoscroll",
                         "round41 cinematic: autoscroll root recorded")]:
        check(needle in src, f"street round41-cinematic: {why}", needle[:60])
    # Round42 cinematic invariants: release-side browser defaults the
    # round41 mousedown guard cannot cancel (aux mouseup/auxclick,
    # history navigation on release) and drag-and-drop file/URL
    # navigation onto the letterbox.
    for needle, why in [("['mouseup', 'auxclick']",
                         "round42 cinematic: aux-button release cannot navigate a shot away"),
                        ("preventing aux mousedown (round41) does not cancel the release-side defaults",
                         "round42 cinematic: aux-release root recorded"),
                        ("['dragover', 'drop']",
                         "round42 cinematic: dropping a file/URL cannot navigate a shot away"),
                        ("dropping a file/URL dragged from another window/tab onto the letterbox",
                         "round42 cinematic: drop-navigation root recorded")]:
        check(needle in src, f"street round42-cinematic: {why}", needle[:60])
    # Frank 2026-12-21 tree-NPC removal: the tree photo spot's two subjects
    # (+-0.58, -54.7) and photographer (0, -51.6) stood centre-frame in
    # front of the couple's Photo & heart marks and blocked the session;
    # the arch photo spot stays so the town keeps its photo life.
    check("[0, -54.7," not in src and "[0, -51.6]" not in src,
          "street tree-npcs: no stationed photo pair/photographer in front of the big tree")
    check("[0, 1.7, [[0, 5.3], [-1.7, 4.7], [1.7, 4.7]]]" not in src,
          "street gate-npcs: arch photo pair/photographer deleted (Frank 2026-12-21, gate clear for handover)")
    check("'tree-photo': { dur: 5.6, flashAt: 3.4, flashPos: [2.3, 1.75, -52.4], keys:" in src,
          "street tree-npcs: tree-photo cine keys/flash unchanged, kind-hold dropped with the pair")
    # Round26 venues invariants: BASALT PARK on the showtimes board (no
    # invented time), shop-row music muffle eases at the row ends, half-
    # refund captions not swallowed by a dangling else, re-sit mid-film
    # keeps pause/stop + title, carousel get-off cleanup spends the credit.
    for needle, why in [("《玄武記公園》', 'BASALT PARK', '熱映中'", "showtimes board lists the third film the window sells, no invented showtime"),
                        ("smooth(6, 2, z) * smooth(-92, -84, z)", "shop-row music muffle eases at both row ends, no z=3.5/-100 steps in the open"),
                        ("save AFTER the chain: inline", "café half-refund caption not bound to the save test (dangling else)"),
                        ("after the chain (café dangling-else", "清心齊全 half-refund caption not swallowed (dangling else)"),
                        ("bound the else-if to the save test and swallowed the pre-tap caption", "sushi pre-tap not-paid caption not swallowed (dangling else)"),
                        ("keying controls on the pick hid them mid-film", "re-sit while film plays keeps pause/stop controls"),
                        ("filmTitleNow", "re-sit mid-film caption names the film on screen, not Winter Night"),
                        ("✕ after the dismount walk: ride completed, credit spent", "carousel get-off cleanup spends NT$100 credit + saves")]:
        check(needle in src, f"street round26-venues: {why}", needle[:60])
    # Round27 venues invariants: authored-hand beats (Étoile menu/toast/
    # sip/course-eat, hotpot chopsticks, baking roll/decorate/oven/warm
    # cookie) refuse up front when a non-pocketable take-out sits in the
    # authored hand, instead of attach() refusing mid-beat and the beat
    # miming holding air / teleporting the tray / phantom-eating.
    for needle, why in [("const authoredHandsSay = pairs =>",
                         "authored-hand blocker helper names the held thing, remedy rows stay"),
                        ("menuHold is two-arm (bottom corners in both fists)",
                         "Étoile menu either-hand gate (round29 widened from attach hands)"),
                        ("authoredHandsSay([['sydney', 'R'], ['frank', 'R']]) ? undefined : runSeq([   // glasses land in R hands",
                         "Étoile toast R-authored glass attach gated"),
                        ("fork R gated; a take-out in L cradles (seatedEatHoldL, sushi one-carry parity round29)",
                         "Étoile course eat fork-R gate (round29 one-carry)"),
                        ("chopsticks R gated; a take-out in L cradles instead of steadying the pot",
                         "hotpot chopsticks R gate (round29 one-carry)"),
                        ("trays land in R hands: refused attach teleported the tray",
                         "baking oven tray R-authored attach gated"),
                        ("warm cookies R gated; a take-out in L cradles through eatR",
                         "baking warm-cookie R gate (round29 one-carry), no phantom eat")]:
        check(needle in src, f"street round27-venues: {why}", needle[:60])
    # Round28 venues invariants: seatedEat/seatedDrink are R-arm authored,
    # but café cup/treat, sushi tea and cinema armrest items land in L when
    # a bag take-out owns R — mirrored L poses (take-out cradles) instead of
    # raising the take-out to the mouth while the portion counts; both
    # hands full refuses; two-arm warmhands/sushi-eat/hotpot/cookie gated.
    for needle, why in [("seatedDrinkL: k =>", "mirrored left-hand seated sip pose exists"),
                        ("seatedEatL: k =>", "mirrored left-hand seated eat pose exists, no baked fork"),
                        ("const seatedTakeSide = who =>", "landing-hand truth after keepsakes pocket"),
                        ("seatedPoseFor(true, side, who, prop)", "café sip pose follows the cup's landing hand"),
                        ("seatedPoseFor(drink, side, who, treat.prop)", "café treat pose follows the treat's landing hand"),
                        ("seatedPoseFor(true, sydTeaSide, 'sydney', sushiTeaCups.sydney)", "sushi tea pose follows the cup's landing hand"),
                        ("seatedPoseFor(it.drink, side, 'sydney', it.q)", "cinema armrest pose follows the item's landing hand"),
                        ("seatedPoseFor(it.drink, frkSide, 'frank', it.q)", "cinema Ask-Frank reach/attach/pose share one landing hand"),
                        ("authoredHandsSay([[who, '*']])", "sushi eat fork+steadying hands gated against take-outs"),
                        ("warmhands is two-arm: a bag take-out in either of her hands",
                         "café warm-hands two-arm gate"),
                        ("two-arm pose: a bag take-out taken out mid-sit",
                         "picnic warm-hands two-arm gate")]:
        check(needle in src, f"street round28-venues: {why}", needle[:60])
    # Round29 venues invariants: menuHold two-arm gate, seated Frank-pays
    # scan hand (cafe treat / Etoile bill / hotpot), popcorn partner L-fork
    # + both-full cradle-watch, one-carry course/hotpot/cookie, baking box
    # hands-full refusal + landing-side reach/hang.
    for needle, why in [("menuHold is two-arm (bottom corners in both fists)",
                         "Etoile menu either-hand gate"),
                        ("const scanSide = seatedTakeSide('frank');   // Frank pays with a really free hand",
                         "cafe treat Frank scan hand"),
                        ("Frank pays NT$2,880 with a really free hand",
                         "Etoile bill Frank scan hand"),
                        ("Frank pays NT$880 with a really free hand",
                         "hotpot Frank scan hand"),
                        ("partner take-out in R eats with the L fork (seatedEatLHoldR)",
                         "popcorn partner L fork / cradle-watch"),
                        ("seatedPose('sydney', false)",
                         "Etoile course one-carry pose"),
                        ("both her hands take-outs: refuse up front, never box-then-return-aprons",
                         "baking box hands-full refusal"),
                        ("hang the apron with the hand NOT holding the box",
                         "baking box apron hang hand")]:
        check(needle in src, f"street round29-venues: {why}", needle[:60])
    # Round30 venues invariants: apron hang free-hand selector (entry/
    # leave/box) + entry bags aside, booth entry/props bags+pocket
    # ownership, cinema armrest reattach free-hand fallback, cafe
    # warm-hands trash cup.
    for needle, why in [("const apronHangPoseFor = who => () => { const busy",
                         "apron hang free-hand selector"),
                        ("apronHangPoseFor('sydney')",
                         "bake leave/entry Sydney free-hand hang"),
                        ("hadBagsEntry ? [procStep('frank', () => frankPullPose()",
                         "bake entry bags aside before apron hang"),
                        ("進拍貼機|挑拍照道具",
                         "booth seqs own Frank bags (bagExempt)"),
                        ("pocketHeldSteps('sydney'), ...pocketHeldSteps('frank'),   // pose clips are two-arm: held strips/keepsakes tuck into pockets inside",
                         "booth heart keepsakes/strips pocket, preserved"),
                        ("hadBagsProps ? [procStep('frank', () => frankPullPose()",
                         "booth props bags aside before payphone/ears"),
                        ("take-out taken out mid-sit into the original hand: armrest item lands in the free hand",
                         "cinema armrest reattach free-hand fallback"),
                        ("const frkCupLive = cupF && !phase.cupFTaken && !DYN.cafeCupF.userData.trash",
                         "cafe warm-hands trash cup not sipped")]:
        check(needle in src, f"street round30-venues: {why}", needle[:60])
    # Round31 venues invariants: authored R take/put reaches cradle an
    # L take-out (Etoile glass, hotpot chopsticks, baking tray/cookie,
    # cinema door set-down), cafe cup-back/hand-back/set-down reach with
    # the real free hand, cafe/cinema stand refuses instead of stranding
    # a table/armrest item when landing hands are full.
    for needle, why in [("const authoredReachPose = who => () => seatedReachPose(who, 'R')",
                         "authored R reach cradle selector"),
                        ("authoredReachPose('sydney'), .4, true, .95",
                         "Etoile glass take/put cradle"),
                        ("authoredReachPose('frank'), .4, true, .85",
                         "hotpot chopstick take/put cradle"),
                        ("authoredReachPose('sydney'), .5, false, 1.0",
                         "baking tray/cookie take/put cradle"),
                        ("authoredReachPose('frank'), .5, false, 1.0",
                         "cinema door set-down/pick-up cradle"),
                        ("other cup OR an L take-out cradles through the set-down reach",
                         "cafe cup set-down cradle"),
                        ("both hands take-outs mid-sit: her cup would strand on the table past the stand",
                         "cafe stand cup-strand refusal"),
                        ("two items + one free hand (take-out in the other) strands the second on the armrest",
                         "cinema stand armrest-capacity refusal")]:
        check(needle in src, f"street round31-venues: {why}", needle[:60])
    # Round32 venues invariants: cafe warm-hands cup is taken/put with a
    # reach (no table<->hand teleport), cafe/hotpot stand refuses when
    # Frank has no chair-pull hand (two held things / take-out + table
    # cup), Etoile check-in listen and farewell wave/bow cradle-watch a
    # mid-sit take-out instead of running two-arm authored poses through
    # it, keepsakes pocket first.
    for needle, why in [("warm-hands teleported the cup table->hand and back, sip parity",
                         "cafe warm-hands cup reach take/put"),
                        ("two (take-out + his table cup, or two take-outs) leave no pull hand",
                         "cafe stand chair-pull-hand refusal"),
                        ("booth stand needs no chair-pull hand: bags watcher fetches when a hand frees (hotpot booth pack)",
                         "hotpot booth stand: no live chairs, no chair-pull refusal"),
                        ("a mid-sit take-out cradle-watches instead of riding both lap arms (round32)",
                         "Etoile check-in listen cradle"),
                        ("mid-sit take-out cradle-watches the farewell instead of waving/bowing through it",
                         "Etoile farewell wave/bow cradle")]:
        check(needle in src, f"street round32-venues: {why}", needle[:60])
    # Round33 venues invariants: waiter copy chairArm cleared on abort,
    # bags-attach cradle-watch when Frank both-hands-full, bake wall pull
    # only with bags in hand, Etoile greet keepsakes pocket, ticket
    # put-back refunds NT$640 + clears pick, music corridor/foyer edges blend.
    for needle, why in [("slim copy must not keep both hands on an invisible chair back",
                         "waiter holdchair copy clipHold cleared on checkpoint force-cancel"),
                        ("chairArm copy sync outlived the abort (round33",
                         "waiter holdchair copy clipHold cleared on instant cancel"),
                        ("const frankBagsPose = () =>",
                         "bags-attach cradle-watch when Frank both hands take-outs"),
                        ("attach failed at the island (both hands take-outs): cradle-watch, no pull mime at the wall (round33)",
                         "bake leave wall pull only with bags in hand"),
                        ("keepsakes tuck away before wave/bow (MP skips wrapper auto-pocket; farewell parity round33)",
                         "Etoile greet keepsakes pocket before wave/bow"),
                        ("unused tickets back at the box office: NT$640 back to Frank",
                         "ticket put-back refund + film pick cleared"),
                        ("corridor z-edges blend to the plaza/shop targets (round33",
                         "music corridor z=-86 edge blended, no target step"),
                        ("off the bridge band the terrace target .25 stepped to foyer .16",
                         "music foyer door-plane blend off bridge band")]:
        check(needle in src, f"street round33-venues: {why}", needle[:60])
    # Round34 venues invariants: two-arm venue beats (piano listen/clap,
    # roses smell, carousel wave, chef wave) pocket keepsakes and aside
    # bag+keepsake inside the sequence (MP wrapper skips auto-pocket;
    # bag splice only fires bags-only), bags reattach / watcher on cancel.
    for needle, why in [("keepsakes tuck away before listen/clap (MP skips wrapper auto-pocket; greet parity round34)",
                         "piano listen/clap pockets keepsakes, bag beside legs"),
                        ("keepsakes tuck away before the two-arm smell (MP skips wrapper auto-pocket; round34)",
                         "roses smell pockets keepsakes, bag beside legs"),
                        ("bag beside his legs, never waved through",
                         "carousel wave pockets keepsakes, bag beside legs"),
                        ("keepsakes tuck away before the wave (MP skips wrapper auto-pocket; round34)",
                         "chef wave pockets keepsakes, bag beside legs"),
                        ("hadBagsPiano", "piano bag+keepsake internal aside gate"),
                        ("hadBagsWave", "carousel wave bag+keepsake internal aside gate")]:
        check(needle in src, f"street round34-venues: {why}", needle[:60])
    # Round35 venues invariants: Etoile seatBoth pockets keepsakes at the
    # staging marks (MP wrapper skips auto-pocket); booth take-strip
    # pockets item+keepsake inside (label pocket-exempt, freed-hand take).
    for needle, why in [("keepsakes tuck away at the staging marks before the chair pulls/sits (MP skips wrapper auto-pocket; café/hotpot sit parity round35)",
                         "Etoile seatBoth pockets keepsakes before chair pulls"),
                        ("item+keepsake: keepsake pockets inside (拿拍貼 is pocket-exempt, wrapper never pockets it",
                         "booth take-strip pockets keepsake inside, freed-hand take"),
                        ("strip lands in the freed hand, never refused into the keepsake fist",
                         "booth take-strip freed-hand attach")]:
        check(needle in src, f"street round35-venues: {why}", needle[:60])
    # Photo pack (Claude pack + Frank framed booth, 2026-12-22): NT$100
    # Frank pays before the curtain (no refund caption), pack art HUD +
    # countdown sprite + in-use header, blue booth sealed with shoes,
    # props-counter half-door, buttons shop-inside only, 3 poses in pack
    # order, canvas captures into the strip, completion = strip in hand.
    for needle, why in [("const BOOTH_CAM = { active: false",
                         "booth framed lens state"),
                        ("if (BOOTH_CAM.active) return;   // framed booth view",
                         "booth angle cannot toggle (pointer refused)"),
                        ("Frank 請客 · NT$100",
                         "booth NT$100 Frank pays before curtain"),
                        ("已付 NT$100 保留著",
                         "booth paid-then-cancel keeps NT$100 credit"),
                        ("assets/photo-booth/pov-frame-overlay.png",
                         "booth pack POV frame art wired"),
                        ("assets/photo-booth/countdown-sheet.png",
                         "booth pack countdown art wired"),
                        ("boothTexPlane('assets/photo-booth/in-use-header.png'",
                         "blue booth in-use header art"),
                        ("shoe toes peek out under the curtain hem",
                         "blue booth shoes under closed curtain"),
                        ("props-counter half-door (pack §3E)",
                         "props counter dead lane sealed"),
                        ("const boothShopIn = () => P.x > 11.8 && P.z > -9.3 && P.z < 1.9",
                         "booth buttons shop-inside only"),
                        ("['wave', 'wave', '揮手 · Wave']",
                         "booth poses pack order heart/wave/photopose"),
                        ("boothWaitStep('select')",
                         "booth props-shelf picker wait (skip-proof, cancelable)"),
                        ("boothReturnAllProps()),   // loan props back on the shelf",
                         "booth props returned after shooting"),
                        ("strip image saved only at print",
                         "cancelled photo never resurrects on refresh (save at printed step; needle restored after hotpot v2 dropped it)"),
                        ("renderer.render(scene, camera);   // same-task render",
                         "booth canvas capture without preserveDrawingBuffer"),
                        ("earlier strips untouched",
                         "booth cancel preserves earlier strips"),
                        ("printed && ACT.held.get(printTarget)?.person === PEOPLE.sydney)",
                         "booth completion only when strip in Sydney hand"),
                        ("never trapped in the booth",
                         "booth cancel walks out, bags back"),
                        ("def.props[who] = prop", "two copies of every booth prop: both can wear the same"),
                        ("boothStarFrame(g, k * .064)", "star glasses are real star frames"),
                        ("boothBranch(g, base, mid", "antlers are symmetrical joined branches"),
                        ("slot.className = 'booththumb'", "capture slots are labelled placeholders, no broken icons"),
                        ("把拍貼' + tag + '貼上牆", "held strip can paste on wall"),
                        ("仔細看拍貼' + tag", "held strip can inspect closely"),
                        ("把拍貼' + tag + '放進袋子", "held strip can go in bag"),
                        ("const imgs = [...vault, ...pasted]", "pasted strips append to back of wall gallery"),
                        ("boothStripWallSpot(BOOTH_STRIPS.filter", "each pasted strip gets its own wall spot")]:
        check(needle in src, f"street photo-pack: {why}", needle[:60])
    # Round36 venues invariants: sushi free tea pockets keepsakes inside
    # (free hand + keepsake: solo wrapper auto-pocketed, MP skipped, and
    # the keepsake rode the steady arm); ticket put-back is holder-aware
    # for a pocketed ticket (Frank's pocket returns from Frank, keepsake
    # pockets inside, ticket comes out into the freed hand).
    for needle, why in [("free hand + keepsake: solo wrapper auto-pocketed it, MP skipped — pocket inside or the keepsake rides the steady arm through reach+sip (café sip parity round36)",
                         "sushi tea pockets keepsakes inside, both heroes"),
                        ("handed to Frank (or in his pocket): he returns them himself, no Sydney mime + ticket teleported out of his pocket (scan parity round36)",
                         "ticket put-back holder-aware for pocketed ticket"),
                        ("Put back is pocket-exempt: item+keepsake pockets the keepsake inside, freeing the hand the ticket comes out into (round36)",
                         "ticket put-back pockets keepsake inside"),
                        ("ticket never teleports pocket -> counter",
                         "ticket put-back pocket take-out before counter reach"),
                        ("both holder hands full of non-pocketables: no reach through a held item, counter collects from the pocket (scan parity)",
                         "ticket put-back both-full no reach through item")]:
        check(needle in src, f"street round36-venues: {why}", needle[:60])
    # Sushi pack A (Claude) + Frank pair logic: seat-side slot, 5 plates,
    # capsule prize; pair take counts two, give/take-for-Frank unlimited,
    # per-person inserted counts, completion at checkout, Frank pays.
    for needle, why in [("counter(sh, 6.3, len / 2 - 3.1, len / 2 - 1.1", "sushi counter shortened/north (till unplugged)"),
                        ("BLK.push([-19.5, -18.2, -14.9, -14.8", "sushi staff half-door collider"),
                        ("assets/sushi-slot-sheet.png", "sushi slot screen sheet wired"),
                        ("SUSHI_BELT.take(SUSHI_SPOT[grabber][2])", "belt plate hides into the hand"),
                        ("beltHidden.has(i) && x < cx - .3", "belt gap refills on west straight"),
                        ("拿兩盤 · 一人一盤 NT$80", "pair take counts two"),
                        ("這盤給 Frank", "Sydney gives Frank hers, then takes her own"),
                        ("再拿一盤給 Frank", "take a plate for Frank"),
                        ("place.inserted++; SUSHI.slot++", "per-person slot counting"),
                        ("won = SUSHI.slot === 5", "five inserted plates spin the slot"),
                        ("if (SUSHI.pups % 5 === 0) return 'pochacco'", "Pochacco guaranteed every fifth win"),
                        ("GACHA_OTHERS = ['keroppi', 'badtzmaru', 'pompompurin', 'cinnamoroll']", "other four rotate, Frank's five only"),
                        ("preloadGachaPrizes(); } sushiExitWarned = false", "prize GLBs lazy-load on entering sushi"),
                        ("pendingPrize: SUSHI.pendingPrize, prizeBag:", "pending prize + rotation bag persist"),
                        ("g.visible = gachaPrizeVisible(g)", "fill root visibility from held/set-down/outlet state"),
                        ("ACT.held.has(g) || ACT.setDownList.includes(g) || SUSHI.outletPrize === g", "pocket/bag/locker fill cannot resurrect at origin"),
                        ("name === 'sushiPup' ? 'pochacco' : name.slice(6), true", "bag/pocket restore fills deferred (lazy initial)"),
                        ("su.pendingPrize === undefined ? 'pochacco'", "legacy pendingPup migrates to Pochacco"),
                        ("legacyOwed: SUSHI.legacyOwed || 0", "legacy owed-prize count persists"),
                        ("SUSHI.legacyOwed > 0 ? 'pochacco' : gachaNextPrize()", "second legacy owed prize is Pochacco, not rotation"),
                        ("if (SUSHI.legacyOwed > 0) SUSHI.legacyOwed--", "taking a legacy owed prize consumes exactly one"),
                        ("su.slot !== undefined ? num(su.slot) : legacyCredit;", "pre-slot credit surplus preserved whole (credit12 = two owed)"),
                        ("!h.putting && !q.userData.inBag && !q.userData.inLocker", "deposit/bag/locker arc excluded from pocket-fold save"),
                        ("!ACT.setDownList.includes(q) &&   // mid deposit/bag/set-down/locker arc", "set-down arc excluded from pocket-fold save"),
                        ("put ? put.to.x : p.position.x", "set-down save records arc landing spot, not mid-air"),
                        ("SUSHI.slot = su.slot !== undefined ? num(su.slot)", "slot restore preserves >14 surplus"),
                        ("lockerNeed[q.userData.name]--", "locker duplicate names count-aware on restore"),
                        ("!retrieved.has(q)", "locker retrieve distinct duplicate instances"),
                        ("pochacco-sanrio-3d-4739a4130ed742bfa9884f35db553d2f", "in-page credits carry model source URLs"),
                        ("SUSHI.pendingPup = true; SUSHI_SLOT.set(6)", "prize waits in outlet, turn never eaten"),
                        ("spot(-16.9, -13.7, WALK, 3.0, () => '💳 結帳 NT$", "checkout spot north, completion at till"),
                        ("欸你手都滿了啦，先放一個", "warm hands-full refusal"),
                        ("欸～還沒結帳喔", "warm unpaid-exit chef line"),
                        ("VPOSTERS.push(['v:sushi', px + .045, py, pz, PI / 2", "sushi selfie on west wall facing belt")]:
        check(needle in src, f"sushi pack A: {why}", needle[:60])
    check((street / "assets/sushi-slot-sheet.png").exists(),
          "sushi pack A: slot screen sheet asset present")
    for _f in ("gacha-pochacco.glb", "gacha-keroppi.glb", "gacha-badtz-maru.glb",
               "gacha-pompompurin.glb", "gacha-cinnamoroll.glb", "gacha-credits.md"):
        check((street / "assets" / _f).exists() and (street / "assets" / _f).stat().st_size < 400_000,
              f"sushi gacha: {_f} present, under 400 KB")
    check(not any(x in src for x in ("gacha-hello", "gacha-my-melody", "gacha-kuromi")),
          "sushi gacha: no Hello Kitty/My Melody/Kuromi prize")
    check("SUSHI_GACHA" not in src and "轉扭蛋 · 五盤換一次" not in src,
          "sushi pack A: door gacha machine gone (slot at seat)")
    # Round37 venues invariants: ticket holder pocket parity (scan/door
    # stub pockets keepsake inside, stub returns to holder's pocket),
    # buy-tickets combo both-full no reach through popcorn, concessions
    # Frank dest keepsake/ticket pockets beyond the pay-tap pocket.
    for needle, why in [("holder's own pocket: a Frank-held ticket/stub never teleports into Sydney's pocket (round37)",
                         "pocketTicket holder-aware"),
                        ("item+keepsake: keepsake pockets inside, ticket comes out into the freed hand (ticket put-back parity round37)",
                         "scan pockets keepsake inside"),
                        ("item+keepsake: keepsake pockets inside, stub out into the freed hand (scan parity round37)",
                         "door stub pockets keepsake inside"),
                        ("combo in both hands: no reach through the popcorn, tickets go straight to her pocket (round37)",
                         "buy tickets both-full no reach through item"),
                        ("Frank ticket+keepsake: pay tap pockets only the first keepsake, the dest keepsake/ticket must pocket too",
                         "concessions Frank dest pocket beyond pay pocket"),
                        ("Frank's needs its own mime here, into HIS pocket (round37)",
                         "combo Frank ticket pocket mime holder")]:
        check(needle in src, f"street round37-venues: {why}", needle[:60])
    # Round38 venues invariants: pocket take-out Show uses the landing
    # hand + post-swap other hand (not the not-yet-held prop read as R);
    # pocket -> bag extracts through a real hand (free / keepsake swap /
    # Frank bag hand) instead of binLowR through a held item + teleport.
    for needle, why in [("landing hand + post-swap other hand: showHeldStep read the not-yet-held prop as R",
                         "pocket take-out show landing-hand cradle"),
                        ("otherBusy override: pocket take-out show is built before the prop lands",
                         "cradleShow explicit post-sequence other-hand state"),
                        ("Pocket -> bag needs a real extraction hand (round38)",
                         "pocket-to-bag extraction hand gate"),
                        ("pocket -> hand -> bag, never pocket -> bag teleport",
                         "pocket-to-bag hip-pocket extraction before bag mouth"),
                        ("then it can come out of the pocket into the bag",
                         "pocket-to-bag both-full honest refusal names owner"),
                        ("post-pocket other hand, not build-time keepsake (round38)",
                         "shop/wardrobe pickup show post-pocket cradle")]:
        check(needle in src, f"street round38-venues: {why}", needle[:60])
    # Round39 venues invariants: combo cola take resolves its cradle at
    # step start (popcorn already landed); music zoneMix numeric-probe
    # continuity at the cinema corridor portal + upper z walls.
    for needle, why in [("combo built both takes before the popcorn landed",
                         "destReachPose late-resolved cradle for same-person combo"),
                        ("corridor omitted the plaza factor, target stepped .84->.50",
                         "music corridor portal plaza continuity"),
                        ("hard z=-63.5/-86 switch stepped the target .035<->.38",
                         "music upper cinema band z-edge blend")]:
        check(needle in src, f"street round39-venues: {why}", needle[:60])
    # Round40 venues invariants: Étoile sip glass tilts in the HoldL
    # cradle variant too (toast stays upright); film wind eases over the
    # auditorium door shut interval instead of stepping at x=23.
    for needle, why in [("toast glass upright through the raise/hold, tilts only once it reaches the lips",
                         "Étoile sip tilt covers sipGlassHoldL cradle variant"),
                        ("film wind stepped .0285->0 at the x=23 door plane (round40)",
                         "music film wind door-plane continuity")]:
        check(needle in src, f"street round40-venues: {why}", needle[:60])
    # Round41 venues invariants: Frank's root fork rides his empty L
    # fork hand (sushi/popcorn bucket in R, seatedEatLHoldR), with the
    # successor decay following hand.L; treat-in-L and Sydney L-eat
    # stay forkless.
    for needle, why in [("Frank's root fork also rides his empty L fork hand",
                         "Frank L-fork visibility seatedEatLHoldR"),
                        ("L-bite successor follows hand.L, not hand.R",
                         "Frank L-fork successor follow hand"),
                        ("Frank empty-L fork hand hands off too",
                         "Frank L-fork forkState hand-off")]:
        check(needle in src, f"street round41-venues: {why}", needle[:60])
    # Round42 venues invariants: the R fork hand is gated like Frank's L
    # (round41) -- a held café treat / cinema concession / hotpot
    # chopsticks in the R eating fist keeps no fork through the item,
    # plate-on-table courses (empty R) keep it, successor decay stops
    # if an item lands in the fork hand.
    for needle, why in [("the R fork hand was never gated the same way",
                         "fork only in empty R eating hand"),
                        ("treat/chopsticks in the R eating fist never had a fork to shrink",
                         "forkState R hand-off gated on empty R")]:
        check(needle in src, f"street round42-venues: {why}", needle[:60])
    # Hotpot pack v2 (Claude, Frank approved 2026-12-22): room deepened to
    # 11.2 m into the building mass, reception/cashier counter + north-facing
    # host + waiting bench (1224) at the front, six booths (hero unchanged),
    # sauce bar 2x13 on the back wall, waiter post (21.2,-72.2), host entry
    # greeting, counter checkout with cancel-reseat; sign, midnight gating,
    # noodle stage, dining/performance cameras, inside-only buttons,
    # Frank-pays completion and four-hands gates preserved; Frank's milk/spicy line preserved.
    for needle, why in [("kind: 'wrap', walk: 1, sign: 8, deep: 11.2", "hotpot deepened 8 -> 11.2 m, street face unchanged"),
                        ("[23.0, 80, -84.35, -64.65, -1, 4.2], [19.75, 23.0, -84.35, -80, -1, 4.2], [19.75, 23.0, -69.8, -64.65, -1, 4.2]",
                         "east mass split: only the hotpot room cut out, cinema/upper mass untouched"),
                        ("for (const [d, hero, lit] of [[4.1, true, true], [6.6, false, true], [9.1, false, false]])",
                         "six booths 15.6/18.1/20.6 a side, hero unchanged, 20.6 pair unlit (6 room lights total)"),
                        ("自己調 · 沾醬台", "sauce-bar banner text from the pack"),
                        ("const x0 = X(XS + 10.25), x1 = X(BACK - .1), za = cbZ, zb = stZ, xm = (x0 + x1) / 2, w = x1 - x0, n = 13",
                         "sauce bar spans the back wall between service station and ingredient cabinet, 2x13 wells"),
                        ("staff(sh, 9.7, 2.7, 'waiter'); STAFF[STAFF.length - 1].post = 'hotpotWaiter'",
                         "waiter post (21.2,-72.2) at the back service station, by post tag"),
                        ("north lane z -71.9, never across NOODLE_STAGE",
                         "waiter lane never crosses the noodle stage"),
                        ("hostE[2] = 0; hostE.post = 'hotpotHost'",
                         "host (13.1,-78.15) behind the counter facing north, waiter model"),
                        ("hostE.hi = '兩位嗎？這邊請～ · Table for two?'",
                         "entry greeting + wave is the host's, moved off the waiter order line"),
                        ("hostE.entryGreet = [11.8, 15.2, -76.6, -73.4]; hostE.greetCd = 60",
                         "host greet is an authored entry box 0.3 m inside the glass (street silent, natural door path covered), 60 s cooldown"),
                        ("if (P.x < ex0 && FR.x < ex0) c.entryGreeted = false",
                         "host wave/line once per visit: latch clears only when both heroes are back on the street"),
                        ("STAFF[STAFF.length - 1].hi = '加湯加菜，隨時叫我 · More broth or dishes, just call'",
                         "waiter ambient hi is a waiter's line, not the host's table-for-two (ROLE_HI waiter)"),
                        ("'帶位 · 結帳'", "counter sign text exact"),
                        ("g.fillText('1224', W * .5, H * .68)", "waiting number screen 1224 exact"),
                        ("staff half-gate seals the whole counter-to-booth gap",
                         "staff area sealed from players, no surf slit"),
                        ("clipStep('frank', 'wave', .8)", "booth entry: Frank 你先 wave, no chair pull"),
                        ("sitDown('sydney', HP_SEAT.syd, PI / 2", "Sydney slides into the west bench facing east"),
                        ("sitDown('frank', HP_SEAT.frk, -PI / 2", "Frank slides into the east bench facing west"),
                        ("cam: [PI, .26, 3.8]", "dining camera axis profile, midpoint target, both profiles + pot (fixer batch3)"),
                        ("label: '🥣 去調沾醬'", "optional sauce button after serving"),
                        ("HP.served && !HP.sauce", "sauce trip once per serving, 開動 works without it"),
                        ("[21.2, -74.15]", "sauce mark Sydney at the back-wall bar"),
                        ("[21.2, -74.85]", "sauce mark Frank at the back-wall bar"),
                        ("bowls back on the table, both back in their seats, state kept",
                         "sauce-trip cancel returns bowls + bodies, never strands a bowl in hand"),
                        ("frk: [[16.15, -72.6], [14.65, -73.9], [14.55, -75.65], [13.1, -76.45]]",
                         "checkout route west of the stage disc to Frank's counter mark (lane min 1.01 m from disc centre, no graze)"),
                        ("sydFace: PI, frkFace: PI, cam: [0, .22, 3.6]",
                         "checkout facing south at the counter, axis south camera, midpoint target (fixer batch3)"),
                        ("par([clipStep('frank', 'payphone', 1.6), staffPose(host, 'holdReach', .8, 1.6)])",
                         "Frank payphone tap, host holds the reader out"),
                        ("✕ before the tap: back to the seated, eaten-done state",
                         "checkout cancel reseats, no unpaid stand, nothing stranded"),
                        ("no unpaid stand-up: checkout itself stands them, walks to the counter and pays",
                         "stand-unpaid chain preserved through counter checkout"),
                        ("completion is the payment tap, and Frank is the one who pays",
                         "inviteDone('hotpot') only at Frank's NT$880 payment"),
                        ("0.3 m inside the glass (x 11.5): no button through the window",
                         "hotpot buttons inside-only (cross-shop rule)"),
                        ("spicy mala, west half = Sydney's side", "split pot: spicy Sydney (west) half, milk broth Frank's (east, Frank 2026-12-22)"),
                        ("tourHoldCrowd(['hotpotSit'], 'hotpot')",
                         "midnight south-18.1 NPC couple held until xt-midnight, waiting bench empty"),                        ("const NOODLE_STAGE = [15.6, -74.9, 0]", "noodle stage kept clear, facing the hero booth")]:
        check(needle in src, f"street hotpot-pack: {why}", needle[:60])
    check("hpS" not in src and "hpB" not in src,
          "street hotpot-pack: live chairs hpS/hpB and their slideChair flow deleted with the round tables")
    check(src.count("inviteDone('hotpot')") == 1,
          "street hotpot-pack: exactly one completion call (the payment tap)")
    check(src.count("兩位嗎？這邊請～") == 1,
          "street hotpot-pack: entry greeting only on the host, not the waiter order")
    # Wardrobe pack (Claude, five-pack 2026-12-22): fitting flow + stool +
    # curtain fade, fixed mirror/fitting cams, half-doors/plant, stock
    # restock another colour, clerk lines/nod, NPC exclusion, buttons
    # inside only, completion stays paid+owned at the till. Sign 9 and
    # clothes models are placeholders awaiting Frank.
    for needle, why in [("staff half-doors at both counter ends: no walking behind the till (wardrobe pack C)",
                         "wardrobe counter half-doors + BLK"),
                        ("potted olive tree closes the notch between the rail and the fitting rooms (wardrobe pack C)",
                         "wardrobe olive plant closes notch"),
                        ("the boyfriend stool facing the fitting rooms: Frank sits here (wardrobe pack A/Q23)",
                         "wardrobe boyfriend stool + CIRC"),
                        ("sign 9 + clothes are placeholders awaiting Frank's art/models (wardrobe pack)",
                         "wardrobe sign/clothes placeholders kept"),
                        ("display slot restocks another colour in 2 s (pack P2 stock)",
                         "wardrobe stock restock 2s another colour"),
                        ("replace, never mutate: the held clone shares the old material objects",
                         "wardrobe restock recolour never recolours held top"),
                        ("fitting-room curtain (left room): dynamic overlay in front of the baked",
                         "wardrobe dynamic fitting curtain"),
                        ("buttons inside only: threshold+0.3 m, shop z-span, no through-wall/neighbour buttons (cross-shop rule 2)",
                         "wardrobe buttons inside only"),
                        ("pack B fixed mirror cam: her side, the top and the mirror in frame",
                         "wardrobe mirror fixed cam 15.1,1.85,-23.6"),
                        ("pack A cam: over Frank's shoulder, her + curtain centred",
                         "wardrobe fitting cam 17.1,2.05,-28.6"),
                        ("boyfriend stool, facing the curtain (Q23 shared sit, seat top 6 cm over chair spec)",
                         "wardrobe Frank sits stool facing curtain"),
                        ("curtain closes behind her; she is inside, unseen",
                         "wardrobe fitting steps inside behind curtain"),
                        ("steps back out facing Frank on the stool",
                         "wardrobe reveal faces Frank"),
                        ("clerk nods once from afar, says nothing: this beat is theirs (pack P2)",
                         "wardrobe clerk nod no caption"),
                        ("Frank's reply (his line, 2026-12-22)",
                         "wardrobe Frank reply is Frank's own line"),
                        ("this stop is Frank buying for her, never her dressing Frank (pack \u00a76)",
                         "wardrobe fitting Sydney-only holder"),
                        ("NPCs neither enter nor linger in x15.5-19, z-33..-30 (pack Q22)",
                         "wardrobe fitting NPC exclusion box"),
                        ("clerk pickup line (pack P2)",
                         "wardrobe clerk pickup line"),
                        ("wardrobe clerk: entry line + revisit line (pack P2)",
                         "wardrobe clerk entry/revisit lines"),
                        ("wardrobe checkout thanks (pack P2); inviteDone fires only paid+owned below, top bagged in hand",
                         "wardrobe checkout thanks, completion in hands"),
                        ("(kind !== 'fashion' || inWardrobe())",
                         "wardrobe till button inside only"),
                        ("force-cancel: never left faded, curtained, seated or cam-locked",
                         "wardrobe fitting cancel restores all")]:
        check(needle in src, f"street wardrobe-pack: {why}", needle[:60])
    # Round26 world invariants: camera corner-graze sampling, tour user-close
    # guards, wave av, MP shared beat vs local standalone cine, alloc pools.
    for needle, why in [("for (let d = .18; d <= dist; d += .09)",
                         "inspect26 world: uniform .09 camera march, no corner-chord jump past walls"),
                        ("Math.min(40, Math.ceil(segLen / .09))",
                         "inspect26 world: segHit .09 spacing, no pane-corner sweep on fast yaw"),
                        ("function tourCloseBlocked()",
                         "inspect26 world: tourb/credits/tend user-close guards (MP join close stays direct)"),
                        ("stale av cycled the gait under the wave",
                         "inspect26 world: wave zeroes av (shuffle exempt), no march-in-place"),
                        ("get standalone() { return CINE_CAM.active && CINE_CAM.standalone; }",
                         "inspect26 world: MP glue can gate shared beats on local standalone cine"),
                        ("_crCandQ = [0, .38, -.38, .75, -.75]",
                         "inspect26 world: pooled crMove candidate arrays + best, no per-mover alloc"),
                        ("function crAsideTo(e, away, pref)",
                         "inspect26 world: hoisted step-aside, no per-member closure"),
                        ("function blobPut(x, y, z, ry, k = 1)",
                         "inspect26 world: hoisted blob put, no per-frame closure")]:
        check(needle in src, f"street round26: {why}", needle[:60])
    check("window.__cine.standalone" in bmp,
          "mp glue round26: shared beat never starts over local standalone opening/return")
    # Round27 world invariants: queue keeper vs freeze/tourHold, rejoin via,
    # perf coin return, zone-flip repick, lamp floor, restore ring, MP rejoin.
    for needle, why in [("function crQueueKeeperHold(Q)",
                         "inspect27 world: keeper gesture held through queue freeze/tourHold serving pause"),
                        ("e.qViaI = 0; Q.members.push(e)",
                         "inspect27 world: queue rejoin resets via index, no rope cut"),
                        ("return blocked past the clap window",
                         "inspect27 world: coin audience walks home past clap window, never stranded off-mark"),
                        ("T - _zPickT > .12",
                         "inspect27 world: zone flip repicks crowd same frame, throttled"),
                        ("(a.y - Y - 1.5) ** 2",
                         "inspect27 world: nearest lamps ranked by hero floor, not P.y=0"),
                        ("support(s.pos[0], s.pos[2], s.pos[1]) ?? surf(s.pos[0], s.pos[2], s.pos[1])",
                         "inspect27 world: refresh at counter ring restores there, not gate"),
                        ("const CR_GO_SKIP = new Set(",
                         "inspect27 world: seq go-skip kinds hoisted, no per-frame array"),
                        ("const _qTgt = [0, 0]",
                         "inspect27 world: queue target pooled, no per-member array")]:
        check(needle in src, f"street round27: {why}", needle[:60])
    check("a rejoin that evicted its own ghost sends peer-join with NO peer-leave" in mpjs,
          "mp round27: ghost-eviction rejoin still emits peer-join for glue convergence")
    # Round28 world invariants: serving-head qin cancel, dine keeper hold,
    # sit hero-hold gait, expired-save resurrection, proxy recolour churn,
    # queue waiter scan, governor counters, MP pending social.
    for needle, why in [("Q._serving === e",
                         "inspect28 world: serving head taken inside cancels serve, next member never shifted"),
                        ("keeperBlank: false, onServe: head => { Q._keeper = crewServe(-13.1, -59.35",
                         "inspect28 world: dine host keeper assigned for freeze hold, no prop blank on bow"),
                        ("stale moving/av cycled the gait march-in-place for the whole hold (round28)",
                         "inspect28 world: sit/stand hero-on-mark hold zeroes moving/av"),
                        ("expired blob must not resurrect pos/music/mem into a fresh save",
                         "inspect28 world: 12h expiry applies to save carry-over, not only restore"),
                        ("skipSig !== _impColSig",
                         "inspect28/29 world: proxy recolour once per skip-set identity change, not every frame"),
                        ("const _qTgt = [0, 0], _qWaitScratch = []",
                         "inspect28 world: queue capacity waiters one pooled CROWD scan per queue"),
                        ("GOV.slow = Math.min(2, GOV.slow + 1)",
                         "inspect28 world: governor slow/fast counters bounded at tier limits"),
                        ("['winter', 'midnight'].includes(s.ticketPocket.show)",
                         "inspect28 world: restored ticket show whitelisted")]:
        check(needle in src, f"street round28: {why}", needle[:60])
    check("function flushPendingSocial()" in mpjs,
          "mp round28: pending emote/handhold flush only on present partner, kept through empty welcome")
    # Round29 world invariants: hold-owner union (tour/cine/film), governor
    # tier persistence, proxy skip identity, queue av, seat allocs, snow cap,
    # MP pending-emote session ownership.
    for needle, why in [("const _holdOwners = { tour: null, cine: null, film: null, opening: null }",
                         "inspect29 world: crowd hold is a tour/cine/film owner union, one release never unholds another owner"),
                        ("tourHoldCrowd(shot.hold, 'cine')",
                         "inspect29 world: cine browse hold applies even while tour is on"),
                        ("tourHoldCrowd(['cinemaSit'], 'film')",
                         "inspect29 world: film audience hold is film-owned, credits/stop release only it"),
                        ("gov: GOV.tier,",
                         "inspect29 world: governor tier saved, weak phone does not restart at tier 0 every refresh"),
                        ("if (Number.isInteger(s.gov) && s.gov > GOV.tier) applyTier(clamp(s.gov, 0, 3))",
                         "inspect29/30 world: governor tier restored clamped before first frame, corrupt ignored, stale blob never undoes deeper device demotion"),
                        ("skipSig = (skipSig * 31 + ri + 1) >>> 0",
                         "inspect29 world: proxy recolour signature is skip identity, same-count swap still recolours"),
                        ("shuffle-delay standstill: stale av fed neighbour prediction",
                         "inspect29 world: queue qDelay standstill zeroes av"),
                        ("const _seatXfer = { pickfork:",
                         "inspect29 world: seated transfer map hoisted, no per-diner per-frame literals"),
                        ("snowMat.uniforms.cap.value = 14 * DPR; }   // flake cap follows resize/DPR here too, not only governor tier changes",
                         "inspect29 world: snow flake cap follows resize/DPR, not only tier changes")]:
        check(needle in src, f"street round29: {why}", needle[:60])
    check(mpjs.count("MP._pendingEmote = null;") >= 3,
          "mp round29: pending emote dropped on peer-leave and peer-stale, not flushed onto a rejoiner")
    # Round30 world invariants: MP stale-vs-welcome race, device governor
    # tier (MP/solo), held proxy/blob same-frame hide, queue qin vs freeze.
    for needle, why in [("localStorage.setItem('xt-gov-tier', GOV.tier)",
                         "inspect30 world: governor tier is device state written on every tier change, MP refresh keeps it"),
                        ("parseInt(localStorage.getItem('xt-gov-tier'), 10)",
                         "inspect30 world: device governor tier restored before first frame on MP and expired/fresh solo"),
                        ("held = hidden this frame, not at the next pick (round30)",
                         "inspect30 world: impTick skips tour-held proxies same frame (tour wander-return after crowdTick)"),
                        ("held actor: no shadow for the hidden body (round30",
                         "inspect30 world: blobTick skips tour-held proxy shadows"),
                        ("BEFORE the tourHold/freeze gates (round30)",
                         "inspect30 world: queue qin splice runs during dine freeze, inside guest leaves slot + starts insideT")]:
        check(needle in src, f"street round30: {why}", needle[:60])
    check("sockOpen ? 4000 : 20000" in mpjs and "welcome is authoritative" in mpjs,
          "mp round30: peer-stale never races welcome on resume/reconnect, socket-down silence long-capped")
    # Round31 world invariants: moving-car body solidity for heroes,
    # queue capacity waiters posed under freeze/tourHold, proxy recolour
    # on un-skip, seated blob by sitAmt, MP offline reconnect watchdog.
    for needle, why in [("function carPush(o, y, ox, oz)",
                         "inspect31 world: moving cars are bodies for heroes, least-penetration push-out"),
                        ("carPush(P, Y, ox, oz)",
                         "inspect31 world: Sydney solid to a stopped taxi flank, inward velocity killed"),
                        ("carPush(FR, FR.y, _hox, _hoz)",
                         "inspect31 world: handhold Frank solid to stopped taxis crossing the road"),
                        ("carPush(FR, FR.y, _tox, _toz)",
                         "inspect31 world: tour mark walk solid to stopped taxis"),
                        ("carPush(FR, FR.y, ox0f, oz0f)",
                         "inspect31 world: follow Frank never ends a step inside a car body"),
                        ("function crQueueWaitersPose(Q, dt, join)",
                         "inspect31 world: capacity waiters pose in every queue state, join only live"),
                        ("crQueueWaitersPose(Q, dt, false)",
                         "inspect31 world: waiters posed under tourHold/freeze without joining"),
                        ("Recolour on EVERY signature change incl. back to zero skipped (round31)",
                         "inspect31 world: proxy colours recompact when skip set empties"),
                        ("(e.sitAmt ?? (e.seat !== undefined ? 1 : 0)) > .5 ? .72 : 1",
                         "inspect31 world: proxy seated blob scale by sitAmt, tier-swap parity")]:
        check(needle in src, f"street round31: {why}", needle[:60])
    check("Reconnect watchdog (round31)" in mpjs and "_reconnectPending" in mpjs,
          "mp round31: missed online event reconnects via tick watchdog, backoff never defeated")
    # Round32 world invariants: cars floor-aware (skybridge phantom brake),
    # awareness per-hero floor (queue freeze / photo shot / step-aside),
    # untimed duck preserves a running hush, MP stuck-CONNECTING watchdog.
    for needle, why in [("skybridge deck (y 6.4) crosses every lane",
                         "inspect32 world: hero on skybridge does not hold car stop line"),
                        ("skybridge hero is not in the lane (round32)",
                         "inspect32 world: no phantom car braking for a hero above the lane"),
                        ("stall queues are ground-floor, per hero (round32)",
                         "inspect32 world: queue freeze reads each hero's own floor"),
                        ("per-hero floor (round32): Frank on the bridge",
                         "inspect32 world: photo in-shot reads each hero's own floor"),
                        ("either hero's floor (round32)",
                         "inspect32 world: step-aside/wave alive for Frank on the crowd floor"),
                        ("untimed base change under a running hush (round32)",
                         "inspect32 world: tour/venue duck cannot cut a timed hush short")]:
        check(needle in src, f"street round32: {why}", needle[:60])
    check("Stuck-CONNECTING watchdog (round32)" in mpjs and "_connectAt" in mpjs,
          "mp round32: wedged readyState-0 socket recycled by tick after 10 s")
    # Round33 world invariants: per-hero floor twins (go-skip / sit-stand
    # mark / clerk + standing nearSomeone), proxy item pool fragmentation
    # eviction, MP seq-reset recovery without peer-join.
    for needle, why in [("const heroNearPt = (x, z, y, r)",
                         "inspect33 world: per-hero floor helper, no Y-gated min(P,FR)"),
                        ("heroNearPt(s[1], s[2], e.y, 1.1)",
                         "inspect33 world: go-skip counts Frank camping the mark on-floor"),
                        ("heroNearPt(mx, mz, e.y,",
                         "inspect33 world: sit/stand never glides into Frank on the seat mark"),
                        ("heroNearPt(e.x, e.z, e.y, 4.5)",
                         "inspect33 world: clerk gesture needs a hero on the clerk floor"),
                        ("heroNearPt(e.x, e.z, e.y, dineStaff ? 11 : 4.5)",
                         "inspect33 world: dine/standing staff work for the hero on their floor"),
                        ("pool fragmentation (round33)",
                         "inspect33 world: stale-kind proxy items evicted, 44 cap unchanged")]:
        check(needle in src, f"street round33: {why}", needle[:60])
    check("Seq-reset recovery (round33)" in mpjs and "pushed === 'reset'" in mpjs,
          "mp round33: partner reload + lost peer-join recovers without stale kick")
    # Round34 world invariants: short-session seq reset, queue capacity
    # waiter stagger, roamer/full-staff either-hero awareness.
    for needle, why in [("Capacity waiters queue BEHIND the tail, staggered (round34)",
                         "inspect34 world: returning inside guests no longer stack on one approach mark"),
                        ("heroNearPt(mx, mz, e.y, 1.0)",
                         "inspect34 world: waiter never walks into a hero on its mark / tour-held"),
                        ("either hero on the roamer's floor (round34)",
                         "inspect34 world: Santa/caroler freeze/face/ho-ho for Frank split-floor"),
                        ("either hero on the staff floor (round34)",
                         "inspect34 world: full-model clerk greets/works for Frank at the counter")]:
        check(needle in src, f"street round34: {why}", needle[:60])
    check("MP._peerSeq >= 8 && s.seq <= 3" in mpjs,
          "mp round34: short/idle-session seq reset recovers, no stale kick on live partner")
    # Round35 world invariants: wrapper roamer/tree/arch keepsake+bags MP
    # parity, dine/cinema waiter waitLine, pool second-pass + eviction,
    # car flank, wave split eligible/sticky hero.
    for needle, why in [("keepsakes tuck away inside (MP skips wrapper auto-pocket; round35 roamer/tree/arch parity)",
                         "inspect35 world: roamer/tree/arch/couple/selfie/corner/wish pocket keepsakes inside seq"),
                        ("waitLine: [-8.55, -51.4, 0, .85, .85, 0]",
                         "inspect35 world: dine capacity waiters east of rope, off hero queue marks"),
                        ("waitLine: [-16.65, kz + 2.35, .85, 0, 0, -.85]",
                         "inspect35 world: cinema capacity waiters on vacate lane, off hero window lane"),
                        ("second-hand twin deferred to second pass (round35)",
                         "inspect35 world: pool mains claim before second-hand items at cap44 saturation"),
                        ("tray-top third piece deferred after baked2 (round35 integrator",
                         "inspect35 integrator: baked3 claims after baked2, never steals mains at cap44"),
                        ("Round35 integrator reconciliation (hands-npc any-age vs world mains-first+1.2 s)",
                         "inspect35 integrator: pool mains-first + deferred baked2/3 + any-age oldest-unused, cap44/IMP72"),
                        ("a > -2.6, not a > 0 (round35)",
                         "inspect35 world: car holds for hero/crosser beside rear flank, split crossing"),
                        ("eligible hero, not merely nearer (round35)",
                         "inspect35 world: wave earned by farther facing hero, sticky reactHero target")]:
        check(needle in src, f"street round35: {why}", needle[:60])
    check("_regressRun >= 3" in mpjs and "dropped regressed state still proves" in mpjs,
          "mp round35: reload first-seen seq>4 regressed-run reset + liveness, no stale kick")
    mv = re.search(r"memories/memories\.js\?v=(\d+)", src)
    check(bool(mv) and f"../street/memories/memories.js?v={mv.group(1)}" in mp,
          "memories.js ?v= matches src<->multiplayer (stale-cache guard)",
          f"src v={mv.group(1) if mv else '?'}")

    # ---- 2. asset references exist (literal + known dynamic expansions) ----
    refs = set(re.findall(r"['\"](\.\./outfits/[^'\"]+|assets/[^'\"]+|chars/[^'\"]+|lib/[^'\"]+|memories/[^'\"]+)['\"]", src))
    refs = {r.split("?")[0] for r in refs if not r.endswith("/")}
    role_file, crew_file = quoted_map(src, "ROLE_FILE"), quoted_map(src, "CREW_FILE")
    for f in set(role_file.values()):
        refs.add(f"chars/{f}.glb")
    crowd_models = set(re.findall(r"extra\('(\w+)'", src)) | set(re.findall(r"sitAt\('(\w+)'", src))
    for pool in re.findall(r"const (?:G|GS|GP) = \(\) => pick\(\[([^\]]+)\]\)", src):
        crowd_models |= set(re.findall(r"'(\w+)'", pool))
    crowd_models |= set(quoted_map(src, "LIFE")) | set(re.findall(r"(\w+): 1", re.search(r"UNIFORM = \{([^}]*)\}", src).group(1)))
    crowd_models |= set(crew_file.values())
    crowd_models -= {"student"}  # placeholder guard below re-adds via pool; harmless either way
    crowd_models.add("student")
    for mdl in crowd_models:
        refs.add(f"chars/crowd/{mdl}.glb")
    # instanced-prop file tables: PROPS/PLUSH/MERCH entries carry bare filenames
    for f in set(re.findall(r"'([\w.-]+\.glb)'", src)):
        refs.add(f"assets/{f}")
    # shop banners load via 'assets/' + bannerFile; tea pack planes via texPlane('*.png')
    bm = re.search(r"bannerFile = \{([^}]*)\}", src)
    if bm:
        refs.update(f"assets/{f}" for f in re.findall(r"'([^']+)'", bm.group(1)))
    refs.update(f"assets/tea/{f}" for f in re.findall(r"texPlane\('([^']+\.png)'", src))
    refs.update(f"assets/tea/{f}" for f in re.findall(r"'(lightbox-[^']+\.png)'", src))
    # invite card sub-assets are referenced from its own css/js, not src.html
    for sub in ("invite.css", "invite.js"):
        f = street / "assets/invite" / sub
        if f.exists():
            refs.update(f"assets/invite/{n}" for n in
                        re.findall(r"([\w.-]+\.(?:svg|png|woff2))", f.read_text(encoding="utf-8")))
    missing = sorted(r for r in refs if not (street / r).exists())
    check(not missing, f"assets: all {len(refs)} referenced paths exist", "; ".join(missing))
    golden["refs"] = sorted(refs)
    # orphan assets (loaded by nobody) = dead weight or a dropped loader
    on_disk = {f"assets/{p.relative_to(street / 'assets')}" for p in (street / "assets").rglob("*") if p.is_file()}
    orphans = sorted(r for r in on_disk - refs if not r.endswith((".txt", ".md")))   # licence/readme files are documentation, not dead weight
    (warn if orphans else ok)("assets: no orphan files in street/assets", "; ".join(orphans))

    # ---- 3. GLB inventory: every shipped GLB parses, clips/props inventoried ----
    glbs = {}
    for p in sorted(list((street / "chars").rglob("*.glb")) + list((street / "assets").glob("*.glb"))):
        rel = str(p.relative_to(street))
        try:
            glbs[rel] = glb_info(p)
        except Exception as e:  # noqa: BLE001 - report, don't crash the harness
            fail(f"glb parse: {rel}", str(e))
    ok("glb: parsed", f"{len(glbs)} files, {sum(g['bytes'] for g in glbs.values())/1e6:.1f} MB total")
    ext = {k: g["external_uris"] for k, g in glbs.items() if g["external_uris"]}
    check(not ext, "glb: no external image/buffer URIs (would 404 silently)", json.dumps(ext)[:300])
    big = {k: g["bytes"] for k, g in glbs.items() if g["bytes"] > 2_500_000}
    (warn if big else ok)("glb: none over 2.5 MB (meshopt budget)", json.dumps(big))
    golden["glb_clips"] = {k: sorted(g["clips"]) for k, g in glbs.items() if g["clips"]}
    golden["glb_bytes"] = {k: g["bytes"] for k, g in glbs.items()}

    # clip contract: ROLE_CLIP + literal emote()/acts. refs must exist in the file that plays them
    role_clip = quoted_map(src, "ROLE_CLIP")
    for role, clip in sorted(role_clip.items()):
        f = f"chars/{role_file.get(role, role)}.glb"
        clips = glbs.get(f, {}).get("clips", [])
        check(clip in clips, f"clip: ROLE_CLIP {role}='{clip}' in {f}", f"has {clips}")
    # scope literals by receiver where possible; unscoped p.emote() must exist in both heroes.
    # 'play' is the pianist's clip (outfits GLB), not a hero clip.
    scoped = {h: set(re.findall(rf"PEOPLE\.{h}\.emote\('(\w+)'", src)) for h in ("frank", "sydney")}
    unscoped = (set(re.findall(r"(?<!PEOPLE\.frank)(?<!PEOPLE\.sydney)\.emote\('(\w+)'", src)) |
                set(re.findall(r"acts\.(\w+)", src))) - {"play"}
    for hero in ("frank", "sydney"):
        clips = set(glbs.get(f"chars/{hero}.glb", {}).get("clips", []))
        want = sorted((scoped[hero] | unscoped) -
                      {c for c in scoped[hero] | unscoped
                       if c.endswith("_frank" if hero == "sydney" else "_sydney")})
        miss = [c for c in want if c not in clips]
        (warn if miss else ok)(f"clip: literal emote refs present in chars/{hero}.glb",
                               f"missing {miss}; file has {len(clips)} clips")
    for hero in ("frank", "sydney"):
        props = [n for n in glbs.get(f"chars/{hero}.glb", {}).get("nodes", []) if n.startswith("prop_")]
        ok(f"glb: chars/{hero}.glb prop_* nodes", f"{len(props)}: {sorted(props)}")
    # crowd LIFE clips: prop rule lives or dies on these existing
    life = quoted_map(src, "LIFE")
    for mdl, clip in sorted(life.items()):
        clips = glbs.get(f"chars/crowd/{mdl}.glb", {}).get("clips", [])
        check(clip in clips, f"clip: LIFE {mdl}='{clip}'", f"has {clips}")

    # ---- 4. interaction spot registry ----
    # z may be an expression (ZM - .9, TREE_S, ...), not just a bare number
    spots = re.findall(r"spot\(\s*([-\d.]+|SPOT\[0\]|[\w.]+),\s*([-\d.]+|[\w.]+(?:\s*[-+]\s*[\d.]+)?),\s*([\w. -]+?),\s*([\d.]+),\s*'([^']+)'", src)
    labels = [s[4] for s in spots]
    check(len(spots) >= 30, "spots: registry populated",
          f"{len(spots)} literal-label + {src.count('spot(') - len(spots) - 1} unparsed spot() call sites")
    # refreshAct keys buttons by stable spot id, so a shared label is only a
    # problem when two same-label spots can be co-visible (identical buttons).
    dup = [k for k, v in Counter(labels).items() if v > 1]
    overlap = []
    for i, sa in enumerate(spots):  # not a/b: `a` is the argparse namespace
        for sb in spots[i + 1:]:
            if sa[4] != sb[4]:
                continue
            try:
                d = ((float(sa[0]) - float(sb[0])) ** 2 + (float(sa[1]) - float(sb[1])) ** 2) ** .5
            except ValueError:
                continue  # expression coordinate; can't judge statically
            if d < float(sa[3]) + float(sb[3]):
                overlap.append((sa[4], round(d, 1)))
    (warn if overlap else ok)("spots: no co-visible duplicate labels (refreshAct keys by spot id)",
                               f"dup={dup} overlap={overlap}")
    wide = [(s[4], float(s[3])) for s in spots if float(s[3]) > 6]
    ok("spots: wide-radius spots (intentional globals only)", str(wide))
    golden["spot_labels"] = sorted(labels)
    # state kinds + lockMove discipline
    kinds = sorted(set(re.findall(r"kind:\s*'(\w+)'", src)))
    ok("states: kind inventory", ", ".join(kinds))
    check("ACT.lock = !!(s && s.lockMove) || !!ACT.run" in src,
          "states: setState lock invariant present (seated/riding can't be walked out of)")
    check(src.count("runSeq(") > 20, "states: runSeq call sites", str(src.count("runSeq(")))

    # ---- 5. tour stops ----
    # field-wise per stop: optional fields (lift:, corner:, ...) may be added
    # or reordered without silently dropping the stop from the registry
    tour = re.search(r"const TOUR = \[(.*?)\];", src, re.S)
    stops = []
    for t, body in (re.findall(r"\{\s*t:\s*'([^']+)'(.*?)\n\s*cap:", tour.group(1), re.S) if tour else []):
        zoom = re.search(r"zoom:\s*([\d.]+)", body)
        hold = re.search(r"hold:\s*\[([^\]]*)\]", body)
        stops.append((t, zoom.group(1) if zoom else "0", hold.group(1) if hold else ""))
    check(len(stops) == 13, "tour: 13 stops parsed (incl. sushi + baking studio)", f"{len(stops)}: {[s[0] for s in stops]}")
    crowd_kinds = set(re.findall(r"kind:\s*'(\w+)'", src))
    for t, zoom, hold in stops:
        holds = re.findall(r"'(\w+)'", hold or "")
        bad = [h for h in holds if h not in crowd_kinds]
        check(not bad, f"tour '{t}': hold kinds exist in crowd", str(bad))
        check(3 <= float(zoom) <= 15, f"tour '{t}': zoom sane (ZOOM_MAX=15)", zoom)
    golden["tour"] = [s[0] for s in stops]

    # ---- 6. music playlist + zone table invariants ----
    # scoped to the PLAYLIST block; tolerate extra numeric fields (start:, cueAt:, ...)
    plb = re.search(r"const PLAYLIST = \[(.*?)\];", src, re.S)
    pl = [(m.group(1), m.group(2), m.group(3),
           dict(re.findall(r"(\w+):\s*([\d.]+)", m.group(4))).get("start", ""))
          for m in re.finditer(r"\{\s*src:\s*'([^']+)',\s*title:\s*'([^']+)',\s*trim:\s*([\d.]+)([^}]*)\}",
                               plb.group(1) if plb else "")]
    check(len(pl) == 4, "music: 4-track playlist", str([p[1] for p in pl]))
    for srcp, title, trim, start in pl:
        p = street / srcp
        head = p.read_bytes()[:3] if p.exists() else b""
        check(p.exists() and (head == b"ID3" or head[:2] == b"\xff\xfb" or head[0:1] == b"\xff"),
              f"music: {title} file is MP3", f"{srcp} {p.stat().st_size if p.exists() else 0} bytes trim={trim}")
    golden["playlist"] = [p[1] for p in pl]
    golden["memories"] = {"v": mv.group(1) if mv else None,
                          "sha": hashlib.sha256(mem.encode()).hexdigest()[:12]}
    for needle, why in [("musicSlowUntil = wall + 7", "cinema music slow fade linger"),
                        ("zm.film ? .45", "film/countdown/credits duck to silence"),
                        ("cine, film }", "zoneMix reports cinema/film for fade + wall gates"),
                        ("smooth(2.2, -1.6, z)", "no music before arch"),
                        ("zoneMix", "zoneMix exposed via __sfx for golden table"),
                        ("wind + (.03 + .124", "corridor wind matched at portal, no door-plane step (round33 z-edge blend)"),
                        ("filmRelease(C.k)", "decrypted film blob revoked on stop/exit"),
                        ("FILM_PICK === film", "spent pick cannot replay on re-sit"),
                        ("window.__MP_PEER) { cineStop(true)", "partner join stops film: no double audio"),
                        ("thigh[LR]?|shin[LR]?|foot[LR]?", "layered clips strip L/R leg tracks (seated clap legs, stage B)"),
                        ("cineCamReturn(2.4)", "camera returns to couple framing as credits begin (stage B)"),
                        ("cineCamReturn(2.0)", "camera returns as stand-up begins, film keeps playing (stage B)"),
                        ("CINE_PLAY.cam = null", "look/pinch/wheel takes camera from cinema ease (stage B)"),
                        ("P.x < 20.5", "film/credits end past foyer fade zone, not at door plane (stage B)"),
                        ("clamp((P.x - 21.8) / 3, 0, 1)", "film/credits exit volume door gradient (stage B)"),
                        ("C.stopping", "audible stop fades out, no hard audio cut (stage B)"),
                        ("the ambient show is always on sale", "locked vault never soft-locks ticket window")]:
        check(needle in src, f"music zone: {why}", needle)

    # Tea counter pack (Claude, 2026-12-21; provisional 半糖少冰): partitions seal the
    # staff zone, counter/order marks/TEA_MENU labels unmoved, no new lights.
    for needle, why in [("tea: 'qingxin-qiquan-banner.jpg'", "banner restored to 清心齊全 (Frank 2026-12-22)"),
                        ("['清心齊全', '#155a3f'", "SIGNS fallback carries 清心齊全 banner name"),
                        ("counter(sh, 6.0, -3.0, 2.6, '#c98e56', '#f4efe6', 1.05, .8, false)",
                         "counter unmoved, pack colours, glow strip opted out"),
                        ("[zc - len / 2 + .25, zc - 3.0], [zc + 2.6, zc + len / 2 - .25]",
                         "partitions close both counter ends to the side walls"),
                        ("BLK.push([...bx, zc - 3.0, zc + 2.6, WALK + 3.39, 6])",
                         "header solid above the opening only"),
                        ("texPlane('since-band-2048x160.png', 5.6, .44", "SINCE band over opening"),
                        ("texPlane('counter-front-2048x384.png', 5.6, 1.05", "textured counter front"),
                        ("{ lambert: true }", "counter front eats shop light (Lambert)"),
                        ("texPlane('back-menu-1024x512.png', 2.8, 1.4, X(XS + DEEP - .06), WALK + 2.25",
                         "back menu lowered clear of header"),
                        ("'lightbox-a-pearl-512x1024.png', zc - 4.08", "south lightbox on partition"),
                        ("'lightbox-b-pear-512x1024.png', zc + 3.87", "north lightbox on partition"),
                        ("texPlane('standing-board-384x1024.png', .6, 1.6, X(XS + .07)",
                         "standing board pressed to glass inside"),
                        ("['清心福全 珍奶', '半糖少冰'", "TEA_MENU brand labels kept (Frank)"),
                        ("walkTo({ syd: [[16.7, -52.6]], frk: [[16.7, -51.7]]",
                         "hero order marks unmoved"),
                        ("Frank pays NT$", "Frank still pays at the tea counter"),
                        ("spot(15.6, -52.2, WALK, 3.0, '🧋 清心齊全 · 看菜單', openTeaMenu",
                         "one counter action opens tea menu paper (Frank 2026-12-23)"),
                        ("for (const drink of TEA_MENU) {", "seven drinks are menu items, not drawer actions"),
                        ("b.onclick = () => { closeTeaMenu(); orderTea(drink); }",
                         "menu item runs exact order sequence")]:
        check(needle in src, f"tea counter: {why}", needle[:70])
    check("qingxin-qiquan-banner" in src,
          "tea counter: 清心齊全 banner restored (Frank 2026-12-22)")
    # Frank decisions 2026-12-22 (text/shop only): tea shop is always 清心齊全 —
    # 半糖少冰 survives only as Sydney's sugar/ice spec in TEA_MENU entries and
    # the order-button labels the exempt regexes match; hotpot is spicy (Sydney)
    # + milk broth 牛奶鍋 (Frank, not tomato) with his 完美的搭配~ line; wardrobe
    # Frank answers her 好看嗎？ with 有喔，我覺得好看 on all three ask paths.
    for needle, why in [("tea: '清心齊全，今天喝哪一杯？", "SHOP_HI greeting names 清心齊全"),
                        ("staffGreet(c, 16.7, -52.6, '清心齊全，今天喝哪一杯？",
                         "counter greeting names 清心齊全"),
                        ("registerHolding(DYN.teaCup, '清心齊全的飲料'",
                         "her holding label names 清心齊全"),
                        ('registerHolding(DYN.teaCupF, "Frank 的清心齊全飲料"',
                         "Frank holding label names 清心齊全"),
                        ("['麻辣 · 牛奶鍋 · 營業到天亮'", "hotpot board: spicy + milk broth"),
                        ("[1.9, 1.68, 1.42]", "Frank pot half is creamy milk broth, not tomato"),
                        ("spicy mala, west half = Sydney's side", "Sydney pot half stays spicy"),
                        ("你麻辣、我牛奶鍋，完美的搭配~", "Frank's hotpot line at the booth"),
                        ("麻辣配牛奶鍋 NT$880", "waiter order line names both broths")]:
        check(needle in src, f"frank-decisions: {why}", needle[:70])
    for bad, why in [("'半糖少冰，今天喝哪一杯？", "no greeting calls the shop 半糖少冰"),
                     ("半糖少冰的飲料", "no holding label calls the shop 半糖少冰"),
                     ("Frank 的半糖少冰飲料", "no Frank holding label calls the shop 半糖少冰"),
                     ("麻辣 · 番茄", "hotpot board no longer tomato"),
                     ("tomato his", "hotpot comment no longer tomato for Frank")]:
        check(bad not in src, f"frank-decisions: {why}", bad[:70])
    check(src.count("有喔，我覺得好看") >= 3,
          "frank-decisions: wardrobe reply on show/mirror/fitting paths",
          f"count={src.count('有喔，我覺得好看')}")
    _invite = (street / "assets/invite/invite.js").read_text(encoding="utf-8")
    check("place:'清心齊全'" in _invite and "半糖少冰" not in _invite,
          "frank-decisions: invite-card tea stop is 清心齊全")
    check("__inviteRevealCam" in _invite and "Camera face-couple BEFORE loader reveal" in _invite,
          "loader-crash: invite parks face-couple camera at reveal start")

    # Cross-shop shared rules (Claude pack 2026-12-21, shared layer):
    # inShop interior gate, bouquet refund take-back, warm refusal,
    # idempotent completion handover. Applied to flowers/tea/bags/plush
    # + Santa first; other shops migrate in their own packs.
    for needle, why in [("const inShop = key =>", "shared inShop(key) interior gate helper"),
                        ("XS + (_inShopLatch[key] ? .15 : .3)", "threshold+0.3 m enter, 0.15 m hysteresis leave"),
                        ("P.z >= sh.z0 && P.z <= sh.z1", "own shop z-range: no neighbour-shop buttons"),
                        ("inShop('flowers')", "flower spots gated by inShop"),
                        ("inShop('tea')", "tea spots gated by inShop"),
                        ("inShop('bags')", "bag spots gated by inShop"),
                        ("inShop('plush')", "plush spots gated by inShop"),
                        ("好啦先不買，錢退回來了 · NT$880 refunded", "bouquet refund caption, human wording"),
                        ("staffPose(c, 'holdReach', .6, 1.2)", "florist reaches out to take the bouquet back"),
                        ("staffPlace(c, item, [17.55, WALK + 1.08, -60.55], .3)", "bouquet returned to the counter vase, never vanishes"),
                        ("if (!paid || ACT.held.get(item)?.person === PEOPLE.sydney) return [];",
                         "unpaid cancel free, hers already = no take-back/no refund"),
                        ("const warmRefusal = (c, line) =>", "shared warm-refusal helper"),
                        ("Ho ho～人好多，我們往樹那邊站 · Let’s step over by the tree", "Santa crowded: warm line + next step"),
                        ("欸你手都滿了啦，先放一個", "hands-full refusal in Frank's tone"),
                        ("const handoverDone = (id, ready = true) =>", "idempotent completion handover helper"),
                        ("_handoverDone.has(id)", "no double inviteDone on revisit/double done"),
                        ("handoverDone('flowers', ACT.held.get(item)?.person === PEOPLE.sydney)",
                         "flowers tick only when bouquet in her hand"),
                        ("handoverDone('tea', paid && ACT.held.get(DYN.teaCup)?.person === PEOPLE.sydney)",
                         "tea tick only when paid cup in her hand")]:
        check(needle in src, f"cross-shop: {why}", needle[:70])
    check("refundCaption(880)" not in src,
          "cross-shop: bouquet refund no longer uses the generic refund caption")
    # Pochacco House redesign (Frank 2026-12-22): nearest-only localized
    # shelf rows, one representative per kind, no phantom hand after bagging.
    for needle, why in [("localGroup: 'pochacco-pickup'", "Pochacco pickups share nearest-only local group"),
                        ("arr.findIndex(q => q.localGroup === s.localGroup) === i", "refreshAct keeps only nearest local-group spot"),
                        ("function spawnCatalogItem(kind, collection = false)", "catalog collection flag defaults false"),
                        ("remaining.map(k => spawnCatalogItem(k, true))", "only clerk-gathered buy-all pieces are collection"),
                        ("if (ACT.held.has(it)) detach(it); it.visible = false; it.userData.owned = true", "bagging detaches held item: no phantom hand"),
                        ("const pochaRemaining = (held = [])", "buy-all completes remaining set, no duplicate re-offer"),
                        ("const GIANT_PRICE = 3880", "giant Santa buyable NT$3,880 separate from 15-kind set"),
                        ("shopItem: 'giantSanta'", "giant has separate shopItem, buy-all set unchanged"),
                        ("!giantOwned()", "owned giant display does not duplicate"),
                        ("name === 'giantSanta'", "giant refresh restore branch"),
                        ("!(prop.userData.twoHands && !prop.userData.owned)", "owned giant can set down, unpaid cannot floor-drop"),
                        ("if (prop.userData.twoHands) return true;", "giant put-back exit exists anywhere"),
                        ("nearPlace(-17.3, -36.6, 2.8, WALK)", "Pochacco checkout extra is counter-local"),
                        ("a.id === actSpotOrder[0] && !a.localGroup", "nearest-only shelf rows exempt from hysteresis lock"),
                        ("...(ACT.setDownList || [])", "owned set-down kinds count: buy-all never re-charges after refresh"),
                        ("ACT.held.get(it)?.putting", "checkout cancel recovers mid-arc item, no counter orphan"),
                        ("全部各一件|補齊|已經在試了", "blocked 補齊 refusal keeps drawer open"),
                        ("register only now, synchronously adopted by runSeq", "catalog pickup registers pending after GLB load, flush cannot race it"),
                        ("if (!prop.parent) scene.add(prop)", "attach re-adds prop to scene: no invisible phantom hand"),
                        ("restored set-down piece is not a refused pickup", "legacy set-down catalog restore exempt from pending flush"),
                        ("pochaRemaining(held).length === items.length", "buy-all load window rechecks remaining kinds")]:
        check(needle in src, f"pochacco-redesign: {why}", needle[:70])
    check("catalogPickup('hoodieS3'" not in src and "catalogPickup('capS3'" not in src,
          "pochacco-redesign: legacy hoodie/cap are the single S3 representatives")
    check(src.count("catalogPickup('") == 12,
          "pochacco-redesign: 12 catalog + 3 legacy = 15 kinds", f"count={src.count(chr(99)+'atalogPickup(')}")
    # Bake pack (Claude, 2026-12-22) + cross-shop completion/buttons:
    # island/apron/cake cameras inside the studio, cake in the window
    # corner, staff half-door (player-only BLK, teacher passes), class-time
    # NPC exclusion, teacher two-hand box + leave line, and completion only
    # when Frank has paid NT$880 AND the box is back in Sydney's hands.
    for needle, why in [("const BAKE_CAM = [0.3, 0.32, 3.4]", "island camera inside, NE, Frank in portrait frame"),
                        ("const APRON_CAM = [PI, .22, 3.4]", "apron camera from the south, aprons in frame"),
                        ("cam: APRON_CAM", "apron walks share APRON_CAM"),
                        ("spot(-13.0, -40.9, WALK, 2.4, '🍓 看看蛋糕'", "cake spot at the window corner"),
                        ("syd: [[-12.95, -40.95]], frk: [[-13.7, -41.3]]", "cake marks facing NE"),
                        ("cam: [-2.5, .22, 3.4]", "cake camera per pack"),
                        ("const kx = X(XS + .55), kz = zc + 4.2", "cake pedestal moved to (-12.05,-40.0), no dead nook"),
                        ("gz - .05, gz + .05, -1, WALK + .95, 'player'", "staff half-door BLK is player-only"),
                        ("b[6] !== 'player'", "crSolid skips player BLK: teacher lane passes the half-door"),
                        ("e.bakeBrowser = true", "bake browsers tagged for class exclusion"),
                        ("browsers leave the studio and wait on the sidewalk", "NPC exclusion while BAKE.stage set"),
                        ("const inBakeShop = () => P.x < -11.8", "bake buttons inside only (cross-shop)"),
                        ("tillInside() && (kind !== 'bags' || inShop('bags'))", "bake till button inside only"),
                        ("teacher two hands lift/present the box", "teacher two-hand box handover"),
                        ("say2('下次再來 · Come again next time')", "mid-class leave: teacher only says come again"),
                        ("const bakeHandBack = T === TILLS.bake", "cookie box hand-back, not bagged to Frank"),
                        ("paid NT$880 AND the box is in Sydney's hands", "completion moment per cross-shop rules"),
                        ("(!bakeHandBack || sydBox)", "done callback never completes bake into a bag"),
                        ("Sydney needs a free hand for the cookie box", "four-hands refusal names Sydney"),
                        ("cookieBox: { till: 'bake'", "cookie box still pays at the bake till"),
                        ("price: 880", "NT$880 price unchanged")]:
        check(needle in src, f"bake pack: {why}", needle[:70])
    check("cam: [0, .22, 3.8] })" not in src.split("spot(-13.85, -39.85")[1].split("spot(")[0]
          if "spot(-13.85, -39.85" in src else False,
          "bake pack: return-aprons walk no longer uses the in-wall camera")
    # Opening music floor + Pistachiola seated camera (2026-12-21):
    # music starts in the opening zoom pan, holds through handover +
    # tutorial outside the arch (sole exception), then the arch gradient
    # owns it again; cafe two-shot from the NW side, exact return,
    # look/wheel/pinch input cancels the authored ease.
    invite_js = (street / "assets/invite/invite.js").read_text(encoding="utf-8")
    for needle, why in [("SFX.openingHold(true, 'pre')", "opening shot engages music floor at zoom-pan start"),
                        ("openingFloorEff", "opening floor south-weighted, deep-town gradients unflattened"),
                        ("floorEff > .03", "opening floor starts playlist, musicStarted latch prevents double-start"),
                        ("openingHoldPhase === 'pre' && P.z < -1.6", "pre-tutorial arch entry releases floor to spatial gradient"),
                        ("const CAFE_CAM = [Math.PI, .14, 4.1, -.16, -.66, 0]", "cafe seated cam north-profile two-shot centred on table, not SE corner/NW NPC table"),
                        ("cam: CAFE_CAM, camId: 'cafe'", "cafe sit walk uses other-side framing"),
                        ("cafeCamRestoreStep()", "cafe stand/cancel exact camera return"),
                        ("camUserTake", "look/wheel/pinch input cancels cafe authored camera")]:
        check(needle in src, f"opening/cafe-cam: {why}", needle)
    for needle, why in [("openingMusic(true, 'tut')", "tutorial holds opening music floor outside arch"),
                        ("openingMusic(false)", "tutorial end releases floor, arch exit fades as before")]:
        check(needle in invite_js, f"opening/cafe-cam: {why}", needle)
    # Verifier fixes 2026-12-22 (Claude packs on 225bd5c): fireworks state/camera/
    # teleport/duck/fade, bag texture gate, plaque supports. Behaviour evidence is
    # the headless probe in the batch report; these needles pin the guards.
    for needle, why in [("if (!window.__MP_ROLE) { try { FWS.seen = localStorage.getItem('xt-fw-main')",
                         "MP same-origin: fireworks-seen neither read nor written in MP"),
                        ("seen && !done.tree must still complete: replay the MAIN show",
                         "seen-but-not-done replays main, encore never completes"),
                        ("fwEnd(FWS.mode === 'main' && FWS.t >= 90)",
                         ">45m walk-away completes only after the finale was watched"),
                        ("encore never seizes -- pill only",
                         "encore crane is pill-only, no auto seize"),
                        ("window.__fwCamOn = () => FWS.cam && (FWS.at === 'corner' || FWS.fromCorner || !fwBusy())",
                         "busy pauses the crane too"),
                        ("CINE outranks the fireworks crane",
                         "crane never outranks an authored CINE shot"),
                        ("if (Math.hypot(P.x, P.z + 63.5) > 14) return;",
                         "no couple-spot teleport when far"),
                        ("fwBusy() || window.__MP_PEER) return;",
                         "no teleport while busy or together in MP"),
                        ("gen !== fwFadeGen",
                         "fade generation: stale callback cannot re-seize crane"),
                        ("another owner (tour) already holds the fade black",
                         "fireworks fade never clears the tour fade"),
                        ("duckState: () => ({ tgt: duckTgt, restore: duckRestore, until: duckUntil })",
                         "duck ownership probe exported"),
                        ("Math.min(FWS.duckPrior ?? SFX.bed(), SFX.bed())",
                         "duck restores the interrupted level, capped at bed"),
                        ("Texture gate (verifier 2026-12-22): map is assigned ONLY on load",
                         "bag textures gated: fallback colour until load"),
                        ("asset('assets/bags/' + file) + '&r=1'",
                         "bag texture one retry, then fallback colour"),
                        ("asymmetric footprint: A-frame feet splay BEHIND the board",
                         "plaque collider covers back feet, face side unchanged"),
                        ("FW.push({ pts, vel, t: -b * .45 })",
                         "midnight burst array FW, not show-state FWS (name collision)"),
                        ("QUESTION FOR CLAUDE (verifier 2026-12-22): CAR_QUEUE is dead code",
                         "carousel queue dead code left with Claude question")]:
        check(needle in src, f"verifier1222: {why}", needle[:70])
    invite_js = (street / "assets/invite/invite.js").read_text(encoding="utf-8")
    check("localStorage.removeItem('xt-fw-main')" in invite_js and "__fwResetSeen" in invite_js,
          "verifier1222: 再約一次 clears fireworks-seen with the card")
    check("__invite.state = state" in invite_js,
          "verifier1222: 再約一次 repoints __invite.state (no stale done.tree)")
    check("bags/*.png (6 textures)" in (repo / "ASSETS.md").read_text(encoding="utf-8"),
          "verifier1222: ASSETS ledger row for bag pack textures")
    # Overnight inspector fixes 2026-12-22: paid-item put-back truth, named
    # hands-full refusals, bunny-ears refund, card lock + deferred grade.
    for needle, why in [("item.userData.owned = true; item.userData.putBack = null; ACT.bouquetPaid = false",
                         "paid bouquet handover clears put-back (no silent NT$880 loss)"),
                        ("boxed = her baked cookies, not shelf stock",
                         "boxed cookie box clears put-back"),
                        ("() => refundCaption(65, DYN.teaCup)",
                         "paid tea put-back refunds per cup NT$65 (untouched only, food rule)"),
                        ("then join the queue",
                         "Etoile queue-tail hands-full refusal names blocker"),
                        ("then go in the booth",
                         "photo-booth entry hands-full refusal names blocker"),
                        ("then wave or ride",
                         "carousel wave/ride hands-full refusal names blocker"),
                        ("let earsPaidNow = false",
                         "bunny ears refund keyed to real tap, not pre-tap latch"),
                        ("if (refund) refundCaption();",
                         "bunny ears paid-not-worn refund caption, no invented price"),
                        ("src === 'invite-card'",
                         "memLock reconcile knows invite card/grade sources")]:
        check(needle in src, f"overnight1222: {why}", needle[:70])
    for needle, why in [("overlayLock(true, 'invite-card')",
                         "open card takes memLock source (no WASD behind card)"),
                        ("overlayLock(false,'invite-card')",
                         "close card releases memLock source"),
                        ("function autoGrade(tries)",
                         "auto-grade defers until no run/lockMove, bounded poll")]:
        check(needle in invite_js, f"overnight1222: {why}", needle[:70])
    # Card decisions 2026-12-22 (Frank): grade = 4 questions + ONE score
    # Sydney enters herself (no preset choices), Frank reply by score range;
    # red left bar removed, flipped red cover-back (left) taps closed and
    # cover front taps open; tutorial lines otherwise unchanged.
    invite_css = (street / "assets/invite/invite.css").read_text(encoding="utf-8")
    for needle, why in [("function scoreReply(score)", "grade reply keyed by entered-score range"),
                        ("score > 100", "grade range: over-100 reply"),
                        ("score >= 90", "grade range: 90s reply names deducted points"),
                        ("score >= 80", "grade range: 80s reply"),
                        ("score >= 60", "grade range: pass reply"),
                        ('id="g-score" type="number"', "Sydney enters the score (input, not choices)"),
                        ("就這個分數", "single entered-score submit"),
                        ("state.gradeScore = score", "entered score persisted"),
                        ("coverBack.onclick", "flipped red cover-back taps closed"),
                        ("點左邊翻開的紅色封面，卡片就合起來", "tutorial teaches cover-back tap, other lines kept")]:
        check(needle in invite_js, f"card1222: {why}", needle[:70])
    check("SCORES" not in invite_js and "GRADE_QUESTIONS" not in invite_js,
          "card1222: preset score choices + revert flag gone")
    check("spine" not in invite_js and "spine" not in invite_css,
          "card1222: red left bar (spine) removed from js+css")
    check("#grade #g-score" in invite_css, "card1222: score input styled")
    check("歡迎再次回到聖誕小鎮" not in invite_js
          and "想必上次的約會應該很開心" not in invite_js
          and "if (returning || state.handed)" in invite_js,
          "revisit1222: welcome lines removed (crash reload also returning), returning flow kept")
    # Invite persistence 2026-12-22 (Frank: schedule lost on refresh, only
    # position survived): rev-versioned card state in xt-invite-v1 + mirror
    # inside xt-state-v1 + IndexedDB record, newest rev wins; pagehide /
    # visibility / heartbeat re-saves; grade answers + graded-at-score-entry;
    # unlock key resolves on IDB tx commit and closes connections so ?fresh
    # deleteDatabase is not blocked. Behaviour: tools/invite_persist_gate.mjs.
    for needle, why in [("revOf(blob.invite) > revOf(state)", "xt-state mirror adopted when newer rev"),
                        ("indexedDB.open('xt-invite-v1', 1)", "card schedule IndexedDB record"),
                        ("rec.epoch === (window.__xtFreshEpoch || '')", "IDB record epoch-tagged (?fresh invalidates)"),
                        ("addEventListener('pagehide', function(){ save(true); })", "card saves on pagehide"),
                        ("setInterval(function(){ save(); }, 5000)", "card heartbeat re-save flushes lost first write"),
                        ("state.gradeAnswers[qi]", "grade answers persist per tap"),
                        ("state.gradeScore = score; state.graded = true; save(true);", "graded at score entry, forced save"),
                        ("rev:revOf(state)", "再約一次 carries rev (mirrors cannot resurrect finished date)"),
                        ("!state.welcomed", "welcome line once ever, returning never re-greeted")]:
        check(needle in invite_js, f"invite-persist1222: {why}", needle[:70])
    check("invite: (() => { const cur = window.__invite && __invite.state" in src
          and "deleteDatabase('xt-invite-v1')" in src,
          "invite-persist1222: xt-state mirror written by saveState; ?fresh deletes invite IDB")
    _mem = (street / "memories/memories.js").read_text(encoding="utf-8")
    check("tx.oncomplete" in _mem and "db.close()" in _mem,
          "invite-persist1222: unlock IDB resolves on tx commit, connections close")
    _bld = re.search(r"const BUILD = '([0-9]{8}[a-z]+)'", src)
    check(bool(_bld) and f"invite.js?v={_bld.group(1)}" in src
          and f"invite.css?v={_bld.group(1)}" in src,
          "revisit1222: invite js/css ?v= rides BUILD (hardcoded bust, BUILD alone won't refetch)")
    # Overnight what-if fixes 2026-12-22 (batch 2): orn interior gates,
    # roamer refusal + arrival guards, paid put-back refunds, show floor.
    for needle, why in [("when: () => inShop('orn'),   // interior gate",
                         "ornament pickup gated to orn interior, refusal inherits o.when()"),
                        ("when: () => inShop('orn'),   // ornament parity",
                         "snow globe pickup gated to orn interior"),
                        ("(kind !== 'orn' || inShop('orn')) && mineHeld().length && frkPayOkFor",
                         "orn till pay spot inside orn only"),
                        ("false,   // retired 12/24 with the bags-first gate",
                         "tills no longer ask for the bags before paying (Frank 12/24)"),
                        ("(kind !== 'orn' || inShop('orn')) && mineHeld().length && !frkPayOkFor",
                         "orn till hands-full inside orn only"),
                        ("listen ? '🎵 手滿了' : '🎅 手滿了'",
                         "roamer hands-full refusal spot exists"),
                        ("() => nearRoamer() && nearestRoamer() && !(sydFreeOrPocket() && frkObserverOrPocket())",
                         "roamer refusal same gate + nearest-only, hides when hands free"),
                        ("arrivedOrCancel('sydney', m[0][0], m[0][1])",
                         "roamer Sydney arrival guard"),
                        ("arrivedOrCancel('frank', m[1][0], m[1][1], '等 Frank 過來 · Wait for Frank', 2.0)",
                         "roamer Frank arrival guard, 2.0 tolerance"),
                        ("() => refundCaption(80, DYN.chestnuts))",
                         "chestnuts paid put-back refunds NT$80 on placed (untouched only)"),
                        ("() => refundCaption(null, DYN.vendorCup)));   // through the rope-lane east entry",
                         "vendor cocoa paid put-back refund, no invented price (untouched only)"),
                        ("const frankOtherFloor = () => Math.abs((FR.y ?? Y) - Y) > 2.2",
                         "show other-floor check matches approachFrankSteps"),
                        ("if (frankOtherFloor()) { say2('等 Frank 過來 · Wait for Frank'); return false; }",
                         "showSeq refuses other-floor Frank, no seq"),
                        ("if (frankOtherFloor()) { say2('等 Frank 過來 · Wait for Frank'); return; }",
                         "globe shake refuses other-floor Frank")]:
        check(needle in src, f"overnight1222b: {why}", needle[:70])
    # Overnight camera/cosmetics batch 2026-12-22 (batch 3): authored cams
    # inside the glass, show-refusal drawer, nearest roamer refusal.
    # (Its partial-refund caption was superseded by the food rule below.)
    for needle, why in [("cam: [.05, .18, 3.6]", "wardrobe pickup axis cam inside glass, midpoint target (fixer batch3; deep ray blocked by rail)"),
                        ("cam: [.35, .24, 3.4]", "snow globe cam east inside shop, fir-clear both holders"),
                        ("const nearestRoamer = () =>", "nearest-roamer refusal dedupe"),
                        ("d === od && role === 'santa'", "roamer tie-break exactly one refusal"),
                        ("吃過了就不能放回去囉", "first bite/sip teaches no-put-back (food rule)"),
                        ("label: '🎟️ 給 Frank 看', info: true", "ticket show refusal keeps drawer"),
                        ("label: '🔮 搖一搖雪球', info: true", "globe shake refusal keeps drawer"),
                        ("label: '👕 秀一下', frankOk: true, info: true", "wardrobe show refusal keeps drawer")]:
        check(needle in src, f"overnight1222c: {why}", needle[:70])
    check(src.count("info: true, fn: () => showSeq(") >= 18,
          "overnight1222c: every show/try/hug extra keeps drawer on refusal",
          str(src.count("info: true, fn: () => showSeq(")))
    # Snow-globe Frank-holder camera 2026-12-22: one shared cam for both
    # holder variants (shopPickup swaps marks, camera targets Sydney);
    # east angle must stay fir/glass-clear with no march clamp, and the
    # holder/partner marks + faces (exact put-back return) must not move.
    for needle, why in [("holder: [13.85, -15.7], partner: [13.85, -14.85]",
                         "snow globe holder/partner marks unchanged"),
                        ("hFace: PI / 2, pFace: 2.2, cam: [.35, .24, 3.4]",
                         "snow globe faces unchanged, east cam"),
                        ("Frank-holder cam (14.98,-11.75)",
                         "snow globe Frank-holder cam geometry recorded"),
                        ("no march clamp either holder; marks/faces/put-back unchanged (exact return)",
                         "snow globe no-clamp + exact-return rationale recorded")]:
        check(needle in src, f"snowglobe-cam1222: {why}", needle[:70])
    check("cam: [-.55, .24, 3.6]" not in src,
          "snowglobe-cam1222: old fir-clipping west cam gone")
    # Overnight verifier P2s 2026-12-22 (batch 4): handbag cam inside the
    # glass (south axis; north hits the boutique north wall). Its café
    # no-refund captions were superseded by the food rule below.
    for needle, why in [("cam: [-3.1, .18, 3.6], clip: 'showitem'", "handbag pickup axis cam inside glass, midpoint target (fixer batch3)")]:
        check(needle in src, f"overnight1222d: {why}", needle[:70])
    check("NT$110 不退款" not in src and "沒吃完也全額退" not in src,
          "food-rule: old no-refund / partial-full-refund captions gone")
    # Fixer batch3 cameras (Inspector E): showSeq inside-out reframe +
    # exact return, midpoint targets, per-kind catalog cams, checkout axis.
    for needle, why in [("function coupleCamPick(", "showSeq inside-out picker present"),
                        ("camMarchClear", "march probe: desired==actual, no silent clamp"),
                        ("showCamReframeStep", "showSeq reframes before the clip"),
                        ("showCamRestoreStep", "showSeq exact camera return"),
                        ("const CATALOG_CAM = {", "per-kind catalog camera table"),
                        ("camYaw: 0, counterX: -18.85", "plush till axis camera"),
                        ("couple beats target the midpoint, not Sydney alone",
                         "walkTo midpoint camOff derivation"),
                        ("midpoint target both holders",
                         "shopPickup midpoint both holder variants")]:
        check(needle in src, f"fixer-batch3-cam: {why}", needle[:70])
    check("cam: [2.6, .22, 3.4]" not in src,
          "fixer-batch3-cam: uniform catalog cam gone")
    check("cam: [-T.face - .4, .26, 3.8]" not in src,
          "fixer-batch3-cam: checkout backs-to-lens cam gone")

    # Frank food rule 2026-12-22: untouched food/drink put back = refund;
    # after a bite/sip no put-back, only finish/share/give/trash. Touched
    # is portions-derived (hand-over/seated/refresh-proof), every put-back
    # path gates on it, touched held items offer trash before finished.
    for needle, why in [
            ("const edibleTouched = prop =>", "touched derived from portions"),
            ("const ediblePutBackOk = prop => !prop.userData.trash && !edibleTouched(prop)",
             "put-back gate: untouched and not trash"),
            ("if (!pb || !ediblePutBackOk(prop) || !putBackPlace(prop)",
             "drawer put-back rows gated on untouched"),
            ("prop.userData.putBack && ediblePutBackOk(prop) && putBackPlace(prop)",
             "holding-state put-back gated on untouched"),
            ("Already tasted — it cannot go back: finish it, share it, or throw it away",
             "stale put-back buttons refuse tasted food out loud"),
            ("...(edibleTouched(prop)   // touched: no put-back, so trash is offered before it is finished too",
             "touched held food offers trash before finished"),
            ("if (!h || h.putting || !(prop.userData.trash || edibleTouched(prop)))",
             "throwAway accepts touched-unfinished, refuses untouched"),
            ("function* nearestBinGen(x, z, y)",
             "bin routing is a generator: tap handler never sweeps grids synchronously (Frank freeze)"),
            ("const gen = nearestBinGen(from[0], from[1], from[2]);",
             "throwAway routes async in time slices between frames"),
            ("if (best && d0 >= best.len) break;",
             "bin candidates sorted + pruned by straight distance"),
            ("Direction-run compression ONLY",
             "simplifyPath never re-scans support() per segment"),
            ("Already tasted — no refund: finish it, share it, or throw it away",
             "refundCaption refuses tasted items"),
            ("refundCaption(ediblePrice(prop), prop);   // untouched concessions",
             "concessions untouched put-back refunds (was silent)"),
            ("refundCaption(ediblePrice(DYN.popcorn), DYN.popcorn)",
             "popcorn untouched put-back refunds"),
            ("DYN.cola.userData.paidPrice = 50", "combo cola refund share NT$50 (90+50=140)"),
            ("() => refundCaption(110, DYN.cafeCup)", "café cocoa untouched put-back refunds NT$110"),
            ("() => refundCaption(110, DYN.cafeCupF)", "Frank café cocoa untouched put-back refunds NT$110"),
            ("Sample back on the stand — free, nothing to refund",
             "free sample untouched put-back caption"),
            ("放回（沒碰過）· 退 NT$'", "café treat untouched seated return + refund"),
            ("丟掉' + treat.name + ' · 不退款", "café treat tasted seated trash, no refund"),
            ("refundTreatIfUntouched(); resetEdible(treat.prop)",
             "café stand-up clear refunds untouched treat too"),
            ("放回迴轉台（沒碰過）· 不算 NT$40", "sushi untouched plate returns un-charged"),
            ("放回 Frank 的（沒碰過）· 不算 NT$40", "Frank sushi untouched plate returns un-charged"),
            ("already tasted: finish it, hand it back, or throw it away",
             "hand-over caption never promises put-back for tasted food"),
            ("p.userData.paidPrice ?? null]),   // paidPrice: combo cola refunds NT$50 after a refresh too",
             "paid price persists across refresh")]:
        check(needle in src, f"food-rule: {why}", needle[:70])

    # Opening series title v2 2026-12-22 (Frank-approved Claude pack):
    # PNG layers only, scrim required, proportional cues, decode gate,
    # reduced/low-tier fallbacks, bottom duplicate removed for opening.
    for needle, why in [("opening: { dur: 16.8, title: null,",
                         "opening bottom #cinetitle duplicate removed (title null, no titleAt)"),
                        ("assets/opening-title-mobile-letters.png",
                         "mobile 1080 title layers wired"),
                        ("assets/opening-title-desktop-letters.png",
                         "desktop 1960 title layers wired"),
                        ("rgba(10,7,18,.58) 0%,rgba(10,7,18,.30) 52%",
                         "scrim band present (gold-on-purple contrast)"),
                        ("--otw:min(calc(95vw - env(safe-area-inset-left)",
                         "mobile title width 95vw minus safe areas, capped 100vh"),
                        ("--ottop:calc(max(6.5dvh,env(safe-area-inset-top)) + 23.5dvh)",
                         "mobile title top below letterbox + 23.5dvh"),
                        ("clamp(560px,54vw,980px)",
                         "desktop/landscape title width clamp"),
                        ("ms = st / dur * 25200",
                         "title cues proportional to authored opening clock"),
                        ("OT.shown = OT.ready && !OT.failed",
                         "decode gate: not decoded by scrim cue = no title this run"),
                        ("OT.mode = (CINE_CAM.comfort || window.__comfort) ? 'reduce'",
                         "reduced-motion/comfort title mode"),
                        ("GOV.tier >= 2) ? 'low'",
                         "low GOV tier title fallback (fade, no mask/sheen)"),
                        (".ot-out{transition:opacity 250ms ease!important}",
                         "skip/interrupt/MP-join 250ms title fade"),
                        ("if (CINE_CAM.id === 'opening' && !CINE_CAM.returning) otFrame(st, shot.dur)",
                         "title driven from cineCamRender authored time, never while returning"),
                        ('aria-label="Christmas Town — A date story for Sydney and Frank"',
                         "title accessible label, Sydney-and-Frank order")]:
        check(needle in src, f"opening-title-v2: {why}", needle[:70])
    check("titleAt: [2.2, 7.3]" not in src,
          "opening-title-v2: old bottom-title window gone")
    # Frank opening fixes 2026-12-22: camera never behind wall, Frank
    # staged/held, title actually written with golden glow edge.
    for needle, why in [("function openingCamGuard(followPos)",
                         "opening camera clearance guard present"),
                        ("base.z = Math.min(base.z, 30.65)",
                         "opening lens clamped south of department facade"),
                        ("base.x = Math.max(base.x, -12.55)",
                         "opening lens clamped east of skybridge"),
                        ("CINE_CAM.frankStage = mark",
                         "Frank staged to one beside mark in gate band"),
                        ("opening hold: exact mark",
                         "Frank frozen exact during opening, no wandering"),
                        ("linear-gradient(100deg,#000 0 49.65%,transparent 50.35% 100%)",
                         "title narrow writing edge, not broad fade"),
                        ("ot-write-glow",
                         "title golden glow writing trail"),
                        ("weak tier: same narrow writing edge",
                         "low tier title still written, no plain fade")]:
        check(needle in src, f"opening-fixes-20261222: {why}", needle[:70])
    for _f in ("opening-title-mobile-letters.png", "opening-title-mobile-ornament.png",
               "opening-title-mobile-stars.png", "opening-title-mobile-subtitle.png",
               "opening-title-desktop-letters.png", "opening-title-desktop-ornament.png",
               "opening-title-desktop-stars.png", "opening-title-desktop-subtitle.png"):
        _p = street / "assets" / _f
        check(_p.exists() and _p.stat().st_size < 400_000,
              f"opening-title-v2: {_f} present, under 400 KB")

    # Tiny Pixel loading V3 2026-12-22 (Frank-approved ChatGPT pack):
    # dark B, L36%, original 160px frames, lamp/bench/snow piles, warm
    # column light, mystery text, finish rides existing veil-off moment.
    for needle, why in [("今天要一起去哪裡呢...", "loading text 1, no destination"),
                        ("前面好像有什麼耶...", "loading text 2"),
                        ("那是...", "loading text 3, never answered"),
                        ("assets/loading/couple-walk.png", "160px atlas wired"),
                        ("assets/loading/couple-walk-warm.png", "warm atlas wired"),
                        ("assets/loading/snow-pile-a.png", "snow pile A wired"),
                        ("assets/loading/snow-pile-b.png", "snow pile B wired"),
                        ("image-rendering:pixelated", "hard pixel edges, pixelated CSS"),
                        ("--tw-art:min(172.8px,36vw,22dvh)", "L36% couple width"),
                        ("@keyframes tw-walk", "compositor sprite-step walk, no canvas RAF"),
                        ("animation:tw-walk 1.2s linear infinite", "8 frames x 150ms walk cycle (hold keyframes, linear: compositor-safe on WebKit)"),
                        ("87.5%,99.99%{transform:translate3d(-75%,-50%,0)}", "walk hold keyframes: frame 8 held to the loop end"),
                        ("animation:tw-pass 12s linear infinite", "props pass on compositor transform"),
                        ("will-change:transform", "loader layers promoted off main thread"),
                        ("__bootLongTasks", "boot long-task timing evidence"),
                        ("yield a frame + macrotask between decodes", "GLB decodes never chain over loader"),
                        ("prefers-reduced-motion: reduce", "reduced-motion static loader"),
                        ("setTimeout(() => window.__tinyLoadFinish(), 150)", "ready signal still rides existing moment, loader guard holds sequence"),
                        ('rel="preload" as="image" href="assets/loading/couple-walk.png', "loader sprite preloaded high priority, no initial walk pause"),
                        ('decoding="sync" fetchpriority="high"', "loader couple sync decode: characters present at first paint, never empty scrolling scene (Frank)"),
                        ("@keyframes tw-couple-in", "loader beginning eased: couple walks in from left, settles centre (Frank)"),
                        ("line 3 at 9 s + ~1 s slight delay = trigger 10 s when ready", "last line and ending trigger near-simultaneous, slight delay"),
                        ("hold line 3 + walk + glow, no cycle restart", "not ready: hold line 3 until ready, trigger 0.8 s after"),
                        ("assets/loading/couple-ending.png", "point/pull/run ending strip wired"),
                        ("@keyframes tw-ending-frames", "ending poses compositor step frames"),
                        ("@keyframes tw-run-out", "couple runs out right edge"),
                        ("@keyframes tw-wipe", "leftover scene warm edge wipe, no plain fade"),
                        ("tw-stage-exit", "leftover scene dragged right with couple (Frank: background exit moves WITH runners)"),
                        ("to{transform:translate3d(100%,0,0)}", "loader panel dragged right off-screen, town revealed from left"),
                        ("translateX(calc(-50% + 18vw))", "loader stage parallax dragged right, not left against runners"),
                        ("hide inline BEFORE dropping tw-revealing", "loader end flicker: no dark #load flash over town at teardown"),
                        ("only now does #load go transparent", "loader end flicker: no throttled-town patch through ending couple before slide"),
                        ("failure message + retry must be visible", "loader never-trap: load-fail clears destroy inline-hide (verifier P0)"),
                        ("restoring message visible: clear any destroy inline-hide", "loader never-trap: context-loss message clears inline-hide"),
                        ("pause art with clock: hidden time never counts", "hidden tab pauses loader art + clock together"),
                        ("credit it to before the block, never add a cycle", "ready during long task does not add extra cycle"),
                        ("ffVisMs>30000", "never-trap force release 30 s visible after first frame"),
                        ("#load p:not(.tw-copy)", "watchdog beat never overwrites loader copy"),
                        ("@keyframes tw-warm", "warm light opacity at lamp pass, compositor only"),
                        ("performance.now() - HERO_LOAD.ff > 18000", "18 s hero cap from first frame, loader never traps town"),
                        ("__townFirstFrame", "loader guard releases after first frame + 30 s"),
                        ("visibility:hidden;transition:opacity .9s,visibility 0s .95s", "finished veil can never trap taps"),
                        ("!PEOPLE.sydney || !FR.p", "opening dwell never frames placeholder heroes"),
                        ("heroesReady", "invite rotate/opening gate on real heroes"),
                        ("town must not render full-rate behind the opaque veil", "loader-crash: town render throttled under opaque loader"),
                        ("frame._veilRenders > 45", "loader-crash: shader-compile frames full-rate, then 4 fps under veil"),
                        ("veil-throttled renders never demote the governor", "loader-crash: throttled renders not a governor sample"),
                        ("transform wipe, never full-screen clip-path over WebGL", "loader-crash: no full-screen clip-path wipe"),
                        ("one warm strip, no clipped halves", "loader-crash: fewer promoted loader layers"),
                        ("startGuard();   /* clock starts with the CSS art at mount", "loader: no JS gate before the walk, clock starts with the art at mount (2026-12-22 root cause)"),
                        ("camera face-couple before reveal", "loader-crash: opening camera set before town shows"),
                        ("opening dwell/clock never advance hidden under the loader", "loader-crash: opening gated while veil opaque"),
                        ("never persist spawn/hidden state over the saved night", "loader-crash: save gated while veil opaque"),
                        ("context-loss restore with ready town reveals immediately", "loader-crash: restore never replays 10 s loader")]:
        check(needle in src, f"loading-v3: {why}", needle[:70])
    _ltot = 0
    for _f in ("couple-walk.png", "couple-walk-warm.png", "couple-ending.png", "streetlamp.png",
               "bench.png", "snow-pile-a.png", "snow-pile-b.png"):
        _p = street / "assets" / "loading" / _f
        _ltot += _p.stat().st_size if _p.exists() else 0
        check(_p.exists(), f"loading-v3: {_f} present")
    check(_ltot < 190_000, "loading-v3: total assets under 190 KB incl ending strip (palette PNGs)", str(_ltot))

    # ---- 7. collider census (runtime probes are tier 2; census catches swept deletions) ----
    census = {k: len(re.findall(k + r"\.push\(", src))
              for k in ("BLK", "CIRC", "GBLK", "CAMBLK", "DECKS", "GROUND", "BLD", "SPOTS2")}
    ok("colliders: push-site census", json.dumps(census))
    golden["collider_census"] = census
    for fn in ("function solidAt", "function blockedAt", "function support", "probe: (x, z, y)"):
        check(fn in src, f"colliders: {fn} present (tier-2 probe hook)")
    # Deadlock/dead-space batch 2026-12-21 (tools/deadlock_gate.mjs is the
    # behaviour gate; these needles only pin the mechanisms it exercises).
    for needle, why in [
            ("for (const r of [.15, .3])",
             "support ring samples .15+.3: no hugging strip over thin rope/glass colliders"),
            ("function segSurf(x0, z0, x1, z1, y)",
             "centre-clear segment guard for body pushes + watchdog (no through-wall landing)"),
            ("(no door gacha machine: pack A puts the slot at her seat",
             "sushi door gacha removed by pack A (bbe212d gacha-move superseded: no window pocket)"),
            ("support(P.x, P.z, Y) === null || free <= 3",
             "stuck watchdog also rescues enclosed support-valid pockets/body pins, not only ring"),
            ("segSurf(P.x, P.z, px, pz, Y)",
             "Sydney body-ring push never lands across a wall in a void strip")]:
        check(needle in src, f"deadlocks: {why}", needle)

    # ---- 8. memories API contract (photo-booth regression class) ----
    mem_api = re.search(r"window\.MEM = \{(.*?)\n  \};", mem, re.S)
    api = sorted(set(re.findall(r"(\w+)\s*(?=[,:])", mem_api.group(1))) |
                 set(re.findall(r"get (\w+)", mem_api.group(1)))) if mem_api else []
    used = sorted(set(re.findall(r"MEM\.(\w+)", src)))
    check(all(u in api for u in used), "memories: every MEM.* used by town exists in memories.js",
          f"used={used} api={api}")
    guarded = len(re.findall(r"typeof MEM\.\w+ === 'function'", src))
    ok("memories: typeof-guarded call sites (old-cache tolerance)", str(guarded))
    vault = street / "memories/vault.json"
    try:
        v = json.loads(vault.read_text())
        ok("memories: vault.json parses", f"keys={sorted(v)[:8]} bytes={vault.stat().st_size}")
    except Exception as e:  # noqa: BLE001
        fail("memories: vault.json parses", str(e))

    # ---- 9. debug hooks tier-2 depends on ----
    for hook in ("__town", "__spots", "__tour", "__act", "__sfx", "__crowd", "__people", "__stage"):
        check(hook in src, f"hooks: window.{hook} present")

    # ---- optional tiers ----
    for needle, why in [("inspect-takeout", "bag take-out inside bag inspection only"),
                        ("bagsDist < 3.2 && !bagsFloor", "pick bags up only next to the bags"),
                        ("ticketPlace()", "ticket rows at box office/usher only"),
                        ("putBackPlace(prop)", "put-back at its own shelf/counter/shop"),
                        ("extraPlace(prop, b)", "holding extras shop/Frank-local"),
                        ("LOCKERS.forEach(lockerBank)", "two paid locker banks"),
                        ("lockers: ACT.lockers.length ? ACT.lockers : null", "locker contents persist (Frank 12/24: several loads)"),
                        ("寄放袋子 · Frank 付 NT$50", "locker deposit Frank pays")]:
        check(needle in src, f"street localize: {why}", needle[:60])
    check("outbag:" not in src, "street localize: no drawer out-of-bag rows")
    check(src.count("id: 'atrium'") == 1 and src.count("id: 'arch'") == 1,
          "street localize: exactly two lockers")
    # Frank 2026-12-22: all action buttons Chinese, concise.
    for needle, why in [("label: '💳 去櫃檯結帳'", "till extra Chinese"),
                        ("'🧍 站起來'", "stand-up exit Chinese"),
                        ("'🙌 手滿了'", "hands-full refusal Chinese"),
                        ("'🤝 牽手'", "hold-hands spot Chinese"),
                        ("/仔細看拍貼/.test(b.label)", "strip inspect locality regex follows label"),
                        ("/請 Frank/.test(b.label)", "ask-Frank locality regex follows label"),
                        ("const info = /旋轉木馬在前面|開心果的在菜單裡|走近架子|先拿袋子|手滿了|先驗票", "info-refusal regex follows Chinese labels"),
                        ("'🎬 坐下來看電影'", "cinema sit Chinese"),
                        ("const pocketExempt = /口袋|播放《", "pocketExempt regex follows Chinese labels"),
                        ("/站起來|🎠 下來|離開|好了|放手/.test(l)", "stuck-push rescue recognises Chinese exits"),
                        ("registerHolding(DYN.popcorn, '爆米花'", "held-prop names Chinese in drawer rows"),
                        (r"it.label.replace(/^\S+ (吃|喝)/, '')", "cinema ask-Frank stripper follows Chinese verbs"),
                        ("const drink = /喝/.test(e.verb), steps = []", "shareEdible drink test follows Chinese verb"),
                        ("'🍿 爆米花 NT$90'", "concessions menu Chinese, price kept")]:
        check(needle in src, f"chinese-actions: {why}", needle[:60])
    for gone in ("'🧍 Stand up'", "'🙌 Hands full'", "'💳 Pay at the till'",
                 "'🎟️ Show Frank'", "'🗑️ Throw away'"):
        check(gone not in src, f"chinese-actions: English label gone {gone}")
    if a.exec_:
        import subprocess, tempfile
        mod = re.search(r'<script type="module">(.*?)</script>\s*</body>', src, re.S).group(1)
        with tempfile.TemporaryDirectory() as td:
            Path(td, "town.mjs").write_text(mod)
            for f, args in [("town.mjs", ["node", "--check", f"{td}/town.mjs"]),
                            ("memories.js", ["node", "--check", str(street / "memories/memories.js")]),
                            ("mp.js", ["node", "--check", str(repo / "multiplayer/mp.js")])]:
                p = subprocess.run(args, capture_output=True, text=True)
                check(p.returncode == 0, f"syntax: node --check {f}", p.stderr.strip()[:300])
        for name, args in [("build_multiplayer --check",
                            ["python3", str(repo / "tools/build_multiplayer.py"), "--check"]),
                           ("multiplayer protocol test",
                            ["node", str(repo / "multiplayer/test_mp.mjs")])]:
            p = subprocess.run(args, capture_output=True, text=True, cwd=repo)
            check(p.returncode == 0, f"exec: {name}", (p.stdout + p.stderr).strip()[-300:])
    if a.pages:
        import urllib.request
        base = "https://frankwu0405.github.io/2026Christmas"
        for rel in ("street/index.html", "multiplayer/index.html", "street/memories/memories.js"):
            try:
                with urllib.request.urlopen(f"{base}/{rel}", timeout=20) as r:
                    live = r.read()
                local = (repo / rel).read_bytes()
                check(live == local, f"pages: {rel} byte-identical to tree",
                      f"live={len(live)} local={len(local)} "
                      f"sha live={hashlib.sha256(live).hexdigest()[:10]} local={hashlib.sha256(local).hexdigest()[:10]}")
            except Exception as e:  # noqa: BLE001
                warn(f"pages: {rel} fetch", str(e))

    if a.write_golden:
        Path(a.write_golden).write_text(json.dumps(golden, indent=1, ensure_ascii=False))
        ok("golden: written", a.write_golden)
    if a.golden:
        g = json.loads(Path(a.golden).read_text())
        for k in ("spot_labels", "tour", "playlist", "refs"):
            check(g.get(k) == golden.get(k), f"golden: {k} unchanged",
                  f"golden={len(g.get(k, []))} now={len(golden.get(k, []))} "
                  f"added={sorted(set(golden.get(k, [])) - set(g.get(k, [])))[:5]} "
                  f"removed={sorted(set(g.get(k, [])) - set(golden.get(k, [])))[:5]}")
        gm = g.get("memories", {})
        check(not (gm.get("sha") != golden["memories"]["sha"] and gm.get("v") == golden["memories"]["v"]),
              "golden: memories.js changed => ?v= must bump (stale-cache load-stop class)",
              f"golden v={gm.get('v')} sha={gm.get('sha')} now v={golden['memories']['v']} sha={golden['memories']['sha']}")
        for k, v in g.get("glb_clips", {}).items():
            check(golden["glb_clips"].get(k) == v, f"golden: clips {k}",
                  f"removed={sorted(set(v) - set(golden['glb_clips'].get(k, [])))}")

    fails = [r for r in R if r[0] == "FAIL"]
    if a.json:
        print(json.dumps({"results": R, "golden": golden}, ensure_ascii=False, indent=1))
    else:
        for lvl, name, detail in R:
            print(f"{lvl:4} {name}" + (f"  [{detail}]" if detail else ""))
        print(f"\n{sum(1 for r in R if r[0]=='PASS')} pass, "
              f"{sum(1 for r in R if r[0]=='WARN')} warn, {len(fails)} fail")
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(main())
