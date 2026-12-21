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
  * shared interactions orchestrated with the existing playmode: allowlisted
    couple beats run MIRRORED on both clients (same authored sequence, identity
    marks/clips per role) behind a propose->ack->start barrier over t:'act',
    with cancel/skip/end/clear broadcast and state-act reconciliation.
    Everything not allowlisted stays gated together (put-backs, held extras,
    general spots, tour) until audited in later phases.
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
      var sc = scene();
      if (sc && (sc.ACT.lock || sc.ACT.state || sc.ACT.handhold)) { sc.say(sc.ACT.handhold ? 'Let go first · 先放手再比心' : 'Finish this first · 先把手上的事做完'); return; }   // no wave through a held prop / seated state / held hand (heart/clap/wave all take the held arm), and no one-sided emote
      MP.sendEmote(e[1]);
      emoteQ.local = { name: e[1], at: performance.now() };
    });
  });
  document.body.appendChild(bar);

  var lastState = 'connecting', buildWarn = '', srvWarn = '', leaveTimer = 0;
  var pendingHoldUntil = 0;   // partner reached for our hand while too far: retry until this time
  var holdGrabAt = 0, holdSawPartner = false, holdFalseSince = 0;   // refusal caption + state let-go convergence grace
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
    var tail = MP.peerPresent ? ' · partner here 💛 Couple moments are shared together'
      : ' · waiting for partner (solo interactions on)';
    var head = { connecting: 'Connecting… ', reconnecting: 'Reconnecting… ',
      offline: 'Offline — will reconnect… ', suspended: 'Paused in background… ',
      connected: '', terminal: '' }[lastState] || '';
    setStatus(head + who + tail + buildWarn + srvWarn);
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
    pendingHoldUntil = 0; holdSuppress = false; emoteQ.remote = null; actPending = null; actArmed = null;
    if (actActive) { var _sc = scene();
      if (_sc && (_sc.ACT.run || (_sc.ACT.state && ['hug','wish','photo'].includes(_sc.ACT.state.kind)))) actActive.dormant = true;
      else actActive = null; }   // actActive KEPT only while its run/hold is live: if the partner returns mid-beat, welcome convergence (below) decides together vs solo; clearing it stranded each side in its own hug with no clear either way. actSuppress KEPT: a partner returning mid-hug with stale act state must not recon-join a hug we already left (nonce-scoped, clears when their act nulls/changes)
    window.__mpExitAllow = false;   // solo again: the exit latch re-arms on the next join if still seated/running
    window.__MP_PEER = false;
    window.__MP_REMOTE = null;
    window.__MP_GRACE = performance.now() + 5000; // companion holds still, no teleport into AI-follow
    var sc = scene();
    if (sc && sc.ACT.handhold) MP.setHandhold(false);   // partner may only be stale/suspended: tell them (or queue it) so their hold does not resurrect on return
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
      var hadPeer = window.__MP_PEER;
      window.__MP_PEER = MP.peerPresent;
      window.__MP_GRACE = 0;
      if (!MP.peerPresent && (hadPeer || actActive || actPending || actArmed)) peerGone('stale');   // partner left while backgrounded: no stale act/handhold blocking the next join (solo AI hold untouched: hadPeer gate; peerGone re-arms the grace)
      try { sessionStorage.removeItem('mp-role-flips-' + MP.room); } catch (e) {}
      if (MP.srv === 'act3') srvWarn = '';   // relay updated mid-session: warning retires
      syncUrl(); refreshStatus();
      if (MP.peerPresent && window.__tour && document.getElementById('tour').classList.contains('on')) window.__tour.close();   // tour framing must not snap the partner avatar
      if (MP.peerPresent && localMidnight) MP.sendMidnight();   // partner (re)joined after midnight: their world catches up (deduped in MEM)
      if (MP.peerPresent && sc && sc.ACT.run)
        window.__mpExitAllow = true;   // pre-join sequence may finish incl. its chained done(); a merely seated state arms the latch only via its exit button (an already-open café menu must not sequence)
      if (sc) sc.forceRefresh();
      if (MP.peerPresent && sc && (sc.ACT.lock || sc.ACT.state)) {
        sc.say('Partner joined 💛 Finish this, then together mode takes over');
      }
      scheduleActConverge();   // terminal sent while we were backgrounded was lost: partner state is the truth
    } else if (ev.t === 'peer-join') {
      window.__MP_PEER = true;
      window.__MP_GRACE = 0;
      clearTimeout(leaveTimer);
      if (window.__tour && document.getElementById('tour').classList.contains('on')) window.__tour.close();   // tour framing must not snap the partner avatar
      refreshStatus();
      if (localMidnight) MP.sendMidnight();
      if (sc && sc.ACT.run)
        window.__mpExitAllow = true;   // pre-join sequence may finish incl. chained done(); seated exit buttons arm the latch themselves
      if (sc) {
        sc.forceRefresh();
        sc.say(sc.ACT.lock || sc.ACT.state
          ? 'Partner joined 💛 Finish this, then together mode takes over'
          : 'Partner here 💛 Walk, emote and hold hands together');
      }
      scheduleActConverge();   // a fresh partner never agreed to our solo/old beat: converge if their state does not carry it
    } else if (ev.t === 'peer-leave') peerGone('leave');
    else if (ev.t === 'peer-stale') peerGone('stale');
    else if (ev.t === 'emote') emoteQ.remote = { name: ev.name, at: performance.now() };
    else if (ev.t === 'act') onAct(ev);
    else if (ev.t === 'handhold') {
      if (!sc) return;
      if (ev.on && !holdFree(sc)) {   // holding only a pocketable keepsake / bags is free: pocketNow below tucks it away first
        // Hands full / seated / mid-sequence: refuse honestly instead of
        // grabbing with a prop in the palm. The false event converges the
        // initiator (their holdSuppress stops state resurrection).
        pendingHoldUntil = 0; holdSuppress = true; MP.setHandhold(false);
        setStatus('Partner reached for your hand — your hands are full right now 🤝');
        return;
      }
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
      if (ev.on) { sc.pocketNow(); sc.bagsAsideNow(); }   // keepsake pocketed + companion bags down beside them before the palms meet
      var refused = !ev.on && sc.ACT.handhold && !holdSawPartner &&
        performance.now() - holdGrabAt < 3000;   // they never held back: a refusal, not a let-go
      sc.setHandhold(ev.on);
      if (refused) sc.say('Partner cannot hold hands right now · 對方手上沒空');
    } else if (ev.t === 'midnight') {
      localMidnight = true;
      if (window.MEM) { if (!MEM.isMidnight) { midnightEcho = true; MEM.midnight(); } }
      else if (!window.__midnightFallback) { midnightEcho = true;
        window.__midnightFallback = true;
        document.dispatchEvent(new CustomEvent('xt-midnight')); }
    } else if (ev.t === 'error') refreshStatus();
    else if (ev.t === 'srv-old') {
      srvWarn = ' · ⚠ relay needs updating — skip-off may not sync';   // pre-act3 relay drops unskip silently: say so, keep playing
      refreshStatus();
    } else if (ev.t === 'build-mismatch') {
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


  /* ---- shared interactions: mirrored authored beats, propose->ack->start ----
     Allowlist = identity-normalised couple beats only (marks/clips, no prop
     attach, no money, no staff mutation). Both clients run the SAME spot fn;
     identity anchors give each player their own mark/clip half, frankTick
     yields during ACT.lock, and both end on authored marks so remote drive
     resumes without a snap. Everything else stays gated together. */
  var ACT_ALLOW = [
    ['tower', '🌃 Look at the tower', 0, -74.5], ['carousel-wave', '🎠 Carousel wave', 0, -89.2],
    ['tree-hug', '🎄 Tree hug', 0, null], ['tree-photo', '📸 Photo & heart', 0, null],
    ['fireworks-hug', '🎆 Fireworks hug', 0, null], ['arch-photo', '📸 Photo under the arch', 0, 4.2],
    ['twirl', '💃 Twirl under the arch', 0, 1.2], ['highfive', '🙌 High five', 0, -44.8],
    ['forehead', '💗 Forehead boop', 22, -125.6], ['feed', '🍰 Feed each other', -13.5, -5.2],
    ['selfie', '🤳 Selfie by the tree', 0, -53.8], ['wish', '✨ Make a wish at the tree', 0, null],
  ];
  var actByKey = {}, actPending = null, actArmed = null, actActive = null, actSuppress = null;
  // actSuppress = {key, nonce} of a beat we just finished/cancelled/cleared:
  // reconciliation must not re-run it from the partner's stale act state.
  // Cleared only when the partner's act goes null or changes key/nonce.
  function suppressAct(key, nonce) { if (key) actSuppress = { key: key, nonce: nonce || null }; }
  function actNonceMatch(active, ev) { return active && active.key === ev.id &&
    (active.nonce === ev.nonce || active.nonce === 'recon000'); }   // recon-joined (old partner build, no actNonce in state): partner terminal still lands
  var actNonce = function () { return (Math.random().toString(36).slice(2, 10) + 'xxxxxxxx').slice(0, 8).replace(/[^a-z0-9]/g, 'x'); };   // padded: a short random string once minted a <4-char nonce sendAct silently refused
  function actSpot(key) { return actByKey[key] || null; }
  function actFree(sc) { return sc && !sc.memLock && !sc.ACT.run && !sc.ACT.handhold && !(window.__cine && window.__cine.standalone) &&   // never start a beat under a memory veil/menu/inspect, nor over the local standalone opening/return (partner joined mid-opening: its seq cine step would be refused, beat runs camera-less here while the partner's phone dollies)
    (!sc.ACT.state || (sc.ACT.state.kind === 'holding' && sc.keepsakeHands && sc.keepsakeHands())); }
  // holding only a pocketable keepsake (strip/puppy/owned ornament) or bags
  // never blocks a shared beat or handhold: actRun/__mpToggleHandhold pocket
  // it instantly first (caption via pocketDo), the together-mode exit solo
  // gets from autoPocketSteps. A non-pocketable in hand still refuses.
  function actNear(sc, spot) {
    var r = window.__MP_REMOTE; if (!r) return false;
    return Math.hypot(r.x - spot.x, r.z - spot.z) < spot.r + 2.5 && Math.abs(r.y - spot.y) < 2.2 &&
      Math.hypot(r.x - sc.P.x, r.z - sc.P.z) < 7 && Math.abs(r.y - sc.Y) < 2.2;
  }
  function actRun(key, nonce) {
    var sc = scene(), spot = actSpot(key); if (!sc || !spot) return false;
    if (sc.memLock) { suppressAct(key, nonce); MP.sendAct('end', key, nonce); return false; }   // veil opened between ack and start: partner converges via end, never runs solo
    actPendingCancel = null;
    actActive = { key: key, nonce: nonce, started: performance.now(), sawRun: false, gen: -1 };
    window.__mpActAllow = nonce;   // latched until the beat ends (frame clears): a chained finish in done() is part of the beat
    sc.pocketNow(); var stateBefore = sc.ACT.state; sc.bagsCarryNow(); spot._mpOrig();   // bags carried to the beat mark, aside beside his legs there (runSeq splice), not dropped at the tap spot
    actActive.gen = sc.ACT.seqGen;   // dormant-return convergence must not cancel a later solo sequence
    if (!sc.ACT.run && sc.ACT.state === stateBefore) {   // fn refused locally (gate inside, incl. a pre-existing holding state from a local pick-up while armed): do not strand the partner running solo for the 4 s never-started timeout
      sc.bagsCarryOff();   // no sequence consumed the carry: bags stay in hand, no stale splice later
      actActive = null; suppressAct(key, nonce); MP.sendAct('end', key, nonce); return false;
    }
    return true;
  }
  function actPropose(key) {
    var sc = scene(), spot = actSpot(key); if (!sc || !spot) return;
    if (!MP.peerPresent) { spot._mpOrig(); return; }   // solo/waiting: full AI-companion beat
    if (actPending || actActive || actArmed) { sc.say('One moment together first · 先把這個做完'); return; }
    if (!actFree(sc)) { sc.say(sc.ACT.handhold ? 'Let go first · 先放手'
      : sc.ACT.state && sc.ACT.state.kind === 'holding' ? 'Hands full first · 先把手上的東西放下'
      : 'Finish this first · 先把手上的事做完'); return; }
    if (!actNear(sc, spot)) { sc.say('Stand together first · 先站到一起再開始'); return; }
    if (spot.when && !spot.when()) { sc.say('Not right now · 現在還不行'); return; }   // stale drawer tap: refuse here, never ask the partner into a closed gate
    if (!MP.connected) { sc.say('Reconnecting — try again in a moment · 連線中，等一下再試'); return; }   // a propose into a dead socket only timed out as 'partner did not join'
    var nonce = actNonce();
    actPending = { key: key, nonce: nonce, at: performance.now() };
    MP.sendAct('propose', key, nonce);
    sc.say('Asking your partner… · 等對方一起');
    setTimeout(function () {
      if (actPending && actPending.nonce === nonce) {
        actPending = null; MP.sendAct('cancel', key, nonce);
        var s2 = scene(); if (s2) s2.say('Partner did not join — try again together · 再試一次');
      }
    }, 3000);
  }
  function actRefuse(key, nonce, reason) { MP.sendAct('refuse', key, nonce, reason); }
  var actPendingCancel = null;   // {key, nonce, gen}: partner terminal landed on a noCancel step — retry at the next cancelable boundary
  function exitHoldState(sc) {
    if (sc && sc.ACT.state && (sc.ACT.state.kind === 'hug' || sc.ACT.state.kind === 'wish' || sc.ACT.state.kind === 'photo')) {
      sc.heroesIdle(); sc.setState(null); sc.forceRefresh(); }
  }
  // Partner end/cancel/clear for the beat we share converges OUR side too:
  // cancel the local run (latching through noCancel steps, FF'd) and leave
  // any hug/wish/photo hold. actActive nulls first so exit-sync/end
  // detection never echo a terminal back. Suppression semantics unchanged.
  function convergeTerminal(ev) {
    var sc = scene();
    suppressAct(ev.id, ev.nonce);
    actActive = null; lastStateKind = null;
    if (actPending && actPending.nonce === ev.nonce) actPending = null;
    if (actArmed && actArmed.nonce === ev.nonce) actArmed = null;
    if (!sc) return;
    if (sc.ACT.run) {
      actPendingCancel = { key: ev.id, nonce: ev.nonce, gen: sc.ACT.seqGen };
      sc.setSkip(true);   // reach the cancelable boundary fast, never walk the whole beat solo
      if (sc.cancelSeq() && !sc.ACT.run) { actPendingCancel = null; exitHoldState(sc); }
    } else exitHoldState(sc);
  }
  var actConvergeTimer = 0;
  function scheduleActConverge() {
    if (!actActive) return;
    var key = actActive.key, nonce = actActive.nonce;
    clearTimeout(actConvergeTimer);
    actConvergeTimer = setTimeout(function () {
      if (!actActive || actActive.key !== key || actActive.nonce !== nonce || !MP.peerPresent) return;
      var r = window.__MP_REMOTE;
      var theirs = r && r.act === key && (nonce === 'recon000' || !r.actNonce || r.actNonce === nonce);
      if (!theirs) {   // partner ended/refused/never joined while events were lost: do not run/hold the beat solo
        convergeTerminal({ id: key, nonce: nonce });
        var s2 = scene(); if (s2) s2.say('Together moment ended · 先自由逛逛');
      }
    }, 3000);   // grace for their first state / recon-join after (re)connect
  }
  function onAct(ev) {
    var sc = scene(), spot = actSpot(ev.id);
    if (ev.phase === 'propose') {
      if (!spot) return actRefuse(ev.id, ev.nonce, 'unknown');
      if (actActive || actArmed) return actRefuse(ev.id, ev.nonce, 'busy');
      if (actPending) {   // simultaneous propose: lower nonce wins, loser joins
        if (ev.nonce > actPending.nonce || (ev.nonce === actPending.nonce && MP.role === 'frank'))
          return actRefuse(ev.id, ev.nonce, 'busy');   // exact nonce tie: Frank's propose wins — both-clear left both armed and nobody ran
        actPending = null;
      }
      if (!sc || !actFree(sc)) return actRefuse(ev.id, ev.nonce,
        sc && sc.ACT.state && sc.ACT.state.kind === 'holding' ? 'hands' : sc && (sc.ACT.state || sc.memLock) ? 'state' : 'busy');   // veil/menu is 'in the middle of something', not a generic busy
      if (!actNear(sc, spot)) return actRefuse(ev.id, ev.nonce, 'far');
      if (spot.when && !spot.when()) return actRefuse(ev.id, ev.nonce, 'state');
      actArmed = { key: ev.id, nonce: ev.nonce, at: performance.now() };
      MP.sendAct('ack', ev.id, ev.nonce);
      sc.say('Together 💛 ' + spot.label.replace(/^\S+\s/, ''));
      setTimeout(function () { if (actArmed && actArmed.nonce === ev.nonce) actArmed = null; }, 4000);
    } else if (ev.phase === 'ack') {
      if (!actPending || actPending.nonce !== ev.nonce || actActive || actArmed) return;   // a stale ack must not start a second beat over a live/armed one (actRun would overwrite actActive)
      var key = actPending.key; actPending = null;
      MP.sendAct('start', key, ev.nonce);
      actRun(key, ev.nonce);
    } else if (ev.phase === 'refuse') {
      if (actPending && actPending.nonce === ev.nonce) {
        actPending = null;
        if (sc) sc.say(ev.reason === 'far' ? 'Stand together first · 先站到一起'
          : ev.reason === 'hands' ? 'Partner hands full first · 等對方手空下來'
          : ev.reason === 'state' ? 'Partner is in the middle of something · 等對方做完'
          : 'Partner is busy — try again in a moment · 等一下再試');
      }
    } else if (ev.phase === 'start') {
      if (actSuppress && actSuppress.key === ev.id && actSuppress.nonce === ev.nonce) return;   // late/duplicate start for a beat we already cancelled/ended: never re-run it solo
      if (actArmed && actArmed.nonce === ev.nonce) { actArmed = null; actRun(ev.id, ev.nonce); }
      else if (!actActive && !actPending && !actArmed && actFree(sc) && spot && actNear(sc, spot) &&   // armed for another beat: a stale/duplicate start must not run over it and strand actActive
          !(spot.when && !spot.when())) actRun(ev.id, ev.nonce);   // ack raced our timeout: still join — but never over our own pending propose, and never a beat whose gate has closed
    } else if (ev.phase === 'cancel' || ev.phase === 'end' || ev.phase === 'clear') {
      // Terminal convergence, nonce-matched only: a terminal for a solo
      // hug, an echo, or a stale queued clear must not kick a new hold.
      // end = partner refused/finished first; cancel may land on a
      // noCancel step or after we reached the hold; clear may land while
      // we still walk to the hug. All three converge the local side.
      if (actNonceMatch(actActive, ev)) convergeTerminal(ev);
      else {
        if (actPending && actPending.nonce === ev.nonce) actPending = null;
        if (actArmed && actArmed.nonce === ev.nonce) actArmed = null;
      }
    } else if (ev.phase === 'skip' || ev.phase === 'unskip') {
      if (actNonceMatch(actActive, ev) && sc && sc.ACT.run) sc.setSkip(ev.phase === 'skip');
    }
  }
  window.__mpSeqControl = function (kind, on) {
    if (!actActive || !MP.peerPresent) return;
    if (kind === 'cancel') suppressAct(actActive.key, actActive.nonce);
    MP.sendAct(kind === 'skip' ? (on ? 'skip' : 'unskip') : kind, actActive.key, actActive.nonce);
  };
  // Purely-local held exits together (own Drink/Eat, own trash, pocket,
  // set-down): wrap the button so runSeq's together-gate lets this one
  // sequence through. It moves only the local hero — share/hand-over/
  // put-back/till stay gated, so nobody is trapped holding a drink on join.
  window.__mpLocalBtn = function (b) {
    return { ...b, fn: function () { window.__mpLocalAllow = true;
      try { b.fn(); } finally { window.__mpLocalAllow = false; } } };
  };
  window.__mpLocalExit = function (b) {   // own edible/trash only, never Ask-Frank/share
    return b.edible && !/Ask Frank|Frank throws/.test(b.label) ? window.__mpLocalBtn(b) : null;
  };
  // LockMove state buttons together: exits only. Seated/queue/baking/etc.
  // actions (Take a plate, Ask Frank to eat, Shuffle, orders) pose the
  // companion avatar — with a partner present that body is theirs, so
  // those buttons hide until she stands. The exit latch stays armed
  // until the state clears and no sequence runs (frame), so a chained
  // finish (restaurant bill -> farewell, hotpot pay -> stand) completes;
  // every other together entry point is already filtered/gated.
  window.__mpExitBtn = function (b) {
    if (!/Stand up|Get off|Let go|Leave the queue|Leave the class|✔ Done|📸 Done|Look around first|More fireworks/.test(b.label)) return null;
    return { ...b, fn: function () { window.__mpExitAllow = true; b.fn(); } };
  };
  function actWrapSpots() {
    var sc = scene(); if (!sc || !sc.spots || actWrapSpots.done) return;
    actWrapSpots.done = true;
    ACT_ALLOW.forEach(function (e) {
      var spot = sc.spots.find(function (s) { return s.label === e[1] && Math.abs(s.x - e[2]) < .6 && (e[3] === null || Math.abs(s.z - e[3]) < .6); });
      if (!spot) return;   // street renamed/moved it: stays gated, never ungated unaudited
      spot._mpOrig = spot.fn; spot._mpKey = e[0]; actByKey[e[0]] = spot;
      spot.fn = function () { actPropose(e[0]); };
    });
    if (sc.forceRefresh) sc.forceRefresh();
  }

  /* ---- handhold: broadcast, proximity-gated, auto-release ---- */
  function companionBlocked(sc) {   // either avatar holding a non-pocketable, non-bag prop locally: palms are not free
    return !(sc.keepsakeHands && sc.keepsakeHands());
  }
  function holdFree(sc) { return sc && !sc.memLock && !sc.ACT.lock && !companionBlocked(sc) &&   // never grab under a memory veil/menu: the remote event bypasses the covered UI
    (!sc.ACT.state || (sc.ACT.state.kind === 'holding' && sc.keepsakeHands && sc.keepsakeHands())); }
  window.__mpToggleHandhold = function () {
    var sc = scene(); if (!sc) return;
    if (sc.ACT.handhold) {
      pendingHoldUntil = 0; holdSuppress = true;
      sc.setHandhold(false);
      if (MP.peerPresent) MP.setHandhold(false);
      return;
    }
    if (!holdFree(sc)) { sc.say('Hands full first · 先把手上的東西放下'); return; }   // holding only a keepsake/bags pockets/asides below, never a refusal
    if (MP.peerPresent && companionBlocked(sc)) { sc.say('Partner hands full first · 等對方手空下來'); return; }   // companion avatar holding a non-bag prop locally: do not grab, then get refused
    if (MP.peerPresent) {
      var r = window.__MP_REMOTE;
      if (!r || Math.hypot(r.x - sc.P.x, r.z - sc.P.z) > 1.2 || Math.abs(r.y - sc.Y) > .6) {
        sc.say('Stand beside your partner first · 站到身邊再牽手');
        return;
      }
      sc.pocketNow(); sc.bagsAsideNow();   // keepsake pocketed + companion bags down beside them: both sequences are gated together and must not block the hold
      holdGrabAt = performance.now(); holdSawPartner = false; holdFalseSince = 0;
      sc.setHandhold(true);
      MP.setHandhold(true);
    } else { sc.pocketNow(); sc.bagsAsideNow(); window.__mpSoloOnce = true; try { sc.toggleHandhold(); } finally { window.__mpSoloOnce = false; } } // waiting/solo: street approach + identity clips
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
  var prevPos = null, prevPosAt = 0, effSp = 0, sepT = 0;
  var lastStateKind = null;
  window.__mpFrame = function (dt) {
    MP.tick(dt);
    var sc = scene(); if (!sc) return;
    actWrapSpots();
    if (actActive && actActive.dormant && !MP.peerPresent && sc.ACT.run && sc.ACT.seqGen !== actActive.gen) {
      suppressAct(actActive.key, actActive.nonce); actActive = null; lastStateKind = null;   // a new solo sequence superseded the dormant beat
    }
    if (actPendingCancel) {   // partner terminal vs our noCancel step: retry each frame at the boundary
      if (!sc.ACT.run) { actPendingCancel = null; exitHoldState(sc); }
      else if (sc.ACT.seqGen !== actPendingCancel.gen) actPendingCancel = null;   // a new sequence started in done(): never cancel that
      else if (!sc.ACT.cancelReq && !sc.ACT.cleaning) {
        sc.setSkip(true);
        if (sc.cancelSeq() && !sc.ACT.run) { actPendingCancel = null; exitHoldState(sc); }
      }
    }
    if (window.__mpExitAllow && !sc.ACT.run && !(sc.ACT.state && sc.ACT.state.lockMove))
      window.__mpExitAllow = false;   // exit finished: together gate is whole again
    if (window.__mpActAllow && !actActive && !sc.ACT.run) window.__mpActAllow = null;
    // Exit sync: hug/wish/photo hold state left locally -> partner leaves too.
    var kindNow = sc.ACT.state ? sc.ACT.state.kind : null;
    if (MP.peerPresent && actActive && lastStateKind && !kindNow &&
        (lastStateKind === 'hug' || lastStateKind === 'wish' || lastStateKind === 'photo'))
      MP.sendAct('clear', actActive.key, actActive.nonce);   // only a shared beat clears the partner: no solo-hug clear, no echo (receiving clear nulls actActive first)
    if (kindNow) lastStateKind = kindNow; else if (!actActive) lastStateKind = null;
    // End detection + missed-start reconciliation from partner state.
    if (actActive) {
      if (sc.ACT.run) actActive.sawRun = true;
      else if (actActive.sawRun && !sc.ACT.state) {
        MP.sendAct('end', actActive.key, actActive.nonce);
        suppressAct(actActive.key, actActive.nonce); actActive = null; lastStateKind = null;
      } else if (!actActive.sawRun && performance.now() - actActive.started > 4000 && !sc.ACT.state) {
        suppressAct(actActive.key, actActive.nonce); actActive = null;   // never started here: do not recon-loop into it
      }
    } else if (MP.peerPresent && window.__MP_REMOTE && window.__MP_REMOTE.act && !actPending && !actArmed &&
        actFree(sc)) {
      var rk = window.__MP_REMOTE.act, rn = window.__MP_REMOTE.actNonce, rsp = actSpot(rk);
      var suppressed = actSuppress && actSuppress.key === rk &&
        (!actSuppress.nonce || !rn || actSuppress.nonce === rn || actSuppress.nonce === 'recon000');
      if (!suppressed && rsp && actNear(sc, rsp) && !(rsp.when && !rsp.when()))
        actRun(rk, rn || 'recon000');   // start event dropped: join from state with the partner's real nonce (recon000 only vs old builds); a closed gate (e.g. ornament already hung here) never recon-runs
    }
    if (actSuppress && window.__MP_REMOTE &&
        (!window.__MP_REMOTE.act || window.__MP_REMOTE.act !== actSuppress.key ||
         (actSuppress.nonce && actSuppress.nonce !== 'recon000' && window.__MP_REMOTE.actNonce && window.__MP_REMOTE.actNonce !== actSuppress.nonce)))
      actSuppress = null;   // partner's stale act cleared/changed: a fresh beat may reconcile again
    var __nowMs = performance.now();
    var __rdt = prevPosAt ? Math.min(.25, Math.max(.001, (__nowMs - prevPosAt) / 1000)) : dt;   // real elapsed: page dt caps at .05, so effSp doubled at 10 fps and the partner strode 2x
    prevPosAt = __nowMs;
    if (prevPos && __rdt > 0) {
      var inst = Math.hypot(sc.P.x - prevPos[0], sc.P.z - prevPos[1]) / __rdt;
      effSp += (Math.min(inst, 5) - effSp) * Math.min(1, __rdt * 10);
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
      if (rr.handhold) { holdSawPartner = true; holdFalseSince = 0; }
      else if (sc.ACT.handhold) {
        // Partner let go while the event was lost (background/reconnect) and
        // stayed beside us, so separation never fired: state converges the
        // release after a grace that covers grab-start lag + recon-join.
        if (!holdFalseSince) holdFalseSince = performance.now();
        else if (performance.now() - holdFalseSince > 3000) {
          holdFalseSince = 0; pendingHoldUntil = 0; holdSuppress = true;
          sc.setHandhold(false);
          setStatus('Partner let go — stand close to hold hands again 🤝');
        }
      } else holdFalseSince = 0;
      if (!rr.handhold && performance.now() > pendingHoldUntil) holdSuppress = false;
      if (!sc.ACT.handhold && !holdSuppress && holdFree(sc) &&
          (rr.handhold || performance.now() < pendingHoldUntil) &&
          Math.hypot(rr.x - sc.P.x, rr.z - sc.P.z) < 1.6 && Math.abs(rr.y - sc.Y) < .8) {
        pendingHoldUntil = 0;
        sc.pocketNow(); sc.bagsAsideNow();   // keepsake pocketed before the palms meet, same as the explicit event
        sc.setHandhold(true);
      } else if (!sc.ACT.handhold && !holdSuppress && rr.handhold && !holdFree(sc)) {
        // Reconciliation must refuse like the explicit event does, or the
        // initiator holds one-sided (speed-capped, hold clip) until the
        // separation release. holdSuppress makes this fire once, not per frame.
        pendingHoldUntil = 0; holdSuppress = true; MP.setHandhold(false);
      }
    }
    // Effective ground speed (not stick speed): sequence/tour movement must
    // not arrive at the partner as an idle glide.
    MP.sendState({
      x: sc.P.x, y: sc.Y, z: sc.P.z, ry: sc.face, speed: effSp,
      state: effSp > 2 ? 'run' : effSp > .14 ? 'walk' : 'idle',
      lean: sc.lean, handhold: sc.ACT.handhold, act: actActive ? actActive.key : null,
      actNonce: actActive ? actActive.nonce : null,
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
    _mv = re.search(r'memories/memories\.js\?v=(\d+)', html)
    if not _mv:
        fail("anchor 'memories script + vault rebase': no memories.js?v=N in street/src.html")
    _v = _mv.group(1)   # version-agnostic: build_gate bump --memories moves ?v=, the anchor must follow
    html = replace(
        html, "memories script + vault rebase",
        f'<script src="memories/memories.js?v={_v}"></script>',
        "<script>{const _f=window.fetch.bind(window);window.fetch=(u,...a)=>"
        "_f(typeof u==='string'&&u.startsWith('memories/vault.json')"
        "?'../street/'+u:u,...a);}</script>\n"
        f'<script src="../street/memories/memories.js?v={_v}"></script>')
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
                   "loadHero('frank', 1.78, p => { FR.p = p; PEOPLE.frank = p; HERO_LOAD.frank = true; scene.add(p.wrap);",
                   "loadHero(window.__MP_ROLE === 'frank' ? 'sydney' : 'frank',"
                   " window.__MP_ROLE === 'frank' ? 1.62 : 1.78,"
                   " p => { FR.p = p; PEOPLE.frank = p; HERO_LOAD.frank = true; scene.add(p.wrap);")
    html = replace(
        html, "frankTick remote branch + reconnect grace",
        "function frankTick(dt) {\n  const p = FR.p; if (!p) return;",
        """function frankTick(dt) {
  const p = FR.p; if (!p) return;
  // MP: a present partner drives the companion; a solo sequence/state that
  // was already running when they joined finishes first (no puppeting).
  const __strideThem = window.__MP_ROLE === 'frank' ? { walkL: .525, runL: 1.16 } : { walkL: .55, runL: 1.24 };
  if (window.__MP_REMOTE && !(window.__act && (window.__act.lock || (window.__act.state && window.__act.state.lockMove)))) {   // holding (non-lockMove) must not AI-puppet the partner
    const r = window.__MP_REMOTE;
    // stride from MEASURED rendered displacement (signed fwd + lat/turn
    // shuffle via heroStride): the old forward-clamp + double EMA (mp.tick
    // dt*12 then here dt*12) lagged phase .27 m per start, froze legs
    // through strafe/reverse/pivot, marched through extrapolation holds,
    // and spiked on teleport/barrier-resume pops
    const __pv = p._mpPrev;
    const __rdt = p._mpPrevAt ? Math.min(.25, Math.max(.001, (performance.now() - p._mpPrevAt) / 1000)) : dt;   // real elapsed, not capped dt: stride speed doubled at 10 fps (round21)
    const __disp = __pv ? Math.hypot(r.x - __pv[0], r.z - __pv[1]) : 0;
    let __fwd = 0;
    if (__pv && __disp <= .4) __fwd = heroStride(p, r.x - __pv[0], r.z - __pv[1], __rdt, r.ry, angDiff(__pv[2], r.ry));
    else if (__pv) PEOPLE.resetLoco(p);   // teleport / propose-barrier resume pop: feet together, no phase spin
    FR.sp = __disp <= .4 ? __disp / __rdt : 0;
    p._mpPrev = [r.x, r.z, r.ry]; p._mpPrevAt = performance.now();
    FR.x = r.x; FR.y = r.y; FR.z = r.z; FR.face = r.ry;
    p.wrap.position.set(FR.x, FR.y, FR.z); p.wrap.rotation.set(0, FR.face, r.lean || 0, 'YXZ');
    if (!(window.__act && window.__act.handhold)) p.loco(__fwd, __rdt, __strideThem, 'idle');   // phase advance over real elapsed, matching __fwd
    else p.handholdStride(__fwd, __rdt, __strideThem.walkL);   // remote partner's frozen hold pose gets procedural legs too
    p.update(dt); return;
  }
  if (window.__MP_GRACE && performance.now() < window.__MP_GRACE &&
      !(window.__act && (window.__act.lock || (window.__act.state && window.__act.state.lockMove)))) {
    // MP: partner just left/reconnecting — hold still for the grace window
    // instead of teleporting beside the player into AI-follow.
    FR.vx = FR.vz = FR.sp = 0; p._mpPrev = null;   // AI resume / partner return starts from rest at this spot, no stale-velocity lunge or stride spike
    p.wrap.position.set(FR.x, FR.y, FR.z); p.wrap.rotation.y = FR.face;
    p.loco(0, dt, __strideThem, 'idle'); p.update(dt); return;
  }
  p._mpPrev = null;   // MP: lock/state/AI frames never feed stale remote displacement as a stride spike on resume""")
    html = replace(
        html, "handhold companion side by identity",
        "    let tx = P.x + rx * .62, tz = P.z + rz * .62;   // palms meet at .62 (FK round26: at .58 inner-hand bone centres merged to .006 m through the sway -- hands through each other; .62 keeps .045-.072, palm contact)\n"
        "    if (support(tx, tz, Y) === null)\n"
        "      for (const [r, f] of [[.3, .85], [.3, -.85], [0, 1.15], [0, -1.15]]) {",
        "    const __hs = window.__MP_ROLE === 'frank' ? -1 : 1;  // MP: Sydney companion on Frank's left (Frank L + Sydney R palms meet)\n"
        "    let tx = P.x + rx * .62 * __hs, tz = P.z + rz * .62 * __hs;\n"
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
        "  const rx = -Math.cos(face), rz = Math.sin(face), tx = P.x + rx * .62, tz = P.z + rz * .62;",
        "  const __hs = window.__MP_ROLE === 'frank' ? -1 : 1;   // MP solo approach walks to the identity side frankTick steers to (fallback r flips with rx)\n"
        "  const rx = -Math.cos(face) * __hs, rz = Math.sin(face) * __hs, tx = P.x + rx * .62, tz = P.z + rz * .62;")
    html = replace(
        html, "runSeq gated together + handhold clear broadcast",
        "function runSeq(steps, done, opts = {}) {\n  if (ACT.run) return false;\n  if (!steps.length) { if (done) done(false); return true; }   // was: lock=true, run=null, actTick no-op forever\n  if (!opts.checkpoint && !opts.cancel)\n    opts = { ...opts, checkpoint: true, cleanup: () => [] };   // universal ✕: finish the current step, then done(true)\n  if (ACT.handhold) { ACT.handhold = false; FR.hhFar = false; FR.hhFarT = 0; say('Let go · 放手', 3.4); for (const p of [PEOPLE.sydney, PEOPLE.frank]) if (p) { p.base = 'idle'; p.emote('idle', true); } }",
        "function runSeq(steps, done, opts = {}) {\n  if (ACT.run) return false;\n"
        "  if (!steps.length) { if (done) done(false); return true; }   // empty-steps guard kept in MP regen (was dropped: lock=true, run=null soft-lock)\n"
        "  // MP option A: couple sequences puppet the companion, so together they\n"
        "  // are gated (emotes/handhold stay live). Only an explicit exit latch\n"
        "  // (__mpExitAllow, set by an exit button or a pre-join run/state and\n"
        "  // cleared when the lockMove state ends) may still sequence, so nobody\n"
        "  // is trapped seated by a join — but seated actions (Ask Frank to eat)\n"
        "  // can no longer puppet the partner through the blanket lockMove hole.\n"
        "  if (window.__MP_PEER && !window.__mpActAllow && !window.__mpLocalAllow && !window.__mpExitAllow) { say2('Together mode: this one is solo for now · 這個先自己來'); return false; }\n"
        "  if (!opts.checkpoint && !opts.cancel)\n"
        "    opts = { ...opts, checkpoint: true, cleanup: () => [] };   // universal ✕ kept in MP regen (was dropped: solo/waiting sequences had no cancel at all)\n"
        "  if (ACT.handhold && window.__mpHandholdCleared) window.__mpHandholdCleared();\n"
        "  if (ACT.handhold) { ACT.handhold = false; FR.hhFar = false; FR.hhFarT = 0; say('Let go · 放手', 3.4); for (const p of [PEOPLE.sydney, PEOPLE.frank]) if (p) { p.base = 'idle'; p.emote('idle', true); } }")
    # refreshAct derives held-prop buttons from ACT.held in three loops with
    # the same head: put-backs first, then hand-over (Give/Hand back), then
    # holding extras. All are couple runSeqs (put-back walks both heroes
    # home; hand-over walks Frank to her and faceEachOther; Show Frank calls
    # faceEachOther), so all gate together — anchor each on its distinct
    # following line so no replacement is ambiguous.
    html = replace(html, "put-back buttons gated together",
                   "for (const prop of locked ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) { const pb = prop.userData.putBack;",
                   "for (const prop of locked || window.__MP_PEER ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) { const pb = prop.userData.putBack;")
    html = replace(html, "hand-over buttons gated together",
                   "for (const prop of locked ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) {\n"
                   "    if (BAG_PROPS().includes(prop) || prop === DYN.ticket || prop === DYN.cafeCupF || !prop.userData.label || prop.userData.twoHands || !frankBeside(3.2)) continue;",
                   "for (const prop of locked || window.__MP_PEER ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) {\n"
                   "    if (BAG_PROPS().includes(prop) || prop === DYN.ticket || prop === DYN.cafeCupF || !prop.userData.label || prop.userData.twoHands || !frankBeside(3.2)) continue;")
    # Holding extras together: only the local hero's own edible/trash exits
    # (Drink/Eat/Throw away, second hand included) — Show/Pay/share stay gated.
    html = replace(html, "holding-extra local exits together",
                   "for (const prop of locked ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) {\n"
                   "    if (ACT.state && ACT.state.prop === prop) continue;",
                   "for (const prop of locked ? [] : [...ACT.held.entries()].filter(([, h]) => h.person === PEOPLE.sydney || h.person === PEOPLE.frank).map(([p]) => p)) {\n"
                   "    if (ACT.state && ACT.state.prop === prop) continue;")
    html = replace(html, "holding-extra filter together",
                   "    for (const b of extrasOf(prop)) {",
                   "    for (let b of extrasOf(prop)) { if (window.__MP_PEER) {"
                   " if (ACT.held.get(prop).person !== PEOPLE.sydney) continue;"
                   " b = window.__mpLocalExit(b); if (!b) continue; }")
    # Pocket/set-down/pick-up together: local hero's own pocket, set-down
    # and pick-up into a free local hand only (keepsake/ticket pocket,
    # unpaid item set down here and picked back up); take-out/show/in-bag
    # stay gated like the rest.
    html = replace(html, "pocket/set-down/pick-up local exits together",
                   "  for (const b of pocketButtons(locked)) btns.push(b);",
                   "  for (const b of pocketButtons(locked)) { if (window.__MP_PEER &&"
                   " !((/^(pocket|setdown):/.test(b.id || '') && b.who === 'sydney') ||"
                   " (/^pickup:/.test(b.id || '') && [...ACT.held.values()].filter(h => h.person === PEOPLE.sydney).length < 2))) continue;"
                   " btns.push(window.__MP_PEER ? window.__mpLocalBtn(b) : b); }"
                   "   // pick-up together only into the LOCAL hero's free hand (own walk): never the partner slot's hands")
    html = replace(
        html, "proximity spots gated together (handhold stays)",
        "  const near = locked ? [] : SPOTS2.filter(s => !(ACT.handhold && s.label === '🤝 Hold hands') &&",
        "  const near = locked ? [] : SPOTS2.filter(s => (!window.__MP_PEER || s.label === '🤝 Hold hands' || s._mpKey) &&"
        " !(ACT.handhold && s.label === '🤝 Hold hands') &&")
    html = replace(html, "walkTo stride by identity (local slot)",
                   "PEOPLE.sydney.loco(heroStride(PEOPLE.sydney, P.x - pv[0], P.z - pv[1], dt, face, angDiff(pf[0], face)), dt, { walkL: .525, runL: 1.16 }, ACT.base.sydney || 'idle');",
                   "PEOPLE.sydney.loco(heroStride(PEOPLE.sydney, P.x - pv[0], P.z - pv[1], dt, face, angDiff(pf[0], face)), dt, window.__MP_ROLE === 'frank' ? { walkL: .55, runL: 1.24 } : { walkL: .525, runL: 1.16 }, 'idle');")
    html = replace(html, "walkTo stride by identity (companion slot)",
                   "PEOPLE.frank.loco(heroStride(PEOPLE.frank, FR.x - pv[2], FR.z - pv[3], dt, FR.face, angDiff(pf[1], FR.face)), dt, { walkL: .55, runL: 1.24 }, ACT.base.frank || 'idle');",
                   "PEOPLE.frank.loco(heroStride(PEOPLE.frank, FR.x - pv[2], FR.z - pv[3], dt, FR.face, angDiff(pf[1], FR.face)), dt, window.__MP_ROLE === 'frank' ? { walkL: .525, runL: 1.16 } : { walkL: .55, runL: 1.24 }, ACT.base.frank || 'idle');")
    html = replace(html, "leadFollow stride by identity (local slot)",
                   "PEOPLE.sydney.loco(heroStride(PEOPLE.sydney, P.x - prev[2], P.z - prev[3], dt, face, angDiff(pf[0], face)), dt, { walkL: .525, runL: 1.16 }, ACT.base.sydney || 'idle');",
                   "PEOPLE.sydney.loco(heroStride(PEOPLE.sydney, P.x - prev[2], P.z - prev[3], dt, face, angDiff(pf[0], face)), dt, window.__MP_ROLE === 'frank' ? { walkL: .55, runL: 1.24 } : { walkL: .525, runL: 1.16 }, ACT.base.sydney || 'idle');")
    html = replace(html, "leadFollow stride by identity (companion slot)",
                   "PEOPLE.frank.loco(heroStride(PEOPLE.frank, FR.x - prev[4], FR.z - prev[5], dt, FR.face, angDiff(pf[1], FR.face)), dt, { walkL: .55, runL: 1.24 }, ACT.base.frank || 'idle');",
                   "PEOPLE.frank.loco(heroStride(PEOPLE.frank, FR.x - prev[4], FR.z - prev[5], dt, FR.face, angDiff(pf[1], FR.face)), dt, window.__MP_ROLE === 'frank' ? { walkL: .525, runL: 1.16 } : { walkL: .55, runL: 1.24 }, ACT.base.frank || 'idle');")
    html = replace(html, "companion loco stride by identity (hhFar)",
                   "if (FR.hhFar) p.loco(FR.hhSp, dt, { walkL: .55, runL: 1.24 }, 'idle');",
                   "if (FR.hhFar) p.loco(FR.hhSp, dt, window.__MP_ROLE === 'frank' ? { walkL: .525, runL: 1.16 } : { walkL: .55, runL: 1.24 }, 'idle');")
    html = replace(html, "companion loco stride by identity (free)",
                   "p.loco(heroStride(p, FR.x - ox, FR.z - oz, dt, FR.face, angDiff(_ff0, FR.face)), dt, { walkL: .55, runL: 1.24 },",
                   "p.loco(heroStride(p, FR.x - ox, FR.z - oz, dt, FR.face, angDiff(_ff0, FR.face)), dt, window.__MP_ROLE === 'frank' ? { walkL: .525, runL: 1.16 } : { walkL: .55, runL: 1.24 },")
    html = replace(
        html, "peopleTick MP frame hook",
        "function peopleTick(dt, mag) {\n  SFX.tick(dt);",
        "function peopleTick(dt, mag) {\n  if (window.__mpFrame) window.__mpFrame(dt);  // MP: single tick + state send\n  SFX.tick(dt);")
    html = replace(
        html, "local loco stride by identity",
        "s.loco(fwd, dt, { walkL: .525, runL: 1.16 }, ACT.base.sydney || 'idle')",
        "s.loco(fwd, dt, window.__MP_ROLE === 'frank' ? { walkL: .55, runL: 1.24 }"
        " : { walkL: .525, runL: 1.16 }, ACT.base.sydney || 'idle')")
    html = replace(
        html, "handhold stride by identity in peopleTick",
        "s.handholdStride(fwd, dt, .525);",
        "s.handholdStride(fwd, dt, window.__MP_ROLE === 'frank' ? .55 : .525);"
        " /* companion strides in frankTick (solo + remote): calling it here too doubled the phase rate */")
    html = replace(html, "companion handhold stride by identity (frankTick)",
                   "else p.handholdStride(FR.hhSp, dt, .55);",
                   "else p.handholdStride(FR.hhSp, dt, window.__MP_ROLE === 'frank' ? .525 : .55);")
    html = replace(html, "companion loco stride by identity (tourHold)",
                   "p.loco(heroStride(p, FR.x - _tox, FR.z - _toz, dt, FR.face, angDiff(_tof, FR.face)), dt, { walkL: .55, runL: 1.24 }, 'idle');",
                   "p.loco(heroStride(p, FR.x - _tox, FR.z - _toz, dt, FR.face, angDiff(_tof, FR.face)), dt, window.__MP_ROLE === 'frank' ? { walkL: .525, runL: 1.16 } : { walkL: .55, runL: 1.24 }, 'idle');")
    html = replace(
        html, "hhFar clips by identity",
        "if (hhFar) { p.emote('idle', true); if (PEOPLE.sydney) PEOPLE.sydney.emote('idle', true); }\n"
        "      else { p.emote('handhold_frank', true); if (PEOPLE.sydney) PEOPLE.sydney.emote('handhold_sydney', true); }",
        "if (hhFar) { p.emote('idle', true); if (PEOPLE.sydney) PEOPLE.sydney.emote('idle', true); }\n"
        "      else { const __t = window.__MP_ROLE === 'frank' ? 'sydney' : 'frank';\n"
        "        p.emote('handhold_' + __t, true); if (PEOPLE.sydney) PEOPLE.sydney.emote('handhold_' + window.__MP_ROLE, true); }")
    # Round8: identity clip fallback. Solo/waiting Frank-role beats asked the
    # Frank body for *_sydney clips (and Sydney companion for *_frank /
    # payphone / opendoor / carryboth): emote() returned 0 and the beat stood
    # still. Map only missing hero clips to the identity twin / a no-prop
    # equivalent, so contact clips animate on the right bodies.
    html = replace(
        html, "hero emote identity fallback",
        "Person.prototype.emote = function (n, loop = false) {   // 'hold' = clamp end pose; 'pingpong' = hold that keeps breathing (reverse/replay) instead of freezing; loop=true on non-loopable means hold\n"
        "  const a = this.acts[n]; if (!a) return 0;",
        "Person.prototype.emote = function (n, loop = false) {\n"
        "  if (window.__MP_ROLE === 'frank' && !this.acts[n] && (this === PEOPLE.sydney || this === PEOPLE.frank))\n"
        "    n = /_sydney$/.test(n) ? n.replace(/_sydney$/, '_frank') : /_frank$/.test(n) ? n.replace(/_frank$/, '_sydney')\n"
        "      : ({ showitem: 'present', present: 'showitem', receiveflowers: 'receive', flowers: 'receiveflowers',\n"
        "           tryhat: 'photopose', holdplush: 'heart', opendoor: 'point', payphone: 'point',\n"
        "           pullchair: 'point', carryboth: 'carrybag' }[n] || n);   // MP solo Frank role: identity twin, never a silent no-clip beat (tryhat->photopose: FK mid-clip R hand at head height, point left the cap extended at the partner)\n"
        "  const a = this.acts[n]; if (!a) return 0;")
    # Couple-beat / hug / selfie / arch marks by identity: the player goes to
    # the Frank mark, the Sydney companion to the Sydney mark (clip fallback
    # above then plays each body's own half at the authored side).
    html = replace(
        html, "coupleBeat marks by identity",
        "  walkTo({ syd: [[x + d / 2, z - zOff, WALK]], frk: [[x - d / 2, z + zOff, WALK]], sydFace: -PI / 2, frkFace: PI / 2, cam: [.3, .2, 4.6] }),",
        "  walkTo(window.__MP_ROLE === 'frank'   // MP solo: Frank player on the Frank mark, Sydney companion on hers (zOff swaps with the marks)\n"
        "    ? { syd: [[x - d / 2, z + zOff, WALK]], frk: [[x + d / 2, z - zOff, WALK]], sydFace: PI / 2, frkFace: -PI / 2, cam: [.3, .2, 4.6] }\n"
        "    : { syd: [[x + d / 2, z - zOff, WALK]], frk: [[x - d / 2, z + zOff, WALK]], sydFace: -PI / 2, frkFace: PI / 2, cam: [.3, .2, 4.6] }),")
    for name, old, new in [
        ("tree hug marks by identity",
         "walkTo({ syd: [[-.32, -56.8, WALK]], frk: [[.32, -56.8, WALK]], sydFace: PI, frkFace: PI,",
         "walkTo({ syd: [[window.__MP_ROLE === 'frank' ? .32 : -.32, -56.8, WALK]], frk: [[window.__MP_ROLE === 'frank' ? -.32 : .32, -56.8, WALK]], sydFace: PI, frkFace: PI,"),
        ("fireworks hug marks by identity",
         "walkTo({ syd: [[-.32, TREE_S, WALK]], frk: [[.32, TREE_S, WALK]], sydFace: PI, frkFace: PI,",
         "walkTo({ syd: [[window.__MP_ROLE === 'frank' ? .32 : -.32, TREE_S, WALK]], frk: [[window.__MP_ROLE === 'frank' ? -.32 : .32, TREE_S, WALK]], sydFace: PI, frkFace: PI,"),
        ("corner hug marks by identity",
         "walkTo({ syd: [[sx + .32, -128.6, .47]], frk: [[sx - .32, -128.6, .47]], sydFace: 0, frkFace: 0,",
         "walkTo({ syd: [[sx + (window.__MP_ROLE === 'frank' ? -.32 : .32), -128.6, .47]], frk: [[sx + (window.__MP_ROLE === 'frank' ? .32 : -.32), -128.6, .47]], sydFace: 0, frkFace: 0,"),
        ("selfie marks by identity",
         "walkTo({ syd: [[.32, -53.8, WALK]], frk: [[-.31, -53.8, WALK]], sydFace: 0, frkFace: 0, cam: [.15, .18, 4.2] }),",
         "walkTo({ syd: [[window.__MP_ROLE === 'frank' ? -.31 : .32, -53.8, WALK]], frk: [[window.__MP_ROLE === 'frank' ? .32 : -.31, -53.8, WALK]], sydFace: 0, frkFace: 0, cam: [.15, .18, 4.2] }),"),
        ("arch photo marks by identity",
         "walkTo({ syd: [[.38, 3.4, WALK]], frk: [[-.38, 3.4, WALK]], sydFace: 0, frkFace: 0,",
         "walkTo({ syd: [[window.__MP_ROLE === 'frank' ? -.38 : .38, 3.4, WALK]], frk: [[window.__MP_ROLE === 'frank' ? .38 : -.38, 3.4, WALK]], sydFace: 0, frkFace: 0,"),
        ("tree photo marks by identity",
         "walkTo({ syd: [[.38, TREE_S, WALK]], frk: [[-.38, TREE_S, WALK]], sydFace: 0, frkFace: 0,",
         "walkTo({ syd: [[window.__MP_ROLE === 'frank' ? -.38 : .38, TREE_S, WALK]], frk: [[window.__MP_ROLE === 'frank' ? .38 : -.38, TREE_S, WALK]], sydFace: 0, frkFace: 0,"),
    ]:
        html = replace(html, name, old, new)
    # Round9: escalator identity marks. The hug is authored Sydney-ahead /
    # Frank-one-step-behind (she turns back, arms round his neck; his palms
    # on her waist). Round8's clip fallback animated both bodies but at
    # swapped marks: the Frank player rode ahead playing the behind-person
    # half. Swap ride positions + boarding/alighting marks + the turn-back
    # face by identity, so each body plays its own half at its authored
    # step (plain ride too: Sydney ahead, Frank behind, both directions).
    html = replace(
        html, "escalator ride marks by identity",
        "    update(k, dt) { t += dt;\n"
        "      const sx = x0 + dir * E.belt * t, fx = sx - dir * .4;\n"
        "      P.x = sx; P.z = E.zc; Y = vy = E.h(sx);\n"
        "      FR.x = fx; FR.z = E.zc; FR.y = E.h(fx);\n"
        "      FR.face = faceV;\n"
        "      if (hug && phase === 0 && sx < -33.2) { phase = 1;\n",
        "    update(k, dt) { t += dt;\n"
        "      const ax = x0 + dir * E.belt * t, bx = ax - dir * .4;   // MP: Sydney identity ahead, Frank one step behind, whichever slot each body sits in\n"
        "      const __frk = window.__MP_ROLE === 'frank', sx = __frk ? bx : ax, fx = __frk ? ax : bx;\n"
        "      P.x = sx; P.z = E.zc; Y = vy = E.h(sx);\n"
        "      FR.x = fx; FR.z = E.zc; FR.y = E.h(fx);\n"
        "      if (__frk && hug && phase === 1) FR.face += angDiff(FR.face, PI / 2) * Math.min(1, dt * 3.2);   // Sydney companion turns back to Frank behind her\n"
        "      else if (__frk && hug && phase === 2) FR.face += angDiff(FR.face, faceV) * Math.min(1, dt * 3.2);   // and eases back to travel, never a snap\n"
        "      else FR.face = faceV;\n"
        "      if (hug && phase === 0 && ax < -33.2) { phase = 1;\n")
    html = replace(
        html, "escalator hug turn/end by identity",
        "      if (hug && phase === 1) { face += angDiff(face, PI / 2) * Math.min(1, dt * 3.2);\n"
        "        if (sx < -35.6) { phase = 2;",
        "      if (hug && phase === 1) { if (!__frk) face += angDiff(face, PI / 2) * Math.min(1, dt * 3.2);   // Frank player stays facing travel; the turn-back is Sydney's (above)\n"
        "        if (ax < -35.6) { phase = 2;")
    for name, old, new in [
        ("escalator up boarding marks by identity",
         "      walkTo({ syd: [[-27.9, -81.2], [-30.35, -81.2, WALK]], frk: [[-27.2, -81.2], [-29.95, -81.2, WALK]],\n"
         "        sydFace: -PI / 2, frkFace: -PI / 2, cam: [.9, .14, 4.6] }),",
         "      walkTo(window.__MP_ROLE === 'frank'   // MP solo: Sydney companion boards ahead, Frank player one step behind\n"
         "        ? { syd: [[-27.2, -81.2], [-29.95, -81.2, WALK]], frk: [[-27.9, -81.2], [-30.35, -81.2, WALK]], sydFace: -PI / 2, frkFace: -PI / 2, cam: [.9, .14, 4.6] }\n"
         "        : { syd: [[-27.9, -81.2], [-30.35, -81.2, WALK]], frk: [[-27.2, -81.2], [-29.95, -81.2, WALK]], sydFace: -PI / 2, frkFace: -PI / 2, cam: [.9, .14, 4.6] }),"),
        ("escalator up alighting marks by identity",
         "      walkTo({ syd: [[-45.15, -81.2, CF], [-45.15, -83.25, CF], [-43.7, -83.25, CF]],\n"
         "               frk: [[-44.9, -81.2, CF], [-44.9, -82.9, CF], [-44.3, -83.25, CF]],\n"
         "        sydFace: PI / 2, frkFace: PI / 2 }),",
         "      walkTo(window.__MP_ROLE === 'frank'   // MP solo: ahead Sydney steps off first/furthest, Frank follows\n"
         "        ? { syd: [[-44.9, -81.2, CF], [-44.9, -82.9, CF], [-44.3, -83.25, CF]], frk: [[-45.15, -81.2, CF], [-45.15, -83.25, CF], [-43.7, -83.25, CF]], sydFace: PI / 2, frkFace: PI / 2 }\n"
         "        : { syd: [[-45.15, -81.2, CF], [-45.15, -83.25, CF], [-43.7, -83.25, CF]], frk: [[-44.9, -81.2, CF], [-44.9, -82.9, CF], [-44.3, -83.25, CF]], sydFace: PI / 2, frkFace: PI / 2 }),"),
        ("escalator down boarding marks by identity",
         "    walkTo({ syd: [[-45.15, -67.8, CF], [-42.55, -67.8, CF]],\n"
         "             frk: [[-44.9, -67.8, CF], [-42.95, -67.8, CF]],\n"
         "      sydFace: PI / 2, frkFace: PI / 2, cam: [-.9, .14, 4.6] }),",
         "    walkTo(window.__MP_ROLE === 'frank'\n"
         "      ? { syd: [[-44.9, -67.8, CF], [-42.95, -67.8, CF]], frk: [[-45.15, -67.8, CF], [-42.55, -67.8, CF]], sydFace: PI / 2, frkFace: PI / 2, cam: [-.9, .14, 4.6] }\n"
         "      : { syd: [[-45.15, -67.8, CF], [-42.55, -67.8, CF]], frk: [[-44.9, -67.8, CF], [-42.95, -67.8, CF]], sydFace: PI / 2, frkFace: PI / 2, cam: [-.9, .14, 4.6] }),"),
        ("escalator down alighting marks by identity",
         "    walkTo({ syd: [[-28.2, -67.8, WALK]], frk: [[-29.0, -67.8, WALK]],\n"
         "      sydFace: PI / 2, frkFace: PI / 2 }),",
         "    walkTo(window.__MP_ROLE === 'frank'\n"
         "      ? { syd: [[-29.0, -67.8, WALK]], frk: [[-28.2, -67.8, WALK]], sydFace: PI / 2, frkFace: PI / 2 }\n"
         "      : { syd: [[-28.2, -67.8, WALK]], frk: [[-29.0, -67.8, WALK]], sydFace: PI / 2, frkFace: PI / 2 }),"),
    ]:
        html = replace(html, name, old, new)
    # Booth ears belong on Frank's head: in Frank role that is the player
    # slot, not the Sydney companion (the .865 root-unit offset is authored
    # on the Frank body, so it lands exact on the player).
    html = replace(
        html, "booth ears on Frank identity",
        "function wearBoothEars() {\n  const p = PEOPLE.frank, head = p && p.bone('head'); if (!head) return false;",
        "function wearBoothEars() {\n  const p = window.__MP_ROLE === 'frank' ? PEOPLE.sydney : PEOPLE.frank, head = p && p.bone('head'); if (!head) return false;   // MP: ears on Frank, whichever slot he sits in")
    # Round10 identity residue, same class as the Round8/9 mark swaps:
    # receiveflowers falls back to 'receive' on the Sydney companion, whose
    # baked-prop allow-list regrew a gift box instead of the bouquet.
    html = replace(
        html, "receive baked prop by identity",
        "drink:['prop_cup'], receive:['prop_gift'], present:['prop_gift'], showitem:['prop_gift'],",
        "drink:['prop_cup'], receive: window.__MP_ROLE === 'frank' && this === PEOPLE.frank ? ['prop_bouquet'] : ['prop_gift'], present:['prop_gift'], showitem:['prop_gift'],   // MP: Sydney companion receiving flowers, not a gift")
    # Escalator force-cancel recovery kept slot marks/targets: in Frank role
    # the resume belt carried the Frank player through the Sydney companion
    # to the landing, then the exit walk crossed them again.
    html = replace(
        html, "escalator recovery targets by identity",
        "  const resume = { dur: Math.max(.1, Math.abs(xEnd - P.x) / E.belt), noCancel: true,\n"
        "    start() { sx0 = P.x; fx0 = FR.x; t = 0; ACT.escRiding = true; face = FR.face = faceV;\n"
        "      procHold(PEOPLE.sydney, 99, ...railPoseFor(PEOPLE.sydney, sydSide));\n"
        "      procHold(PEOPLE.frank, 99, ...railPoseFor(PEOPLE.frank, frkSide));\n"
        "      say2('Hold the rail · 扶好扶手'); },\n"
        "    update(k, dt) { t += dt;\n"
        "      const sx = sx0 + dir * Math.min(Math.abs(xEnd - sx0), E.belt * t);\n"
        "      const fx = fx0 + dir * Math.min(Math.abs(xEnd - dir * .4 - fx0), E.belt * t);",
        "  const __frk = window.__MP_ROLE === 'frank';   // MP: Sydney identity ahead on the recovery belt too\n"
        "  const resume = { dur: Math.max(.1, Math.abs(xEnd - P.x) / E.belt, Math.abs(xEnd - FR.x) / E.belt), noCancel: true,\n"
        "    start() { sx0 = P.x; fx0 = FR.x; t = 0; ACT.escRiding = true; face = FR.face = faceV;\n"
        "      procHold(PEOPLE.sydney, 99, ...railPoseFor(PEOPLE.sydney, sydSide));\n"
        "      procHold(PEOPLE.frank, 99, ...railPoseFor(PEOPLE.frank, frkSide));\n"
        "      say2('Hold the rail · 扶好扶手'); },\n"
        "    update(k, dt) { t += dt;\n"
        "      const sx = sx0 + dir * Math.min(Math.abs((__frk ? xEnd - dir * .4 : xEnd) - sx0), E.belt * t);\n"
        "      const fx = fx0 + dir * Math.min(Math.abs((__frk ? xEnd : xEnd - dir * .4) - fx0), E.belt * t);")
    html = replace(
        html, "escalator recovery exit marks by identity",
        "    ...(down ? [walkTo({ syd: [[-28.2, -67.8, WALK]], frk: [[-29.0, -67.8, WALK]],\n"
        "        sydFace: PI / 2, frkFace: PI / 2 })]\n"
        "      : [walkTo({ syd: [[-45.15, -81.2, CF], [-45.15, -83.25, CF], [-43.7, -83.25, CF]],\n"
        "          frk: [[-44.9, -81.2, CF], [-44.9, -82.9, CF], [-44.3, -83.25, CF]],\n"
        "          sydFace: PI / 2, frkFace: PI / 2 })]),",
        "    ...(down ? [walkTo(window.__MP_ROLE === 'frank'\n"
        "        ? { syd: [[-29.0, -67.8, WALK]], frk: [[-28.2, -67.8, WALK]], sydFace: PI / 2, frkFace: PI / 2 }\n"
        "        : { syd: [[-28.2, -67.8, WALK]], frk: [[-29.0, -67.8, WALK]], sydFace: PI / 2, frkFace: PI / 2 })]\n"
        "      : [walkTo(window.__MP_ROLE === 'frank'\n"
        "          ? { syd: [[-44.9, -81.2, CF], [-44.9, -82.9, CF], [-44.3, -83.25, CF]], frk: [[-45.15, -81.2, CF], [-45.15, -83.25, CF], [-43.7, -83.25, CF]], sydFace: PI / 2, frkFace: PI / 2 }\n"
        "          : { syd: [[-45.15, -81.2, CF], [-45.15, -83.25, CF], [-43.7, -83.25, CF]], frk: [[-44.9, -81.2, CF], [-44.9, -82.9, CF], [-44.3, -83.25, CF]], sydFace: PI / 2, frkFace: PI / 2 })]),")
    # Couple side/gesture marks the earlier swaps missed: tower look (Frank
    # points), roamer photo/listen sides, carousel wave, booth heart + exit
    # + strip-wall sides. Sydney stays on Frank's authored side.
    for name, old, new in [
        ("tower look marks by identity",
         "    walkTo({ syd: [[-.45, -75.3, CF]], frk: [[.45, -75.3, CF]], sydFace: 2.87, frkFace: 2.87,",
         "    walkTo({ syd: [[window.__MP_ROLE === 'frank' ? .45 : -.45, -75.3, CF]], frk: [[window.__MP_ROLE === 'frank' ? -.45 : .45, -75.3, CF]], sydFace: 2.87, frkFace: 2.87,"),
        ("tower point gesture by identity",
         "    par([procStep('sydney', 'lookout', 13.0, false, 13.0), clipStep('frank', 'point', 13.0, 'pingpong'),\n"
         "      cineCamStep('tower')]),   // cinematic browse: inside behind the couple, out the west end to the exterior establishing view, back inside\n"
         "    doStep(() => { if (PEOPLE.frank) { PEOPLE.frank.base = 'idle'; PEOPLE.frank.emote('idle', true); } say2('Taipei 101 · 好美'); }),",
         "    par([procStep(window.__MP_ROLE === 'frank' ? 'frank' : 'sydney', 'lookout', 13.0, false, 13.0), clipStep(window.__MP_ROLE === 'frank' ? 'sydney' : 'frank', 'point', 13.0, 'pingpong'),\n"
         "      cineCamStep('tower')]),   // MP: Frank points, whichever slot he sits in; cine camera is local-only, same shot each phone\n"
         "    doStep(() => { const __pp = window.__MP_ROLE === 'frank' ? PEOPLE.sydney : PEOPLE.frank; if (__pp) { __pp.base = 'idle'; __pp.emote('idle', true); } say2('Taipei 101 · 好美'); }),"),
        ("roamer sides by identity",
         "      walkTo({ syd: [via[0], m[0]], frk: [via[1], m[1]],   // separate lanes, never walk into each other",
         "      walkTo({ ...(window.__MP_ROLE === 'frank' ? { syd: [via[1], m[1]], frk: [via[0], m[0]] } : { syd: [via[0], m[0]], frk: [via[1], m[1]] }),   // MP: each identity on its authored side, lanes still separate"),
        ("carousel wave marks by identity",
         "    walkTo({ syd: [[1.1, -89.2]], frk: [[-1.0, -89.2]], sydFace: 0, frkFace: 0,",
         "    walkTo({ syd: [[window.__MP_ROLE === 'frank' ? -1.0 : 1.1, -89.2]], frk: [[window.__MP_ROLE === 'frank' ? 1.1 : -1.0, -89.2]], sydFace: 0, frkFace: 0,"),
        ("booth framed marks by identity",
         "  walkTo({ syd: [[16.35, -7.9], [18.35, -7.8]], frk: [[16.35, -7.1], [17.6, -7.15], [18.35, -7.2]], sydFace: -PI / 2, frkFace: -PI / 2, cam: [PI / 2, .18, 3.4] }),",
         "  walkTo(window.__MP_ROLE === 'frank'   // MP: Sydney companion on her authored bench side, Frank player on his\n"
         "    ? { syd: [[16.35, -7.1], [17.6, -7.15], [18.35, -7.2]], frk: [[16.35, -7.9], [18.35, -7.8]], sydFace: -PI / 2, frkFace: -PI / 2, cam: [PI / 2, .18, 3.4] }\n"
         "    : { syd: [[16.35, -7.9], [18.35, -7.8]], frk: [[16.35, -7.1], [17.6, -7.15], [18.35, -7.2]], sydFace: -PI / 2, frkFace: -PI / 2, cam: [PI / 2, .18, 3.4] }),"),
        ("strip wall marks by identity",
         "    walkTo({ syd: [[14.9, -8.15]], frk: [[15.8, -8.15]], sydFace: PI, frkFace: PI, cam: [.4, .22, 3.6] }),   // stand before the strip wall, facing it",
         "    walkTo({ syd: [[window.__MP_ROLE === 'frank' ? 15.8 : 14.9, -8.15]], frk: [[window.__MP_ROLE === 'frank' ? 14.9 : 15.8, -8.15]], sydFace: PI, frkFace: PI, cam: [.4, .22, 3.6] }),   // stand before the strip wall, facing it"),
    ]:
        html = replace(html, name, old, new)
    html = replace(
        html, "booth exit marks by identity",
        "walkTo({ syd: [[16.35, -7.9]], frk: [[17.6, -7.15], [16.35, -7.1]] })",
        "walkTo(window.__MP_ROLE === 'frank' ? { syd: [[17.6, -7.15], [16.35, -7.1]], frk: [[16.35, -7.9]] } : { syd: [[16.35, -7.9]], frk: [[17.6, -7.15], [16.35, -7.1]] })",
        count=2)   # sequence exit + cancel-cleanup exit, same authored lanes
    html = replace(
        html, "booth prop wearer by identity",
        "function boothWearProp(def, who) {\n  const p = PEOPLE[who], head = p && p.bone('head'); if (!head) return false;",
        "function boothWearProp(def, who) {\n  const p = PEOPLE[window.__MP_ROLE === 'frank' ? (who === 'frank' ? 'sydney' : 'frank') : who], head = p && p.bone('head'); if (!head) return false;   // MP: prop on the named identity, whichever slot they sit in")
    # Holding-state buttons together: Show/Put back/share are couple
    # sequences and stay hidden, but the local hero's own Drink/Eat/Throw
    # away stay live — joining while she holds a drink must not trap her
    # hands. LockMove exits stay.
    html = replace(
        html, "state buttons together: lockMove exits only, holding local exits",
        "  if (ACT.state && ACT.state.buttons) ACT.state.buttons().forEach((b, i) =>",
        "  if (ACT.state && ACT.state.buttons) (window.__MP_PEER && ACT.state.lockMove"
        " ? ACT.state.buttons().map(b => window.__mpExitBtn(b)).filter(Boolean)"
        " : window.__MP_PEER && ACT.state.kind === 'holding'"
        " ? (ACT.held.get(ACT.state.prop)?.person === PEOPLE.sydney"
        " ? ACT.state.buttons().map(b => window.__mpLocalExit(b)).filter(Boolean) : [])"
        " : ACT.state.buttons()).forEach((b, i) =>")
    # Hold hands must not route through the bags-aside sequence (gated
    # together): glue drops companion bags instantly via bagsAsideNow.
    html = replace(
        html, "hold hands bag-exempt in MP",
        "Ride down|Stand up|Get off|Let go|Shuffle|",
        "Ride down|Stand up|Get off|Hold hands|Let go|Shuffle|Leave the class|Look around first|Done|Tree hug|Photo & heart|Fireworks hug|Make a wish|Photo under|Selfie|Twirl|High five|Forehead|Feed each|Carousel wave|Look at the tower|")
    # Bags together: pickup is the partner walking back to them, then an
    # instant attach within reach — never a puppet walk, never stranded by
    # the gated runSeq (watch interval used to clear itself on the refusal).
    html = replace(
        html, "pickBagsUp together is partner-return attach",
        "function pickBagsUp() {\n  if (!ACT.bagsDown) return;",
        "function pickBagsUp() {\n  if (!ACT.bagsDown) return;\n"
        "  if (window.__MP_PEER) {   // together: partner stands by the bags, then they are in hand — no puppet walk\n"
        "    if (Math.hypot(FR.x - ACT.bagsDown[0], FR.z - ACT.bagsDown[1]) < 2.2 && Math.abs((ACT.bagsDown[2] ?? FR.y) - FR.y) < 2) {   // partner floor, not player: they are at the bags\n"
        "      ACT.bagsAside = false; attachAllBags(); say2('Got them · 拿好了'); refreshAct(); }\n"
        "    else say2('Stand by the bags first · 先站到袋子旁邊'); return; }")
    html = replace(
        html, "watchBagsPickup together waits for partner return",
        "        Math.hypot(FR.x - ACT.bagsDown[0], FR.z - ACT.bagsDown[1]) < 6 &&\n"
        "        Math.abs((ACT.bagsDown[2] ?? Y) - (FR.y ?? Y)) < 2.2) {   // other floor: keep watching, never consume the watcher on a floor refusal\n"
        "      clearInterval(ACT.bagsWatch); ACT.bagsWatch = null; pickBagsUp(); }",
        "        Math.hypot(FR.x - ACT.bagsDown[0], FR.z - ACT.bagsDown[1]) < (window.__MP_PEER ? 2.2 : 6) &&   // together: only once the partner is back at the bags (attach is instant there)\n"
        "        Math.abs((ACT.bagsDown[2] ?? Y) - (FR.y ?? Y)) < 2.2) {   // other floor: keep watching, never consume the watcher on a floor refusal\n"
        "      clearInterval(ACT.bagsWatch); ACT.bagsWatch = null; pickBagsUp(); }")
    html = replace(
        html, "set bags down together is instant",
        "  if (!locked && frkBagSide() && !inAuditorium() && !(P.x > -44 && P.x < -29 && ((P.z > -82.5 && P.z < -79.9) || (P.z > -69.1 && P.z < -66.5)))) btns.push({ id: 'bagsdown', prio: 4, tray: true, label: '🛍️ Set the bags down', fn: () =>",
        "  if (!locked && frkBagSide() && !inAuditorium() && !(P.x > -44 && P.x < -29 && ((P.z > -82.5 && P.z < -79.9) || (P.z > -69.1 && P.z < -66.5)))) btns.push({ id: 'bagsdown', prio: 4, tray: true, label: '🛍️ Set the bags down', fn: () => window.__MP_PEER\n"
        "    ? (setBagsDown(), ACT.bagsAside = false, say2('Bags down here · 先放這裡'), refreshAct())   // together: down beside the partner, no puppet proc\n"
        "    :")
    html = replace(
        html, "scene hooks for glue",
        "window.__people = { CREW, FR, PEOPLE }; window.__peopleTick = peopleTick;",
        """window.__people = { CREW, FR, PEOPLE }; window.__peopleTick = peopleTick;
window.__mpScene = { P, FR, PEOPLE, ACT, SPOTS2, spots: SPOTS2, cancelSeq, setSkip, setState, heroesIdle, toggleHandhold, get Y() { return vy; }, get face() { return face; }, get memLock() { return memLock; },
  get lean() { return PV.lean; }, say: say2,
  forceRefresh() { actShown = ''; refreshAct(); },
  bagsAsideNow() { if (frkBagsOnly()) { setBagsDown(); ACT.bagsAside = true; watchBagsPickup(); } },   // bags beside the companion for a handhold; watch defers through the hold, partner-return attach together
  bagsCarryNow() { if (frkBagsOnly()) ACT.bagsCarry = true; },   // shared beat: runSeq splices the aside after the walk to the mark
  bagsCarryOff() { ACT.bagsCarry = false; },
  keepsakeHands() { return [...ACT.held.entries()].every(([q, h]) =>
      (h.person !== PEOPLE.sydney && h.person !== PEOPLE.frank) || isPocketable(q) || BAG_PROPS().includes(q)); },   // every occupied hero hand is pocketable or a bag: pocketNow + bagsAsideNow free all four
  pocketNow() { let n = 0; for (const [prop, h] of [...ACT.held])   // together-mode keepsake exit: pocket instantly, said out loud (pocketDo caption); solo uses the reach sequence
      if ((h.person === PEOPLE.sydney || h.person === PEOPLE.frank) && isPocketable(prop)) {
        pocketDo(prop, h.person === PEOPLE.frank ? 'frank' : 'sydney'); n++; }
    return n; },
  gesture(who, name) { const p = who === 'remote' ? PEOPLE.frank : PEOPLE.sydney;
    if (memLock || ACT.lock || ACT.state || ACT.handhold) return false;   // no emote through a veil / held prop / seated state / held hand (queue retries, then drops)
    if (!p || p.busy > 0 || !p.acts[name]) return false; p.gesture(name); return p.busy > 0; },
  setHandhold(on) { if (ACT.handhold !== on) { ACT.handhold = on; FR.hhFar = false; FR.hhFarT = 0;
      if (!on && ACT.bagsAside && ACT.bagsDown) watchBagsPickup();   // bags aside for the hold come back, every off-path
      const me = window.__MP_ROLE, them = me === 'frank' ? 'sydney' : 'frank';
      if (PEOPLE.sydney) PEOPLE.sydney.emote(on ? 'handhold_' + me : 'idle', true);
      if (PEOPLE.frank) PEOPLE.frank.emote(on ? 'handhold_' + them : 'idle', true);
      say2(on ? 'Hand in hand · 牽手' : 'Let go · 放手'); }
    actShown = ''; refreshAct(); } };""")
    html = replace(
        html, "seqctl cancel/skip broadcast together",
        "seqCancelEl.onclick = () => { SFX.ui(); cancelSeq(); }; }",
        "seqCancelEl.onclick = () => { SFX.ui(); if (cancelSeq() && window.__mpSeqControl) window.__mpSeqControl('cancel'); }; }")   # broadcast only a cancel that actually took (noCancel/checkpoint-in-flight refuses stay local)
    html = replace(
        html, "seqctl skip broadcast together",
        "seqSkipEl.onclick = () => { SFX.ui(); setSkip(!ACT.skip); }; }",
        "seqSkipEl.onclick = () => { SFX.ui(); const on = !ACT.skip; setSkip(on);"
        " if (window.__mpSeqControl && !!ACT.skip === on) window.__mpSeqControl('skip', on); }; }")   # skip AND unskip broadcast, only when the toggle took
    html = replace(html, "ticket put-back hidden together (dead button)",
                   "  if (!locked && ticketPlace() && typeof DYN !== 'undefined' && DYN.ticket && DYN.ticket.userData.pocketed &&",
                   "  if (!locked && ticketPlace() && !window.__MP_PEER && typeof DYN !== 'undefined' && DYN.ticket && DYN.ticket.userData.pocketed &&")
    html = replace(html, "throw-away own walk together",
                   "      ...(support(fx, fz, b.y) !== null ? { frk: [[fx, fz, b.y]], frkFace: faceBin } : {}) }));",
                   "      ...(!window.__MP_PEER && support(fx, fz, b.y) !== null ? { frk: [[fx, fz, b.y]], frkFace: faceBin } : {}) }));"
                   "   // together: she bins her own trash alone, partner is never puppet-walked to the bin")
    html = replace(html, "throw-away Frank floor gate solo only",
                   "  if (Math.abs((FR.y ?? Y) - Y) > 2.2) { say2('等 Frank 過來 · Wait for Frank'); return false; }\n"
                   "  const steps = [], bagsFirst =",
                   "  if (!window.__MP_PEER && Math.abs((FR.y ?? Y) - Y) > 2.2) { say2('等 Frank 過來 · Wait for Frank'); return false; }\n"
                   "  const steps = [], bagsFirst =")
    html = replace(html, "local drink/eat bag-exempt together",
                   "const bagExempt = /Throw away|",
                   "const bagExempt = /Drink|Eat|Frank sips|Throw away|")   # own Drink/Eat needs no Frank hands: never route it through the gated bags-aside sequence together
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
