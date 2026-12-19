// Christmas Town multiplayer client — drop-in overlay module.
// Single-player street is untouched: this file only activates when loaded
// explicitly (separate /multiplayer/ route) and exposes window.ChristmasMP.
//
// Usage:
//   <script src="mp.js"></script>
//   ChristmasMP.init({ server: 'wss://christmas-town.<subdomain>.workers.dev' });
//   // per frame (throttled internally to 15 Hz):
//   ChristmasMP.sendState({ x, y, z, ry, speed, state: 'walk'|'run'|'idle' });
//   ChristmasMP.sendEmote('wave'); ChristmasMP.setHandhold(true);
//   ChristmasMP.onRemote = (remote) => { /* interpolated {x,y,z,ry,speed,state,role} */ };
//   ChristmasMP.onEvent  = (ev) => { /* {t:'emote'|'handhold'|'peer-join'|'peer-leave', ...} */ };
//
// URL params: ?room=CODE&role=frank|sydney&mock=1&mp=ws://localhost:8787
// mock=1 uses BroadcastChannel (two tabs on one device, no server).
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)),
    (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

  const MP = {
    role: params.get('role') === 'frank' ? 'frank' : 'sydney',
    room: (params.get('room') || rand(6)).toLowerCase(),
    connected: false, peerPresent: false,
    onRemote: null, onEvent: null, onStatus: null,
    _ws: null, _bc: null, _lastSend: 0, _remote: null, _target: null,
    _backoff: 500, _closed: false, _server: null,
  };

  MP.link = function () {
    const u = new URL(location.href);
    u.searchParams.set('room', MP.room);
    u.searchParams.set('role', MP.role === 'frank' ? 'sydney' : 'frank');
    u.searchParams.delete('mock');
    return u.toString();
  };

  function status(s) { MP.connected = s === 'connected'; if (MP.onStatus) MP.onStatus(s, MP); }
  function emit(ev) { if (MP.onEvent) MP.onEvent(ev); }

  function handle(msg) {
    if (!msg) return;
    if (msg.t === 'state-request') { // partner just joined: resend state now, companion swaps immediately
      if (MP._lastState) { MP._lastSend = 0; MP.sendState(MP._lastState); }
      return;
    }
    if (msg.t !== 'welcome' && msg.role === MP.role) return; // welcome carries OUR role — was dropped here, delaying join sync
    if (msg.t === 'welcome') {
      MP.role = msg.role || MP.role;
      (msg.peers || []).forEach((p) => { MP.peerPresent = true; MP._target = p; });
      status('connected'); emit({ t: 'welcome', role: MP.role, room: MP.room });
    } else if (msg.t === 'state') {
      const first = !MP.peerPresent;
      MP.peerPresent = true; MP._target = msg; MP._lastRemoteAt = performance.now();
      if (first) { status('connected'); emit({ t: 'peer-join', role: msg.role }); }
    } else if (msg.t === 'peer-join') {
      MP.peerPresent = true; status('connected'); emit(msg);
      if (MP._lastState) { MP._lastSend = 0; MP.sendState(MP._lastState); }
    } else if (msg.t === 'peer-leave') {
      MP.peerPresent = false; MP._target = null; MP._remote = null; status('connected'); emit(msg);
    } else if (msg.t === 'emote' || msg.t === 'handhold' || msg.t === 'error') {
      emit(msg);
    }
  }

  function sendRaw(obj) {
    const s = JSON.stringify(obj);
    if (MP._ws && MP._ws.readyState === 1) MP._ws.send(s);
    else if (MP._bc) MP._bc.postMessage(s);
  }

  MP.sendState = function (st) {
    MP._lastState = st;
    const now = performance.now();
    if (now - MP._lastSend < 66) return; // 15 Hz
    MP._lastSend = now;
    sendRaw({ t: 'state', role: MP.role, ts: Date.now(), ...st });
  };
  MP.sendEmote = (name) => sendRaw({ t: 'emote', role: MP.role, name });
  MP.setHandhold = (on) => sendRaw({ t: 'handhold', role: MP.role, on: !!on });

  // Interpolation tick: call from render loop, or it self-runs via rAF.
  MP.tick = function (dt) {
    if (!MP._target || !MP.onRemote) return;
    const t = MP._target;
    if (!MP._remote) MP._remote = { ...t };
    const r = MP._remote, k = Math.min(1, dt * 10);
    for (const a of ['x', 'y', 'z']) if (typeof t[a] === 'number') r[a] += (t[a] - r[a]) * k;
    if (typeof t.ry === 'number') {
      let d = t.ry - (r.ry || 0);
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      r.ry = (r.ry || 0) + d * k;
    }
    r.speed = t.speed; r.state = t.state; r.role = t.role; r.ts = t.ts;
    MP.onRemote(r);
  };

  function connectWs(url) {
    status('connecting');
    const ws = new WebSocket(url);
    MP._ws = ws;
    ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch (_) {} };
    ws.onclose = () => {
      if (MP._closed) return;
      status('reconnecting');
      setTimeout(() => connectWs(url), MP._backoff);
      MP._backoff = Math.min(8000, MP._backoff * 2);
    };
    ws.onerror = () => { try { ws.close(); } catch (_) {} };
    ws.onopen = () => { MP._backoff = 500; };
  }

  MP.init = function (opts = {}) {
    MP._server = opts.server || params.get('mp') || null;
    if (params.get('mock') === '1' || !MP._server) {
      // Mock relay: same protocol over BroadcastChannel (two tabs).
      MP._bc = new BroadcastChannel('christmas-mp-' + MP.room);
      MP._bc.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch (_) {} };
      status('connected');
      sendRaw({ t: 'peer-join', role: MP.role });
      addEventListener('beforeunload', () => sendRaw({ t: 'peer-leave', role: MP.role }));
    } else {
      const base = MP._server.replace(/\/$/, '');
      const isParty = base.includes('partykit.dev') || base.includes('workers.dev');
      const url = isParty
        ? `${base}/parties/main/${MP.room}?role=${MP.role}`
        : `${base}/?room=${MP.room}&role=${MP.role}`;
      connectWs(url);
    }
    // Self-running interpolation if host doesn't call tick().
    let last = performance.now();
    (function loop(now) {
      MP.tick(Math.min(0.1, (now - last) / 1000)); last = now;
      if (!MP._closed) requestAnimationFrame(loop);
    })(last);
    MP._ui();
    return MP;
  };

  MP._ui = function () {
    if (document.getElementById('mp-pill')) return;
    const el = document.createElement('div');
    el.id = 'mp-pill';
    el.style.cssText = 'position:fixed;top:calc(10px + env(safe-area-inset-top));left:50%;' +
      'transform:translateX(-50%);z-index:9999;display:flex;gap:8px;align-items:center;' +
      'padding:8px 14px;border-radius:999px;background:rgba(30,20,40,.55);color:#fff;' +
      'font:600 13px system-ui;backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.25)';
    el.innerHTML = `<span id="mp-dot">●</span><span id="mp-label">Together · ${MP.room}</span>` +
      '<button id="mp-copy" style="border:0;border-radius:999px;padding:5px 12px;' +
      'background:#c0392b;color:#fff;font:600 13px system-ui;cursor:pointer">Copy invite link</button>';
    document.body.appendChild(el);
    const prev = MP.onStatus;
    MP.onStatus = (s, mp) => {
      document.getElementById('mp-dot').style.color = s === 'connected' ? '#7ee787' : '#ffb86b';
      document.getElementById('mp-label').textContent =
        `Together · ${mp.room} · you are ${mp.role}${mp.peerPresent ? ' · partner here' : ' · waiting…'}`;
      if (prev) prev(s, mp);
    };
    document.getElementById('mp-copy').onclick = async (e) => {
      try { await navigator.clipboard.writeText(MP.link()); e.target.textContent = 'Copied!'; }
      catch (_) { prompt('Invite link', MP.link()); }
      setTimeout(() => { e.target.textContent = 'Copy invite link'; }, 2000);
    };
  };

  window.ChristmasMP = MP;
})();
