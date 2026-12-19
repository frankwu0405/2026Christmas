#!/usr/bin/env python3
"""Regenerate multiplayer/index.html from street/src.html.

The multiplayer page is a generated fork of single-player street: never
hand-edit multiplayer/index.html. Every divergence is an anchored
replacement below, and the build fails loudly if an anchor is missing or
ambiguous, so a street batch that moves an anchor breaks this build instead
of silently shipping a stale/broken multiplayer page.

    python3 tools/build_multiplayer.py           # regenerate
    python3 tools/build_multiplayer.py --check   # fail if committed page is stale

What the anchors do:
  * asset rebase: lib/ assets/ chars/ memories/ -> ../street/...
    (../outfits/... is already correct from both routes, left alone)
  * HDRI: street/src.html carries a __HDRI__ placeholder; the data URI is
    lifted from the built street/index.html so both pages share one sky.
  * role swap: local hero = ?role= identity, companion = the other person,
    with identity-correct heights, load priority, stride and handhold clips.
  * remote branch in frankTick + reconnect grace (companion holds still for
    5 s instead of teleporting into AI-follow on a refresh blip).
  * couple interactions gated while a partner is present (option A in the
    2026-12-19 multiplayer inspection): proximity spots, put-backs, held-prop
    extras (Drink/Show), runSeq and the tour are solo-only together;
    emotes + handhold stay live.
    Solo/waiting mode keeps the full AI-companion interactions.
  * handhold: broadcast both ways, proximity-gated start, auto-release on
    separation (glue), identity clips, companion steers to the correct side.
    State reconciliation in __mpFrame converges a one-sided hold (receiver
    was >2 m on its interpolated remote when the event landed).
  * midnight sync: local xt-midnight broadcasts t:'midnight'; the partner
    runs MEM.midnight() (deduped there). Re-sent on peer join so a partner
    who joins/reloads after midnight still gets the post-midnight world.
    Initiation stays solo (corner hug + tour are gated together).
  * spawn offset by role so the couple never merge into one avatar.
  * version stamp: window.__MP_BUILD = hash of the generated page (with the
    stamp placeholder), also cache-busting mp.js. Partners on different
    builds warn each other via the state handshake.
  * one UI (glue): status + invite + emotes, textContent only (room code is
    sanitised in mp.js and never interpolated into innerHTML).
"""
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "street" / "src.html"
BUILT_STREET = ROOT / "street" / "index.html"
OUT = ROOT / "multiplayer" / "index.html"

GLUE = r'''
<script src="mp.js?v=__MP_BUILD__"></script>
<script>
(function () {
  'use strict';
  var MP = ChristmasMP.init({ server: 'wss://christmas-town.christmas-town-frank.workers.dev' });
  window.__MP = MP;
  var scene = function () { return window.__mpScene; };
  var nameOf = function (r) { return r === 'frank' ? 'Frank' : 'Sydney'; };

  /* ---- one UI: status + invite + emotes, top-left under the top bar ---- */
  var bar = document.createElement('div');
  bar.id = 'mp-bar';
  bar.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));' +
    'top:calc(64px + env(safe-area-inset-top));z-index:6;display:flex;flex-direction:column;' +
    'gap:8px;align-items:flex-start;max-width:min(84vw,420px)';
  var statusEl = document.createElement('span');
  statusEl.className = 'pill';
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.textContent = 'Connecting…';
  bar.appendChild(statusEl);
  var row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
  bar.appendChild(row);
  function btn(label, fn) {
    var b = document.createElement('button');
    b.className = 'pill'; b.textContent = label; b.onclick = fn;
    row.appendChild(b); return b;
  }
  var newRoomBtn = btn('✨ Start a new room', function () { location.href = MP.newRoomLink(); });
  newRoomBtn.style.display = 'none';
  btn('🔗 Copy invite link', function () {
    var link = MP.link();
    function done() { setStatus('Invite link copied 💌 Send it to ' + nameOf(MP.role === 'frank' ? 'sydney' : 'frank')); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done, function () { prompt('Copy invite link', link); });
    } else prompt('Copy invite link', link);
  });
  var emoteQ = { local: null, remote: null };
  [['👋 Wave', 'wave'], ['💛 Heart', 'heart'], ['👏 Clap', 'clap']].forEach(function (e) {
    btn(e[0], function () {
      MP.sendEmote(e[1]);
      emoteQ.local = { name: e[1], at: performance.now() };
    });
  });
  document.body.appendChild(bar);

  var lastState = 'connecting', buildWarn = '', leaveTimer = 0;
  var pendingHoldUntil = 0;   // partner reached for our hand while too far: retry until this time
  var holdSuppress = false;   // we let go locally: state reconciliation must not resurrect the hold from the partner's stale handhold:true
  var localMidnight = false, midnightEcho = false;   // echo = this midnight came from the partner: do not send it back
  document.addEventListener('xt-midnight', function () {
    localMidnight = true;
    if (midnightEcho) { midnightEcho = false; return; }
    if (MP.peerPresent) MP.sendMidnight();
  });
  function setStatus(t) { statusEl.textContent = t; }
  function refreshStatus() {
    if (MP.terminal) {
      setStatus(MP.terminal === 'room-full'
        ? 'This room already has two people 💔 Start a new room below'
        : 'That role is taken in this room — start a new room below');
      newRoomBtn.style.display = '';
      return;
    }
    var who = 'You are ' + nameOf(MP.role) + ' · room ' + MP.room;
    var tail = MP.peerPresent ? ' · partner here 💛 Together mode: interactions are solo for now'
      : ' · waiting for partner (solo interactions on)';
    var head = { connecting: 'Connecting… ', reconnecting: 'Reconnecting… ',
      offline: 'Offline — will reconnect… ', suspended: 'Paused in background… ',
      connected: '', terminal: '' }[lastState] || '';
    setStatus(head + who + tail + buildWarn);
  }
  MP.onStatus = function (s) { lastState = s; refreshStatus(); };

  function syncUrl() {
    // Refresh rejoins the same room/role; whitelist params (keep mock/fps dev flags).
    var keep = new URLSearchParams(location.search);
    var u = new URL(location.href); u.search = '';
    u.searchParams.set('room', MP.room);
    u.searchParams.set('role', MP.role);
    u.searchParams.set('v', MP.build);
    if (keep.get('mock') === '1') u.searchParams.set('mock', '1');
    if (keep.has('fps')) u.searchParams.set('fps', '');
    history.replaceState(null, '', u.toString());
  }
  function peerGone(kind) {
    buildWarn = '';
    pendingHoldUntil = 0; holdSuppress = false;
    window.__MP_PEER = false;
    window.__MP_REMOTE = null;
    window.__MP_GRACE = performance.now() + 5000; // companion holds still, no teleport into AI-follow
    var sc = scene();
    if (sc) { if (sc.ACT.handhold) sc.setHandhold(false); sc.forceRefresh(); }
    setStatus(kind === 'stale'
      ? 'Partner connection lost — waiting for them to reconnect…'
      : 'Partner left — waiting… (your companion will follow you again in a few seconds)');
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(function () {
      if (!MP.peerPresent && !MP.terminal) {
        setStatus('Partner left — ' + nameOf(MP.role === 'frank' ? 'sydney' : 'frank') +
          ' is following you again · solo interactions back on');
        var s2 = scene(); if (s2) s2.forceRefresh();
      }
    }, 5200);
  }
  MP.onRemote = function (r) { window.__MP_REMOTE = r; };
  MP.onEvent = function (ev) {
    var sc = scene();
    if (ev.t === 'welcome') {
      window.__MP_PEER = MP.peerPresent;
      window.__MP_GRACE = 0;
      try { sessionStorage.removeItem('mp-role-flips-' + MP.room); } catch (e) {}
      syncUrl(); refreshStatus();
      if (MP.peerPresent && window.__tour && document.getElementById('tour').classList.contains('on')) window.__tour.close();   // tour framing must not snap the partner avatar
      if (MP.peerPresent && localMidnight) MP.sendMidnight();   // partner (re)joined after midnight: their world catches up (deduped in MEM)
      if (sc) sc.forceRefresh();
      if (MP.peerPresent && sc && (sc.ACT.lock || sc.ACT.state)) {
        sc.say('Partner joined 💛 Finish this, then together mode takes over');
      }
    } else if (ev.t === 'peer-join') {
      window.__MP_PEER = true;
      window.__MP_GRACE = 0;
      clearTimeout(leaveTimer);
      if (window.__tour && document.getElementById('tour').classList.contains('on')) window.__tour.close();   // tour framing must not snap the partner avatar
      refreshStatus();
      if (localMidnight) MP.sendMidnight();
      if (sc) {
        sc.forceRefresh();
        sc.say(sc.ACT.lock || sc.ACT.state
          ? 'Partner joined 💛 Finish this, then together mode takes over'
          : 'Partner here 💛 Walk, emote and hold hands together');
      }
    } else if (ev.t === 'peer-leave') peerGone('leave');
    else if (ev.t === 'peer-stale') peerGone('stale');
    else if (ev.t === 'emote') emoteQ.remote = { name: ev.name, at: performance.now() };
    else if (ev.t === 'handhold') {
      if (!sc) return;
      if (ev.on) {
        holdSuppress = false;   // a fresh explicit reach overrides our earlier let-go
        var r = window.__MP_REMOTE;
        if (!r || Math.hypot(r.x - sc.P.x, r.z - sc.P.z) > 2.0 || Math.abs(r.y - sc.Y) > .8) {
          // Too far on OUR interpolated remote (the initiator gated on
          // theirs): do not drop the request — __mpFrame retries for 3 s,
          // and state reconciliation converges it after that while the
          // partner still broadcasts handhold:true within 1.6 m.
          pendingHoldUntil = performance.now() + 3000;
          setStatus('Partner reached for your hand — stand beside them to hold hands 🤝');
          return;
        }
      } else { pendingHoldUntil = 0; holdSuppress = true; }
      sc.setHandhold(ev.on);
    } else if (ev.t === 'midnight') {
      localMidnight = true;
      if (window.MEM) { if (!MEM.isMidnight) { midnightEcho = true; MEM.midnight(); } }
      else if (!window.__midnightFallback) { midnightEcho = true;
        window.__midnightFallback = true;
        document.dispatchEvent(new CustomEvent('xt-midnight')); }
    } else if (ev.t === 'error') refreshStatus();
    else if (ev.t === 'build-mismatch') {
      buildWarn = ' · ⚠ partner is on an older version — ask them to refresh';
      refreshStatus();
    } else if (ev.t === 'role-mismatch') {
      // Relay assigned the free role (ours was taken). Reload re-skins the
      // avatar to match; guard against a flip-flop loop.
      var key = 'mp-role-flips-' + MP.room, flips = 0;
      try { flips = +(sessionStorage.getItem(key) || 0); sessionStorage.setItem(key, flips + 1); } catch (e) {}
      if (flips >= 2) {
        MP.terminal = 'role-taken'; refreshStatus(); return;
      }
      setStatus('That role was taken — joining as ' + nameOf(ev.role) + ' instead…');
      var u = new URL(location.href); u.search = '';
      u.searchParams.set('room', MP.room);
      u.searchParams.set('role', ev.role);
      u.searchParams.set('v', MP.build);
      location.replace(u.toString());
    }
  };

  /* ---- handhold: broadcast, proximity-gated, auto-release ---- */
  window.__mpToggleHandhold = function () {
    var sc = scene(); if (!sc) return;
    if (sc.ACT.handhold) {
      pendingHoldUntil = 0; holdSuppress = true;
      sc.setHandhold(false);
      if (MP.peerPresent) MP.setHandhold(false);
      return;
    }
    if (MP.peerPresent) {
      var r = window.__MP_REMOTE;
      if (!r || Math.hypot(r.x - sc.P.x, r.z - sc.P.z) > 1.2 || Math.abs(r.y - sc.Y) > .6) {
        sc.say('Stand beside your partner first · 站到身邊再牽手');
        return;
      }
      sc.setHandhold(true);
      MP.setHandhold(true);
    } else { window.__mpSoloOnce = true; try { sc.toggleHandhold(); } finally { window.__mpSoloOnce = false; } } // waiting/solo: street approach + identity clips
  };
  window.__mpHandholdCleared = function () { pendingHoldUntil = 0; holdSuppress = true; if (MP.peerPresent) MP.setHandhold(false); };

  /* ---- tour is a solo teleport: gate it while a partner is present ---- */
  document.addEventListener('click', function (e) {
    if (!MP.peerPresent || !e.target || !e.target.id) return;
    var id = e.target.id;
    if (id === 'tourb' && document.getElementById('tour').classList.contains('on')) return; // closing is fine
    if (id === 'tourb' || id === 'tnext' || id === 'tprev' || id === 'trestart') {
      e.preventDefault(); e.stopPropagation();
      var sc = scene();
      if (sc) sc.say('Together mode: the tour is solo for now · 一起自由逛逛');
    }
  }, true);

  /* ---- per-frame: single tick source, effective-speed state, queues ---- */
  var prevPos = null, effSp = 0, sepT = 0;
  window.__mpFrame = function (dt) {
    MP.tick(dt);
    var sc = scene(); if (!sc) return;
    if (prevPos && dt > 0) {
      var inst = Math.hypot(sc.P.x - prevPos[0], sc.P.z - prevPos[1]) / dt;
      effSp += (Math.min(inst, 5) - effSp) * Math.min(1, dt * 10);
    }
    prevPos = [sc.P.x, sc.P.z];
    // Handhold reconciliation: the initiator already holds (speed capped,
    // clips on) and broadcasts handhold in state; if the event was dropped
    // for distance, converge from state instead of staying one-sided
    // forever at 1.3-1.6 m. No rebroadcast needed — sendState below now
    // carries our handhold:true. Never grab a seated/sequencing partner,
    // and never resurrect a hold we just let go of (holdSuppress clears
    // once the partner's state flips to handhold:false).
    if (MP.peerPresent && window.__MP_REMOTE) {
      var rr = window.__MP_REMOTE;
      if (!rr.handhold && performance.now() > pendingHoldUntil) holdSuppress = false;
      if (!sc.ACT.handhold && !holdSuppress && !sc.ACT.lock && !sc.ACT.state &&
          (rr.handhold || performance.now() < pendingHoldUntil) &&
          Math.hypot(rr.x - sc.P.x, rr.z - sc.P.z) < 1.6 && Math.abs(rr.y - sc.Y) < .8) {
        pendingHoldUntil = 0;
        sc.setHandhold(true);
      }
    }
    // Effective ground speed (not stick speed): sequence/tour movement must
    // not arrive at the partner as an idle glide.
    MP.sendState({
      x: sc.P.x, y: sc.Y, z: sc.P.z, ry: sc.face, speed: effSp,
      state: effSp > 2 ? 'run' : effSp > .14 ? 'walk' : 'idle',
      lean: sc.lean, handhold: sc.ACT.handhold,
    });
    if (sc.ACT.handhold) {
      // An emote gesture returns to idle base; re-apply the hold clip after it.
      var me = window.__MP_ROLE, them = me === 'frank' ? 'sydney' : 'frank';
      [['sydney', me], ['frank', them]].forEach(function (pair) {
        var p = sc.PEOPLE[pair[0]];
        if (p && p.busy <= 0 && p.cur !== 'handhold_' + pair[1]) p.emote('handhold_' + pair[1], true);
      });
    }
    ['local', 'remote'].forEach(function (who) {
      var q = emoteQ[who]; if (!q) return;
      if (performance.now() - q.at > 2000 || sc.gesture(who, q.name)) emoteQ[who] = null;
    });
    if (sc.ACT.handhold && MP.peerPresent && window.__MP_REMOTE) {
      var r = window.__MP_REMOTE;
      if (Math.hypot(r.x - sc.P.x, r.z - sc.P.z) > 1.6 || Math.abs(r.y - sc.Y) > .8) {
        sepT += dt;
        if (sepT > .5) {
          sepT = 0;
          pendingHoldUntil = 0; holdSuppress = true;
          sc.setHandhold(false);
          MP.setHandhold(false);
          setStatus('Hands slipped apart — stand close to hold hands again 🤝');
        }
      } else sepT = 0;
    } else sepT = 0;
  };
  refreshStatus();
})();
</script>
'''


def fail(msg):
    sys.exit(f"build_multiplayer: {msg}")


def replace(html, name, old, new, count=1):
    found = html.count(old)
    if found != count:
        fail(f"anchor {name!r}: expected {count} occurrence(s), found {found}. "
             f"street/src.html moved — update tools/build_multiplayer.py, "
             f"do not hand-edit multiplayer/index.html.")
    return html.replace(old, new)


def main():
    check = "--check" in sys.argv[1:]
    html = SRC.read_text(encoding="utf-8")
    built = BUILT_STREET.read_text(encoding="utf-8")
    m = re.search(r'<script type="text/plain" id="hdri">(data:[^<]+)</script>', built)
    if not m:
        fail("no inlined HDRI data URI in street/index.html — rebuild street first")
    hdri = m.group(1)

    html = replace(html, "generated banner", "<!DOCTYPE html>\n",
                   "<!DOCTYPE html>\n<!-- GENERATED by tools/build_multiplayer.py from "
                   "street/src.html — do not hand-edit. Build __MP_BUILD__ -->\n")
    html = replace(html, "title", "<title>Christmas Town</title>",
                   "<title>Christmas Town · Together</title>")
    html = replace(
        html, "importmap + role/build globals",
        '<link rel="modulepreload" href="./lib/three.module.min.js">\n'
        '<script type="importmap">{"imports":{"three":"./lib/three.module.min.js",'
        '"three/addons/":"./lib/addons/"}}</script>',
        "<script>window.__MP_ROLE=new URLSearchParams(location.search).get('role')==='frank'"
        "?'frank':'sydney';window.__MP_BUILD='__MP_BUILD__';window.__MP_REMOTE=null;"
        "window.__MP_PEER=false;window.__MP_GRACE=0;</script>\n"
        '<link rel="modulepreload" href="../street/lib/three.module.min.js">\n'
        '<script type="importmap">{"imports":{"three":"../street/lib/three.module.min.js",'
        '"three/addons/":"../street/lib/addons/"}}</script>')
    # memories.js fetches 'memories/vault.json' relative to the page; rebase
    # that one fetch (and the script) without touching street/memories/.
    html = replace(
        html, "memories script + vault rebase",
        '<script src="memories/memories.js?v=12"></script>',
        "<script>{const _f=window.fetch.bind(window);window.fetch=(u,...a)=>"
        "_f(typeof u==='string'&&u.startsWith('memories/vault.json')"
        "?'../street/'+u:u,...a);}</script>\n"
        '<script src="../street/memories/memories.js?v=12"></script>')
    html = replace(html, "HDRI placeholder", "__HDRI__", hdri)

    # Asset rebase (quoted paths only; comments mentioning assets/ stay).
    for kind in ("assets", "chars"):
        html, n = re.subn(r"(['\"])" + kind + r"/", r"\1../street/" + kind + "/", html)
        if n == 0:
            fail(f"asset rebase {kind}/: no quoted paths found")
        print(f"  rebase {kind}/: {n} paths")
    for bad in ("'assets/", '"assets/', "'chars/", '"chars/', "__HDRI__",
                "../street/../street"):
        if bad in html:
            fail(f"leftover un-rebased reference {bad!r} in generated page")

    html = replace(html, "spawn offset by role",
                   "const P = new V3(0, 0, 26.6);",
                   "const P = new V3(window.__MP_ROLE === 'frank' ? -.8 : .8, 0, 26.6);"
                   "  /* MP: role-offset spawn, the couple never merge into one avatar */")
    html = replace(html, "hero load priority by identity",
                   "const PRIO = { sydney: 0, frank: 1, pianist: 4 };",
                   "const PRIO = window.__MP_ROLE === 'frank' ? { frank: 0, sydney: 1, pianist: 4 }"
                   " : { sydney: 0, frank: 1, pianist: 4 };  // MP: local hero loads first")
    html = replace(html, "local hero identity",
                   "loadHero('sydney', 1.62, p => {",
                   "loadHero(window.__MP_ROLE, window.__MP_ROLE === 'frank' ? 1.78 : 1.62, p => {")
    html = replace(html, "companion hero identity",
                   "loadHero('frank', 1.78, p => { FR.p = p; PEOPLE.frank = p; scene.add(p.wrap);",
                   "loadHero(window.__MP_ROLE === 'frank' ? 'sydney' : 'frank',"
                   " window.__MP_ROLE === 'frank' ? 1.62 : 1.78,"
                   " p => { FR.p = p; PEOPLE.frank = p; scene.add(p.wrap);")
    html = replace(
        html, "frankTick remote branch + reconnect grace",
        "function frankTick(dt) {\n  const p = FR.p; if (!p) return;",
        """function frankTick(dt) {
  const p = FR.p; if (!p) return;
  // MP: a present partner drives the companion; a solo sequence/state that
  // was already running when they joined finishes first (no puppeting).
  const __strideThem = window.__MP_ROLE === 'frank' ? { walkL: .70, runL: 1.30 } : { walkL: .83, runL: 1.53 };
  if (window.__MP_REMOTE && !(window.__act && (window.__act.lock || (window.__act.state && window.__act.state.lockMove)))) {   // holding (non-lockMove) must not AI-puppet the partner
    const r = window.__MP_REMOTE;
    FR.x = r.x; FR.y = r.y; FR.z = r.z; FR.face = r.ry; FR.sp = r.speed || 0;
    p.wrap.position.set(FR.x, FR.y, FR.z); p.wrap.rotation.set(0, FR.face, r.lean || 0, 'YXZ');
    if (!(window.__act && window.__act.handhold)) p.loco(FR.sp, dt, __strideThem, 'idle');
    p.update(dt); return;
  }
  if (window.__MP_GRACE && performance.now() < window.__MP_GRACE &&
      !(window.__act && (window.__act.lock || (window.__act.state && window.__act.state.lockMove)))) {
    // MP: partner just left/reconnecting — hold still for the grace window
    // instead of teleporting beside the player into AI-follow.
    p.wrap.position.set(FR.x, FR.y, FR.z); p.wrap.rotation.y = FR.face;
    p.loco(0, dt, __strideThem, 'idle'); p.update(dt); return;
  }""")
    html = replace(
        html, "handhold companion side by identity",
        "    let tx = P.x + rx * .58, tz = P.z + rz * .58;   // palms meet at .58, not .64\n"
        "    if (support(tx, tz, Y) === null)\n"
        "      for (const [r, f] of [[.3, .85], [.3, -.85], [0, 1.15], [0, -1.15]]) {",
        "    const __hs = window.__MP_ROLE === 'frank' ? -1 : 1;  // MP: Sydney companion on Frank's left (Frank L + Sydney R palms meet)\n"
        "    let tx = P.x + rx * .58 * __hs, tz = P.z + rz * .58 * __hs;\n"
        "    if (support(tx, tz, Y) === null)\n"
        "      for (const [r, f] of [[.3, .85], [.3, -.85], [0, 1.15], [0, -1.15]]) { const r2 = r * __hs;")
    # The fallback loop body uses r; point it at the side-flipped r2.
    html = replace(html, "handhold fallback side",
                   "        const cx = P.x + rx * r + fx * f, cz = P.z + rz * r + fz * f;",
                   "        const cx = P.x + rx * r2 + fx * f, cz = P.z + rz * r2 + fz * f;")
    html = replace(
        html, "toggleHandhold delegates to MP glue",
        """function toggleHandhold() {
  if (ACT.handhold) {   // letting go stays instant, anywhere
    ACT.handhold = false; FR.hhFar = false; FR.hhFarT = 0; say2('Let go · 放手');
    if (ACT.bagsAside && ACT.bagsDown) watchBagsPickup();   // bags set aside for the hold come back to Frank now
    PEOPLE.frank.emote('idle', true); PEOPLE.sydney.emote('idle', true);
    actShown = ''; refreshAct(); return; }
  const begin = cancelled => { if (cancelled) { refreshAct(); return; }   // ✕ on the approach never starts the hold
    if (Math.hypot(FR.x - P.x, FR.z - P.z) > 1.25) { say2('等 Frank 過來 · Wait for Frank'); refreshAct(); return; } ACT.handhold = true; FR.hhFar = false; FR.hhFarT = 0; say2('Hand in hand · 牽手');   // vs Sydney, not the mark: a 1.15 m fallback mark is a successful approach
    PEOPLE.frank.emote('handhold_frank', true); PEOPLE.sydney.emote('handhold_sydney', true);
    actShown = ''; refreshAct(); };""",
        """function toggleHandhold() {
  if (window.__mpToggleHandhold && !window.__mpSoloOnce) { window.__mpToggleHandhold(); return; }  // MP: proximity + broadcast; solo reuses the street approach walk
  if (ACT.handhold) {   // letting go stays instant, anywhere
    ACT.handhold = false; FR.hhFar = false; FR.hhFarT = 0; say2('Let go · 放手');
    if (ACT.bagsAside && ACT.bagsDown) watchBagsPickup();
    PEOPLE.frank.emote('idle', true); PEOPLE.sydney.emote('idle', true);
    actShown = ''; refreshAct(); return; }
  const __me = window.__MP_ROLE, __them = __me === 'frank' ? 'sydney' : 'frank';
  const begin = cancelled => { if (cancelled) { refreshAct(); return; }
    if (Math.hypot(FR.x - P.x, FR.z - P.z) > 1.25) { say2('等 Frank 過來 · Wait for Frank'); refreshAct(); return; } ACT.handhold = true; FR.hhFar = false; FR.hhFarT = 0; say2('Hand in hand · 牽手');   // vs Sydney, not the mark: a 1.15 m fallback mark is a successful approach
    PEOPLE.frank.emote('handhold_' + __them, true); PEOPLE.sydney.emote('handhold_' + __me, true);
    actShown = ''; refreshAct(); };""")
    html = replace(
        html, "handhold approach side by identity",
        "  const rx = -Math.cos(face), rz = Math.sin(face), tx = P.x + rx * .58, tz = P.z + rz * .58;",
        "  const __hs = window.__MP_ROLE === 'frank' ? -1 : 1;   // MP solo approach walks to the identity side frankTick steers to (fallback r flips with rx)\n"
        "  const rx = -Math.cos(face) * __hs, rz = Math.sin(face) * __hs, tx = P.x + rx * .58, tz = P.z + rz * .58;")
    html = replace(
        html, "runSeq gated together + handhold clear broadcast",
        "function runSeq(steps, done, opts = {}) {\n  if (ACT.run) return false;\n  if (!steps.length) { if (done) done(false); return true; }   // was: lock=true, run=null, actTick no-op forever\n  if (!opts.checkpoint && !opts.cancel)\n    opts = { ...opts, checkpoint: true, cleanup: () => [] };   // universal ✕: finish the current step, then done(true)\n  if (ACT.handhold) { ACT.handhold = false; FR.hhFar = false; FR.hhFarT = 0; say('Let go · 放手', 3.4); for (const p of [PEOPLE.sydney, PEOPLE.frank]) if (p) { p.base = 'idle'; p.emote('idle', true); } }",
        "function runSeq(steps, done, opts = {}) {\n  if (ACT.run) return false;\n"
        "  if (!steps.length) { if (done) done(false); return true; }   // empty-steps guard kept in MP regen (was dropped: lock=true, run=null soft-lock)\n"
        "  // MP option A: couple sequences puppet the companion, so together they\n"
        "  // are gated (emotes/handhold stay live). Only a lockMove state's own\n"
        "  // exit (stand up / get off / let go) may still sequence, so nobody is\n"
        "  // trapped seated by a join; a holding state's sequences (put-back,\n"
        "  // Show Frank) puppet the partner and stay gated like the rest.\n"
        "  if (window.__MP_PEER && !(ACT.state && ACT.state.lockMove)) { say2('Together mode: interactions are solo for now · 一起逛逛吧'); return false; }\n"
        "  if (!opts.checkpoint && !opts.cancel)\n"
        "    opts = { ...opts, checkpoint: true, cleanup: () => [] };   // universal ✕ kept in MP regen (was dropped: solo/waiting sequences had no cancel at all)\n"
        "  if (ACT.handhold && window.__mpHandholdCleared) window.__mpHandholdCleared();\n"
        "  if (ACT.handhold) { ACT.handhold = false; FR.hhFar = false; FR.hhFarT = 0; say('Let go · 放手', 3.4); for (const p of [PEOPLE.sydney, PEOPLE.frank]) if (p) { p.base = 'idle'; p.emote('idle', true); } }")
    # refreshAct derives held-prop buttons from ACT.held in two loops with
    # the same head (915f88a): put-backs first, then holding extras. Both
    # are couple runSeqs (put-back walks both heroes home; Show Frank calls
    # faceEachOther), so both gate together — anchor each on its distinct
    # following line so neither replacement is ambiguous.
    html = replace(html, "put-back buttons gated together",
                   "for (const prop of locked ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) { const pb = prop.userData.putBack;",
                   "for (const prop of locked || window.__MP_PEER ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) { const pb = prop.userData.putBack;")
    html = replace(html, "holding-extra buttons gated together",
                   "for (const prop of locked ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) {\n"
                   "    if (ACT.state && ACT.state.prop === prop) continue;",
                   "for (const prop of locked || window.__MP_PEER ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) {\n"
                   "    if (ACT.state && ACT.state.prop === prop) continue;")
    html = replace(
        html, "proximity spots gated together (handhold stays)",
        "  const near = locked ? [] : SPOTS2.filter(s => !(ACT.handhold && s.label === '🤝 Hold hands') &&",
        "  const near = locked ? [] : SPOTS2.filter(s => (!window.__MP_PEER || s.label === '🤝 Hold hands') &&"
        " !(ACT.handhold && s.label === '🤝 Hold hands') &&")
    html = replace(html, "walkTo stride by identity (local slot)",
                   "PEOPLE.sydney.acts.walk.timeScale = spd / .70 * (ACT.skip ? 6 : 1);",
                   "PEOPLE.sydney.acts.walk.timeScale = spd / (window.__MP_ROLE === 'frank' ? .83 : .70) * (ACT.skip ? 6 : 1);")
    html = replace(html, "walkTo stride by identity (companion slot)",
                   "PEOPLE.frank.acts.walk.timeScale = spd / .83 * (ACT.skip ? 6 : 1);",
                   "PEOPLE.frank.acts.walk.timeScale = spd / (window.__MP_ROLE === 'frank' ? .70 : .83) * (ACT.skip ? 6 : 1);")
    html = replace(
        html, "peopleTick MP frame hook",
        "function peopleTick(dt, mag) {\n  SFX.tick(dt);",
        "function peopleTick(dt, mag) {\n  if (window.__mpFrame) window.__mpFrame(dt);  // MP: single tick + state send\n  SFX.tick(dt);")
    html = replace(
        html, "local loco stride by identity",
        "s.loco(mag, dt, { walkL: .70, runL: 1.30 }, ACT.base.sydney || 'idle')",
        "s.loco(mag, dt, window.__MP_ROLE === 'frank' ? { walkL: .83, runL: 1.53 }"
        " : { walkL: .70, runL: 1.30 }, ACT.base.sydney || 'idle')")
    html = replace(
        html, "handhold clips by identity in peopleTick",
        "sa = s.acts.handhold_sydney, fa = PEOPLE.frank.acts.handhold_frank;",
        "sa = s.acts['handhold_' + window.__MP_ROLE],"
        " fa = PEOPLE.frank.acts['handhold_' + (window.__MP_ROLE === 'frank' ? 'sydney' : 'frank')];")
    html = replace(
        html, "hhFar clips by identity",
        "if (hhFar) { p.emote('idle', true); if (PEOPLE.sydney) PEOPLE.sydney.emote('idle', true); }\n"
        "      else { p.emote('handhold_frank', true); if (PEOPLE.sydney) PEOPLE.sydney.emote('handhold_sydney', true); }",
        "if (hhFar) { p.emote('idle', true); if (PEOPLE.sydney) PEOPLE.sydney.emote('idle', true); }\n"
        "      else { const __t = window.__MP_ROLE === 'frank' ? 'sydney' : 'frank';\n"
        "        p.emote('handhold_' + __t, true); if (PEOPLE.sydney) PEOPLE.sydney.emote('handhold_' + window.__MP_ROLE, true); }")
    html = replace(
        html, "scene hooks for glue",
        "window.__people = { CREW, FR, PEOPLE }; window.__peopleTick = peopleTick;",
        """window.__people = { CREW, FR, PEOPLE }; window.__peopleTick = peopleTick;
window.__mpScene = { P, FR, PEOPLE, ACT, toggleHandhold, get Y() { return vy; }, get face() { return face; },
  get lean() { return PV.lean; }, say: say2,
  forceRefresh() { actShown = ''; refreshAct(); },
  gesture(who, name) { const p = who === 'remote' ? PEOPLE.frank : PEOPLE.sydney;
    if (!p || p.busy > 0 || !p.acts[name]) return false; p.gesture(name); return p.busy > 0; },
  setHandhold(on) { if (ACT.handhold !== on) { ACT.handhold = on; FR.hhFar = false; FR.hhFarT = 0;
      if (!on && ACT.bagsAside && ACT.bagsDown) watchBagsPickup();   // bags aside for the hold come back, every off-path
      const me = window.__MP_ROLE, them = me === 'frank' ? 'sydney' : 'frank';
      if (PEOPLE.sydney) PEOPLE.sydney.emote(on ? 'handhold_' + me : 'idle', true);
      if (PEOPLE.frank) PEOPLE.frank.emote(on ? 'handhold_' + them : 'idle', true);
      say2(on ? 'Hand in hand · 牽手' : 'Let go · 放手'); }
    actShown = ''; refreshAct(); } };""")
    html = replace(html, "glue before </body>", "</script>\n</body>\n</html>",
                   "</script>\n" + GLUE.strip() + "\n</body>\n</html>")

    if html.count("__MP_BUILD__") < 3:
        fail("version stamp placeholder missing from generated page")
    stamp = hashlib.sha256(html.encode("utf-8")).hexdigest()[:10]
    html = html.replace("__MP_BUILD__", stamp)

    if check:
        current = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if current != html:
            fail("multiplayer/index.html is stale — run python3 tools/build_multiplayer.py")
        print(f"multiplayer/index.html up to date (build {stamp})")
        return
    OUT.write_text(html, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(html)} bytes, build {stamp})")


if __name__ == "__main__":
    main()
