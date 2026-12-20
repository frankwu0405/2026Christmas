// Two-client protocol test for multiplayer/mp.js — no server, no browser.
//   node multiplayer/test_mp.mjs
// A fake relay mirrors worker/server.ts semantics (role flip when taken,
// room-full error, welcome peer snapshot, state-request, server-stamped
// role) so join/reconnect/terminal paths are exercised, plus mock mode
// over a fake BroadcastChannel. This does NOT replace the two-phone test:
// real relay, real Safari backgrounding and real latency still need phones.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('./mp.js', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log((cond ? 'ok   ' : 'FAIL ') + label); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- fake relay (mirrors worker/server.ts) ----
const rooms = new Map();
function relayJoin(ws, room, want) {
  const conns = rooms.get(room) || [];
  rooms.set(room, conns);
  ws.conn = { ws, role: null, last: null, connectedAt: Date.now(), savedAt: 0 };
  setTimeout(() => {
    if (want) { // mirror worker: evict stale same-role ghost before any role flip
      const stale = conns.find((c) => c.role === want &&
        Date.now() - (c.savedAt || c.connectedAt || 0) > 8000);
      if (stale) {
        conns.splice(conns.indexOf(stale), 1);
        stale.ws.serverClose(); // evicted: no peer-leave broadcast
      }
    }
    const taken = new Set(conns.map((c) => c.role));
    const role = want && !taken.has(want) ? want
      : !taken.has('sydney') ? 'sydney' : !taken.has('frank') ? 'frank' : null;
    ws.conn.role = role;
    if (!role) { ws.deliver({ t: 'error', code: 'room-full' }); ws.serverClose(); return; }
    const peers = conns.filter((c) => c.role !== role && c.last).map((c) => c.last);
    conns.push(ws.conn);
    ws.readyState = 1;
    ws.deliver({ t: 'welcome', role, room, peers, srv: 'act3' });
    for (const c of conns) if (c !== ws.conn) { c.ws.deliver({ t: 'peer-join', role }); c.ws.deliver({ t: 'state-request' }); }
  }, 0);
}
function relayMessage(ws, raw) {
  const msg = JSON.parse(raw);
  if (!['state', 'emote', 'handhold', 'midnight', 'ping', 'act'].includes(msg.t)) return; // mirror worker whitelist
  if (msg.t === 'act') { // mirror worker act validation + reconstruction
    const phases = ['propose','ack','refuse','start','cancel','skip','unskip','end','clear'];
    const reasons = ['busy','far','hands','state','unknown','timeout'];
    if (!phases.includes(msg.phase) || !/^[a-z0-9-]{1,40}$/.test(msg.id || '') ||
        !/^[a-z0-9]{4,16}$/.test(msg.nonce || '') || raw.length > 512) return;
    const clean = { t: 'act', phase: msg.phase, id: msg.id, nonce: msg.nonce };
    if (reasons.includes(msg.reason)) clean.reason = msg.reason;
    Object.assign(msg, clean); for (const k of Object.keys(msg)) if (!(k in clean) && k !== 'role') delete msg[k];
  }
  const conns = [...rooms.values()].find((cs) => cs.includes(ws.conn)) || [];
  msg.role = ws.conn.role; // server-authoritative
  if (msg.t === 'state') { msg.speed = Math.min(5, Math.max(0, msg.speed));
    msg.ry = Math.atan2(Math.sin(msg.ry), Math.cos(msg.ry));
    if (!Number.isInteger(msg.seq) || msg.seq < 0 || msg.seq > 2147483647) msg.seq = null;
    ws.conn.last = msg; ws.conn.savedAt = Date.now(); } // mirror worker clamps
  for (const c of conns) if (c !== ws.conn) c.ws.deliver(msg);
}
function relayLeave(ws) {
  for (const [room, conns] of rooms) {
    const i = conns.indexOf(ws.conn);
    if (i >= 0) {
      conns.splice(i, 1);
      for (const c of conns) c.ws.deliver({ t: 'peer-leave', role: ws.conn.role });
    }
  }
}

// ---- fake BroadcastChannel ----
const bcRegistry = new Map();
class FakeBC {
  constructor(name) {
    this.name = name;
    (bcRegistry.get(name) || bcRegistry.set(name, new Set()).get(name)).add(this);
  }
  postMessage(s) {
    for (const peer of bcRegistry.get(this.name)) {
      if (peer !== this && peer.onmessage) setTimeout(() => peer.onmessage({ data: s }), 0);
    }
  }
  close() { bcRegistry.get(this.name)?.delete(this); }
}

let wsCount = 0;
function makeClient({ role = 'sydney', room = 'test1', build = 'buildA', extra = '' } = {}) {
  const clock = { now: 1000 };
  const docListeners = {}; const winListeners = {};
  class FakeWS {
    constructor(url) {
      wsCount++;
      this.url = url; this.readyState = 0; this.bufferedAmount = 0;
      const u = new URL(url);
      relayJoin(this, decodeURIComponent(u.pathname.split('/').pop()), u.searchParams.get('role'));
    }
    deliver(obj) { if (this.onmessage) this.onmessage({ data: JSON.stringify(obj) }); }
    send(s) { relayMessage(this, s); }
    close() { if (this.readyState === 3) return; this.readyState = 3; relayLeave(this); setTimeout(() => this.onclose && this.onclose(), 0); }
    serverClose() { this.readyState = 3; setTimeout(() => this.onclose && this.onclose(), 0); }
  }
  const sandbox = {
    console, URL, URLSearchParams, setTimeout, clearTimeout,
    crypto: globalThis.crypto,
    performance: { now: () => clock.now },
    navigator: { onLine: true },
    location: {
      search: `?room=${encodeURIComponent(room)}&role=${role}${extra}`,
      href: `https://example.com/multiplayer/?room=${encodeURIComponent(room)}&role=${role}${extra}`,
      hostname: 'example.com',
    },
    document: { hidden: false, addEventListener: (t, f) => { docListeners[t] = f; } },
    addEventListener: (t, f) => { winListeners[t] = f; },
    BroadcastChannel: FakeBC,
    WebSocket: FakeWS,
    __MP_BUILD: build,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  const MP = sandbox.ChristmasMP;
  const events = [], remotes = [], statuses = [];
  MP.init({ server: 'wss://christmas-town.example.workers.dev' });
  MP.onEvent = (e) => events.push(e);
  MP.onRemote = (r) => remotes.push({ ...r });
  MP.onStatus = (s) => statuses.push(s);
  return { MP, events, remotes, statuses, clock, sandbox, docListeners, winListeners,
           tick: (dt = 1 / 60) => { clock.now += dt * 1000; MP.tick(dt); } };
}
const state = (x, z, speed = 0) => ({ x, y: 0.2, z, ry: Math.PI, speed, state: speed > 2 ? 'run' : speed > .14 ? 'walk' : 'idle', lean: 0 });

// 1. join + state + interpolation + emote + handhold
{
  const a = makeClient({ role: 'frank', room: 'join1' });
  const b = makeClient({ role: 'sydney', room: 'join1' });
  await sleep(10);
  a.MP.sendState(state(-0.8, 26.6), true);
  b.MP.sendState(state(0.8, 26.6), true);
  await sleep(10);
  ok(a.MP.peerPresent && b.MP.peerPresent, 'both see partner after join + state');
  for (let i = 0; i < 20; i++) { a.tick(); b.tick(); }
  const r = a.remotes.at(-1);
  ok(r && Math.abs(r.x - 0.8) < 0.05 && Math.abs(r.z - 26.6) < 0.05, 'interpolated remote at partner spawn');
  b.MP.sendEmote('wave'); b.MP.setHandhold(true);
  await sleep(10);
  ok(a.events.some((e) => e.t === 'emote' && e.name === 'wave'), 'emote relayed');
  ok(a.events.some((e) => e.t === 'handhold' && e.on === true), 'handhold relayed');
  // teleport snap, no glide
  b.clock.now += 100; b.MP.sendState(state(0.8, 10), true);
  await sleep(5);
  a.tick(); a.tick();
  ok(Math.abs(a.remotes.at(-1).z - 10) < 0.1, 'teleport snaps instead of gliding');
  // validation: NaN/string coords and same-role spoof dropped
  const before = a.MP.invalid, lastRemote = a.remotes.at(-1);
  a.MP._ws.deliver({ t: 'state', role: 'sydney', x: 'x', y: 0, z: 0, ry: 0, speed: 0 });
  a.MP._ws.deliver({ t: 'state', role: 'frank', x: 5, y: 0, z: 5, ry: 0, speed: 0 });
  a.MP._ws.deliver({ t: 'emote', role: 'sydney', name: '<script>' });
  a.tick();
  ok(a.MP.invalid >= before + 3 && Math.abs(a.remotes.at(-1).z - lastRemote.z) < 0.1,
     'invalid/spoofed peer messages dropped, companion unmoved');
  // stale seq replay dropped
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: 1, x: 9, y: 0.2, z: 9, ry: 0, speed: 0 });
  a.tick();
  ok(Math.abs(a.remotes.at(-1).x - 9) > 1, 'stale seq replay dropped');
  // bufferedAmount: stale states are skipped, not queued
  const bRemotes = b.remotes.length;
  a.MP._ws.bufferedAmount = 99999;
  a.MP.sendState(state(3, 3, 1), true);
  await sleep(5);
  a.MP._ws.bufferedAmount = 0;
  ok(b.remotes.length === bRemotes, 'state skipped while socket buffer is backed up');
  // stale timeout: partner silent > 4 s
  a.clock.now += 5000; a.tick();
  ok(!a.MP.peerPresent && a.events.some((e) => e.t === 'peer-stale'), 'peer-stale after 4 s silence');
  a.MP.close(); b.MP.close();
}

// 2. same-role join -> role-mismatch (relay flips), room-full -> terminal, no reconnect loop
{
  const a = makeClient({ role: 'frank', room: 'flip1' });
  await sleep(10);
  const b = makeClient({ role: 'frank', room: 'flip1' });
  await sleep(10);
  ok(b.events.some((e) => e.t === 'role-mismatch' && e.role === 'sydney'),
     'same-role join emits role-mismatch with free role (glue reloads)');
  const f1 = makeClient({ role: 'frank', room: 'full1' });
  const f2 = makeClient({ role: 'sydney', room: 'full1' });
  await sleep(10);
  const c = makeClient({ role: 'frank', room: 'full1' });
  await sleep(10);
  ok(c.MP.terminal !== 'room-full', 'room-full retries first (own ghost socket may still hold the seat)');
  for (let i = 0; i < 40 && c.MP.terminal !== 'room-full'; i++) await sleep(250);
  ok(c.MP.terminal === 'room-full', 'third joiner gets terminal room-full after bounded retries');
  const n = wsCount;
  await sleep(700);
  ok(wsCount === n, 'terminal error does not reconnect-loop');
  a.MP.close(); b.MP.close(); c.MP.close(); f1.MP.close(); f2.MP.close();
}

// 3. welcome reset: partner leaves while we are backgrounded/suspended
{
  const a = makeClient({ role: 'frank', room: 'reset1' });
  const b = makeClient({ role: 'sydney', room: 'reset1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  ok(a.MP.peerPresent, 'reset test: partner present before backgrounding');
  a.sandbox.document.hidden = true; a.docListeners.visibilitychange();
  await sleep(10);
  b.MP.close(); // partner leaves while A is suspended (missed peer-leave)
  await sleep(10);
  a.sandbox.document.hidden = false; a.docListeners.visibilitychange();
  await sleep(20);
  ok(!a.MP.peerPresent, 'welcome with no peers clears stale partner');
  a.MP.close();
}

// 4. room sanitisation, invite link whitelist, build mismatch
{
  const a = makeClient({ role: 'frank', room: '<img src=x onerror=1>', extra: '&mp=ws://localhost:8787&mock=0&fps' });
  await sleep(10);
  ok(/^[a-z0-9-]{1,16}$/.test(a.MP.room), `room sanitised (${a.MP.room})`);
  const link = new URL(a.MP.link());
  ok([...link.searchParams.keys()].sort().join(',') === 'role,room,v' &&
     link.searchParams.get('role') === 'sydney', 'invite link whitelists room/role/v, flips role');
  ok(!a.MP._ws.url.includes('localhost'), '?mp= override ignored off localhost');
  a.MP.close();
  const x = makeClient({ role: 'frank', room: 'build1', build: 'buildA' });
  const y = makeClient({ role: 'sydney', room: 'build1', build: 'oldBuild' });
  await sleep(10);
  y.MP.sendState(state(0, 20), true);
  await sleep(10);
  ok(x.events.some((e) => e.t === 'build-mismatch' && e.build === 'oldBuild'), 'build mismatch warned');
  x.MP.close(); y.MP.close();
}

// 5. mock mode over BroadcastChannel
{
  const a = makeClient({ role: 'frank', room: 'mock1', extra: '&mock=1' });
  const b = makeClient({ role: 'sydney', room: 'mock1', extra: '&mock=1' });
  await sleep(30);
  a.MP.sendState(state(-0.8, 26.6), true);
  b.MP.sendState(state(0.8, 26.6), true);
  await sleep(30);
  ok(a.MP.peerPresent && b.MP.peerPresent, 'mock mode: both tabs see partner');
  b.MP.sendEmote('heart');
  await sleep(20);
  ok(a.events.some((e) => e.t === 'emote' && e.name === 'heart'), 'mock mode: emote relayed');
  a.MP.close(); b.MP.close();
}

// 6. midnight sync relay + spam guard
{
  const a = makeClient({ role: 'frank', room: 'mid1' });
  const b = makeClient({ role: 'sydney', room: 'mid1' });
  await sleep(10);
  a.MP.sendMidnight(); a.MP.sendMidnight();
  await sleep(10);
  ok(b.events.filter((e) => e.t === 'midnight').length === 1,
     'midnight relayed once (spam guard drops the duplicate)');
  ok(!a.events.some((e) => e.t === 'midnight'), 'midnight not echoed to sender');
  a.MP.close(); b.MP.close();
}

// 7. guard flips + pending handhold: a machine-fast refusal/let-go flip and
// a wave->heart are real events, not spam; a let-go while disconnected
// flushes on welcome instead of leaving the partner holding one-sided.
{
  const a = makeClient({ role: 'frank', room: 'flipguard1' });
  const b = makeClient({ role: 'sydney', room: 'flipguard1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  b.MP.setHandhold(true); b.MP.setHandhold(false); // refusal-speed flip, same tick
  b.MP.sendEmote('wave'); b.MP.sendEmote('heart');
  await sleep(10);
  ok(a.events.filter((e) => e.t === 'handhold').map((e) => e.on).join(',') === 'true,false',
     'handhold flip within spam window relayed both ways');
  ok(a.events.filter((e) => e.t === 'emote').map((e) => e.name).join(',') === 'wave,heart',
     'different emote within spam window relayed');
  b.MP.sendEmote('heart'); // same-name duplicate still guarded
  await sleep(10);
  ok(a.events.filter((e) => e.t === 'emote').length === 2,
     'same emote duplicate still dropped');
  const falseBefore = b.events.filter((e) => e.t === 'handhold' && e.on === false).length;
  a.MP._ws.readyState = 0; // socket down: let-go must queue, not vanish
  a.MP.setHandhold(false);
  await sleep(10);
  ok(b.events.filter((e) => e.t === 'handhold' && e.on === false).length === falseBefore,
     'pending handhold held while socket down');
  a.MP._ws.readyState = 1;
  a.MP._ws.deliver({ t: 'welcome', role: 'frank', peers: [] });
  await sleep(10);
  ok(b.events.filter((e) => e.t === 'handhold' && e.on === false).length === falseBefore + 1,
     'pending handhold flushed on welcome');
  a.MP.close(); b.MP.close();
}

// 8. shared-interaction act channel: propose/ack/start, dedupe, validation,
// terminal cancel queued while down and flushed on welcome.
{
  const a = makeClient({ role: 'frank', room: 'act1' });
  const b = makeClient({ role: 'sydney', room: 'act1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  a.MP.sendAct('propose', 'tree-hug', 'nonce123');
  a.MP.sendAct('propose', 'tree-hug', 'nonce123'); // exact duplicate
  await sleep(10);
  ok(b.events.filter((e) => e.t === 'act' && e.phase === 'propose').length === 1,
     'act propose relayed once (exact duplicate dropped)');
  b.MP.sendAct('ack', 'tree-hug', 'nonce123');
  a.MP.sendAct('start', 'tree-hug', 'nonce123');
  await sleep(10);
  ok(a.events.some((e) => e.t === 'act' && e.phase === 'ack'), 'act ack relayed');
  ok(b.events.some((e) => e.t === 'act' && e.phase === 'start'), 'act start relayed (phase flip not spam-dropped)');
  const before = a.MP.invalid;
  a.MP.sendAct('propose', '<script>', 'nonce999');
  a.MP._ws.deliver({ t: 'act', role: 'frank', phase: 'explode', id: 'tree-hug', nonce: 'nonce999' });
  a.MP._ws.deliver({ t: 'act', role: 'frank', phase: 'start', id: 'tree-hug', nonce: 'nonce999' });
  await sleep(10);
  ok(b.events.filter((e) => e.t === 'act').length === 2 && a.MP.invalid >= before + 2,
     'invalid act phase/id/own-role dropped');
  ok(a.MP.sendAct('bogus', 'tree-hug', 'nonce123') === false, 'sendAct refuses unknown phase locally');
  // state carries act key for missed-start reconciliation
  a.MP.sendState({ ...state(0, 20), act: 'tree-hug' }, true);
  await sleep(10);
  for (let i = 0; i < 20; i++) b.tick();
  ok(b.remotes.at(-1) && b.remotes.at(-1).act === 'tree-hug', 'state act key relayed for reconciliation');
  // terminal cancel while socket down queues and flushes on welcome
  a.MP._ws.readyState = 0;
  a.MP.sendAct('cancel', 'tree-hug', 'nonce123');
  await sleep(10);
  ok(!b.events.some((e) => e.t === 'act' && e.phase === 'cancel'), 'act cancel held while socket down');
  a.MP._ws.readyState = 1;
  a.MP._ws.deliver({ t: 'welcome', role: 'frank',
    peers: [{ role: 'sydney', x: 1, y: 0.2, z: 20, ry: 3, speed: 0 }] });
  await sleep(10);
  ok(b.events.some((e) => e.t === 'act' && e.phase === 'cancel'),
     'fresh act cancel flushed on welcome with partner present');
  a.MP.close(); b.MP.close();
}

// 9. round14: unskip relay, actNonce in state, stale queued clear expiry,
// queued terminal dropped when welcome has no partner.
{
  const a = makeClient({ role: 'frank', room: 'act2' });
  const b = makeClient({ role: 'sydney', room: 'act2' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  a.MP.sendAct('skip', 'tree-hug', 'nonce123');
  a.MP.sendAct('unskip', 'tree-hug', 'nonce123');
  await sleep(10);
  ok(b.events.filter((e) => e.t === 'act').map((e) => e.phase).join(',') === 'skip,unskip',
     'skip and unskip both relayed (partner does not stay at 6x)');
  a.MP.sendState({ ...state(0, 20), act: 'tree-hug', actNonce: 'nonce123' }, true);
  await sleep(10);
  for (let i = 0; i < 20; i++) b.tick();
  ok(b.remotes.at(-1) && b.remotes.at(-1).actNonce === 'nonce123',
     'state actNonce relayed for reconciliation with the real nonce');
  // stale queued clear (>10 s) must not land on a later hug
  a.MP._ws.readyState = 0;
  a.MP.sendAct('clear', 'tree-hug', 'stale123');
  a.clock.now += 11000;
  a.MP._ws.readyState = 1;
  a.MP._ws.deliver({ t: 'welcome', role: 'frank',
    peers: [{ role: 'sydney', x: 1, y: 0.2, z: 20, ry: 3, speed: 0 }] });
  await sleep(10);
  ok(!b.events.some((e) => e.t === 'act' && e.phase === 'clear'),
     'stale queued clear expired, not flushed on welcome');
  // fresh queued clear with no partner on welcome: KEPT (round17) — we may
  // reconnect seconds before the partner rejoins; age expiry above still
  // stops a stale clear landing on a later hug, peer-leave clears it too
  a.MP._ws.readyState = 0;
  a.MP.sendAct('clear', 'tree-hug', 'fresh123');
  a.MP._ws.readyState = 1;
  a.MP._ws.deliver({ t: 'welcome', role: 'frank', peers: [] });
  await sleep(10);
  ok(!b.events.some((e) => e.t === 'act' && e.phase === 'clear') && !!a.MP._pendingAct,
     'queued clear kept (not sent, not dropped) when welcome has no partner');
  a.MP.close(); b.MP.close();
}

// 10. round15: ghost eviction, srv-old warning, pending-handhold expiry.
{
  const a = makeClient({ role: 'frank', room: 'ghost1' });
  const b = makeClient({ role: 'sydney', room: 'ghost1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  ok(a.MP.srv === 'act3' && !a.events.some((e) => e.t === 'srv-old'),
     'welcome srv act3 recorded, no relay warning');
  // Sydney backgrounds: socket close lags, no fresh state for >8 s.
  const ghost = rooms.get('ghost1').find((c) => c.role === 'sydney');
  ghost.savedAt = Date.now() - 9000;
  const b2 = makeClient({ role: 'sydney', room: 'ghost1' });
  await sleep(30);
  ok(b2.MP.role === 'sydney' && !b2.MP.terminal && b2.MP.peerPresent,
     'returning Sydney evicts her stale ghost seat instead of terminal room-full');
  ok(a.MP.peerPresent, 'partner still present after ghost eviction (no peer-leave kick)');
  // old relay: srv act1 warns but play continues
  a.MP._ws.deliver({ t: 'welcome', role: 'frank', peers: [], srv: 'act1' });
  await sleep(10);
  ok(a.events.some((e) => e.t === 'srv-old' && e.srv === 'act1'),
     'pre-act3 relay emits srv-old warning');
  a.MP.close(); b.MP.close(); b2.MP.close();
}
{
  const a = makeClient({ role: 'frank', room: 'pendhold1' });
  const b = makeClient({ role: 'sydney', room: 'pendhold1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  const peer = [{ role: 'sydney', x: 1, y: 0.2, z: 20, ry: 3, speed: 0 }];
  a.MP._ws.readyState = 0;
  a.MP.setHandhold(true); // grab queued while down
  a.clock.now += 6000;    // stale by welcome time
  a.MP._ws.readyState = 1;
  a.MP._ws.deliver({ t: 'welcome', role: 'frank', peers: peer, srv: 'act3' });
  await sleep(10);
  ok(!b.events.some((e) => e.t === 'handhold' && e.on === true),
     'stale queued handhold grab expired, not flushed on later welcome');
  a.MP._ws.readyState = 0;
  a.MP.setHandhold(false); // let-go queued while down
  a.clock.now += 60000;
  a.MP._ws.readyState = 1;
  a.MP._ws.deliver({ t: 'welcome', role: 'frank', peers: peer, srv: 'act3' });
  await sleep(10);
  ok(b.events.some((e) => e.t === 'handhold' && e.on === false),
     'queued let-go still converges however old');
  a.MP.close(); b.MP.close();
}

// 11. round16: bfcache pagehide/pageshow suspend+resume, terminal queued
// while partner absent flushes on their return, evicted ghost cannot relay.
{
  const a = makeClient({ role: 'frank', room: 'bfcache1' });
  const b = makeClient({ role: 'sydney', room: 'bfcache1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  a.winListeners.pagehide(); // frozen into bfcache: clean close, partner told
  await sleep(10);
  ok(a.statuses.includes('suspended') && !b.MP.peerPresent,
     'pagehide suspends and partner gets peer-leave');
  a.winListeners.pageshow(); // restored: visibilitychange may never fire
  await sleep(30);
  ok(a.MP.peerPresent && b.MP.peerPresent, 'pageshow reconnects (bfcache return is not stuck suspended)');
  a.MP.close(); b.MP.close();
}
{
  const a = makeClient({ role: 'frank', room: 'termqueue1' });
  const b = makeClient({ role: 'sydney', room: 'termqueue1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  b.MP.close();
  await sleep(10);
  ok(!a.MP.peerPresent, 'termqueue: partner gone');
  a.MP.sendAct('end', 'tree-hug', 'nonce123'); // into an empty room: must queue, not vanish
  const b2 = makeClient({ role: 'sydney', room: 'termqueue1' });
  await sleep(30);
  ok(b2.events.some((e) => e.t === 'act' && e.phase === 'end'),
     'terminal queued while partner absent flushed on their return');
  a.MP.close(); b2.MP.close();
}
{
  const a = makeClient({ role: 'frank', room: 'ghost2' });
  const b = makeClient({ role: 'sydney', room: 'ghost2' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  const ghost = rooms.get('ghost2').find((c) => c.role === 'sydney');
  ghost.savedAt = Date.now() - 9000;
  const b2 = makeClient({ role: 'sydney', room: 'ghost2' });
  await sleep(30);
  b2.MP.sendState(state(1, 20), true);
  await sleep(10);
  b.MP.sendState(state(9, 9), true); // evicted ghost's late state
  await sleep(10);
  for (let i = 0; i < 20; i++) a.tick();
  ok(Math.abs(a.remotes.at(-1).x - 9) > 1, 'evicted ghost state does not relay/poison remote');
  b2.MP.sendState(state(2, 20), true);
  await sleep(10);
  for (let i = 0; i < 60; i++) a.tick(); // past the 130 ms interpolation delay
  ok(a.remotes.at(-1).x > 1.5, 'live partner state still accepted after ghost eviction'); // extrapolation may overshoot x=2
  a.MP.close(); b.MP.close(); b2.MP.close();
}

// 12. round17: terminal queued while absent survives OUR welcome into an
// empty room (flush must not drop it before the partner rejoins).
{
  const a = makeClient({ role: 'frank', room: 'termqueue2' });
  const b = makeClient({ role: 'sydney', room: 'termqueue2' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  b.MP.close();
  await sleep(10);
  a.MP.sendAct('clear', 'tree-hug', 'nonce456');
  a.MP._ws.deliver({ t: 'welcome', role: 'frank', peers: [], srv: 'act3' }); // we reconnect first, room empty
  await sleep(10);
  ok(!!a.MP._pendingAct, 'queued terminal kept through welcome into empty room');
  const b2 = makeClient({ role: 'sydney', room: 'termqueue2' });
  await sleep(30);
  ok(b2.events.some((e) => e.t === 'act' && e.phase === 'clear'),
     'kept terminal flushed when partner rejoins after our empty welcome');
  a.MP.close(); b2.MP.close();
}

// 13. round20: stale same-role ghost ALONE in room (partner already left)
// must be evicted before the free-role flip, or the reconnecting player
// flips identity for the whole session.
{
  const a = makeClient({ role: 'sydney', room: 'ghostalone1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true);
  await sleep(10);
  const ghost = rooms.get('ghostalone1').find((c) => c.role === 'sydney');
  ghost.savedAt = Date.now() - 9000;
  const b = makeClient({ role: 'sydney', room: 'ghostalone1' });
  await sleep(30);
  ok(b.MP.role === 'sydney' && !b.events.some((e) => e.t === 'role-mismatch'),
     'stale ghost alone: reconnect keeps own role, no identity flip');
  a.MP.close(); b.MP.close();
}

// 14. round21: out-of-range partner speed clamps instead of dropping every
// state (partner froze to AI); slow creep still sends at moving rate.
{
  const a = makeClient({ role: 'frank', room: 'speedclamp1' });
  const b = makeClient({ role: 'sydney', room: 'speedclamp1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  b.clock.now += 100; b.MP.sendState(state(1.01, 20, .1));   // creep: 100 ms > 66 ms moving interval
  await sleep(10);
  for (let i = 0; i < 30; i++) a.tick();
  ok(a.remotes.at(-1).x > 1.005, 'slow creep state sends at moving rate, not 2 Hz heartbeat');
  const inv = a.MP.invalid;
  a.MP._ws.deliver({ t: 'state', role: 'sydney', x: 2, y: 0.2, z: 20, ry: 3, speed: 99, seq: 9999 });
  await sleep(5);
  for (let i = 0; i < 30; i++) a.tick();
  ok(a.MP.invalid === inv && a.remotes.at(-1).x > 1.5 && a.remotes.at(-1).speed <= 5,
     'out-of-range speed clamped, state accepted (no freeze-to-AI)');
  a.MP.close(); b.MP.close();
}

// 15. round22: unbounded ry / huge seq from an old/poisoned client must
// not freeze the partner (angle-wrap while loop) or poison the stale-seq
// guard (every real state dropped until the stale kick).
{
  const a = makeClient({ role: 'frank', room: 'ryseq1' });
  const b = makeClient({ role: 'sydney', room: 'ryseq1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  a.MP._ws.deliver({ t: 'state', role: 'sydney', x: 1, y: 0.2, z: 20, ry: 1e12, speed: 0 });
  a.MP._ws.deliver({ t: 'state', role: 'sydney', x: 1.5, y: 0.2, z: 20, ry: 3, speed: 0, seq: 1e308 });
  await sleep(5);
  for (let i = 0; i < 30; i++) a.tick();
  ok(Math.abs(a.remotes.at(-1).ry) <= Math.PI, 'unbounded ry normalised, tick does not spin');
  b.clock.now += 100; b.MP.sendState(state(2, 20), true);
  await sleep(10);
  for (let i = 0; i < 60; i++) a.tick();
  ok(a.remotes.at(-1).x > 1.8, 'real state still accepted after huge-seq poison attempt');
  a.MP.close(); b.MP.close();
}

// 16. round24: burst-delivered states (1 ms apart after a stall) must not
// extrapolate the partner metres away (k = age/dt ~ 100 uncapped).
{
  const a = makeClient({ role: 'frank', room: 'burst1' });
  const b = makeClient({ role: 'sydney', room: 'burst1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  a.MP._ws.deliver({ t: 'state', role: 'sydney', x: 1, y: 0.2, z: 20, ry: 3, speed: 3, seq: 5000 });
  a.clock.now += 1;
  a.MP._ws.deliver({ t: 'state', role: 'sydney', x: 1.2, y: 0.2, z: 20, ry: 3, speed: 3, seq: 5001 });
  for (let i = 0; i < 30; i++) a.tick();
  ok(a.remotes.at(-1).x > 1.2 && a.remotes.at(-1).x <= 1.71,
     'burst states: extrapolation capped at 100 ms of max speed, no metre-scale jump');
  a.MP.close(); b.MP.close();
}

// 17. round28: emote queued while alone survives welcome into an empty
// room and lands when the partner joins (was broadcast to nobody + cleared).
{
  const a = makeClient({ role: 'frank', room: 'pendemote1' });
  await sleep(10);
  a.MP.sendEmote('wave'); // alone: must queue, not broadcast into the void
  const b = makeClient({ role: 'sydney', room: 'pendemote1' });
  await sleep(10);
  b.MP.sendState(state(1, 20), true);
  await sleep(10);
  ok(b.events.some((e) => e.t === 'emote' && e.name === 'wave'),
     'pending emote kept through empty room, flushed on partner join');
  a.MP.close(); b.MP.close();
}

// 18. round29: a pending emote belongs to the partner session it was
// queued for. Peer-leave / stale must drop it (act + handhold already
// did), never flush a stale wave onto a rejoiner seconds later.
{
  const a = makeClient({ role: 'frank', room: 'pendemote2' });
  const b = makeClient({ role: 'sydney', room: 'pendemote2' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  a.MP._ws.readyState = 0;              // socket down, partner still present
  a.MP.sendEmote('wave');               // queues as pending
  a.MP._ws.readyState = 1;
  b.MP.close();                         // partner leaves: pending dies with that session
  await sleep(10);
  const c = makeClient({ role: 'sydney', room: 'pendemote2' });
  await sleep(10);
  c.MP.sendState(state(1, 20), true);
  await sleep(10);
  ok(!c.events.some((e) => e.t === 'emote'),
     'pending emote dropped on peer-leave, not flushed onto rejoiner');
  a.MP._ws.readyState = 0;
  a.MP.sendEmote('heart');              // queue again for the stale leg
  a.MP._ws.readyState = 1;
  a.MP._lastRemoteAt = a.clock.now - 5000;
  a.tick();                             // stale kick
  ok(a.MP._pendingEmote === null && !a.MP.peerPresent,
     'pending emote dropped on peer-stale');
  a.MP.close(); c.MP.close();
}

// 19. round30: stale must not race the authoritative welcome. Partner
// silent because WE were backgrounded / our socket is down is not a stale
// partner: firing peer-stale on the first resume tick broke a live
// handhold (peerGone + queued let-go) moments before welcome found the
// partner still there. Socket-down silence gets a long cap instead.
{
  const a = makeClient({ role: 'frank', room: 'stalerace1' });
  const b = makeClient({ role: 'sydney', room: 'stalerace1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  ok(a.MP.peerPresent, 'stale-race setup: partner present');
  a.sandbox.document.hidden = true; a.docListeners.visibilitychange();  // suspend
  a.clock.now += 60000;                    // backgrounded a minute
  a.sandbox.document.hidden = false; a.docListeners.visibilitychange(); // resume: socket connecting, welcome not yet landed
  a.tick();                                // first tick races welcome
  ok(a.MP.peerPresent && !a.events.some((e) => e.t === 'peer-stale'),
     'no peer-stale on resume tick before welcome (partner stayed)');
  await sleep(20);                         // welcome lands, partner still there
  ok(a.MP.peerPresent && !a.events.some((e) => e.t === 'peer-stale'),
     'welcome confirms partner, still no peer-stale');
  // socket-down silence: deferred, not 4 s; long cap still returns AI
  a.MP._ws.readyState = 0;
  a.MP._lastRemoteAt = a.clock.now - 10000;
  a.tick();
  ok(a.MP.peerPresent, 'socket-down silence 10 s: no stale yet (welcome/reconnect decides)');
  a.MP._lastRemoteAt = a.clock.now - 21000;
  a.tick();
  ok(!a.MP.peerPresent && a.events.some((e) => e.t === 'peer-stale'),
     'socket-down silence past long cap: peer-stale returns companion to AI');
  ok(a.statuses.at(-1) === 'reconnecting',
     'stale while socket down reports reconnecting, not connected');
  a.MP.close(); b.MP.close();
}

// 20. round31: socket closed while offline schedules no reconnect timer;
// recovery relied solely on the 'online' event. If that event is missed,
// the tick watchdog must reconnect once the network is back (and must not
// fire while still offline or defeat a pending backoff timer).
{
  const a = makeClient({ role: 'frank', room: 'offwatch1' });
  const b = makeClient({ role: 'sydney', room: 'offwatch1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  ok(a.MP.peerPresent && a.MP.connected, 'offline-watchdog setup: connected with partner');
  a.sandbox.navigator.onLine = false;
  a.MP._ws.close();                      // closes while offline: no timer scheduled
  await sleep(10);
  ok(a.statuses.at(-1) === 'offline' && !a.MP._reconnectPending,
     'close while offline: offline status, no reconnect timer');
  a.clock.now += 5000; a.tick();         // still offline: watchdog must not fire
  await sleep(10);
  ok(!a.MP.connected && a.statuses.at(-1) === 'offline',
     'watchdog stays quiet while still offline');
  a.sandbox.navigator.onLine = true;     // network back, 'online' event missed
  a.clock.now += 5000; a.tick();         // watchdog reconnects
  await sleep(20);                       // welcome lands
  ok(a.MP.connected && a.MP.peerPresent,
     'missed online event: tick watchdog reconnects, welcome restores partner');
  a.MP.close(); b.MP.close();
}

// 21. round32: socket wedged in CONNECTING (readyState 0, radio handover
// mid-handshake) never fires onclose and the closed-socket watchdog cannot
// replace it -- tick must recycle it after 10 s, never before.
{
  const a = makeClient({ role: 'frank', room: 'wedge1' });
  const b = makeClient({ role: 'sydney', room: 'wedge1' });
  await sleep(10);
  a.MP.sendState(state(0, 20), true); b.MP.sendState(state(1, 20), true);
  await sleep(10);
  ok(a.MP.peerPresent && a.MP.connected, 'wedge setup: connected with partner');
  const wedged = a.MP._ws;
  wedged.readyState = 0;                 // handshake wedged, no onclose coming
  a.MP._connectAt = a.clock.now - 5000;  // 5 s in: a slow handshake, leave it
  a.tick(); await sleep(10);
  ok(a.MP._ws === wedged, 'connecting 5 s: watchdog leaves the handshake alone');
  a.MP._connectAt = a.clock.now - 11000; // 11 s: wedged for good
  a.tick(); await sleep(20);             // recycled socket welcomes
  ok(a.MP._ws !== wedged && a.MP.connected && a.MP.peerPresent,
     'connecting 11 s: tick recycles the wedged socket, welcome restores partner');
  a.MP.close(); b.MP.close();
}

// 22. round33: partner reloads (seq resets to 1) and the relay's peer-join
// is lost -- states must recover as a rejoin at once, not drop as stale
// until the 4 s stale kick. A small regression (replay) still drops.
{
  const a = makeClient({ role: 'frank', room: 'seqreset1' });
  const b = makeClient({ role: 'sydney', room: 'seqreset1' });
  await sleep(10);
  for (let i = 0; i < 50; i++) b.MP.sendState(state(1, 20, 1), true);
  await sleep(10);
  ok(a.MP.peerPresent && a.MP._peerSeq >= 40, 'seq-reset setup: long partner session, seq high');
  const joins = a.events.filter((e) => e.t === 'peer-join').length;
  // replay just behind the high-water mark: still stale, no rejoin
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: a.MP._peerSeq - 2, x: 9, y: 0.2, z: 9, ry: 0, speed: 0 });
  ok(a.events.filter((e) => e.t === 'peer-join').length === joins, 'near replay still dropped, no phantom rejoin');
  // reloaded partner, peer-join lost: seq restarts near zero at a new spot
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: 1, x: -3, y: 0.2, z: 24, ry: 0, speed: 0 });
  ok(a.MP.peerPresent && a.MP._peerSeq === 1 &&
     a.events.filter((e) => e.t === 'peer-join').length === joins + 1 &&
     !a.events.some((e) => e.t === 'peer-stale'),
     'seq reset recovers as rejoin immediately, no stale kick');
  a.tick(); a.tick();
  ok(Math.abs(a.remotes.at(-1).x - -3) < 0.1, 'remote at reloaded partner spot, not frozen pre-reload');
  // and the new session keeps flowing
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: 2, x: -2.8, y: 0.2, z: 24, ry: 0, speed: 0 });
  ok(a.MP._peerSeq === 2, 'new session states accepted after reset');
  a.MP.close(); b.MP.close();
}

// 23. round34: SHORT prior session (idle heartbeat seq ~12, under the old
// >=40 gate) + partner reload + lost peer-join. Catch-up at 2 Hz would take
// ~6 s with _lastRemoteAt frozen, so the 4 s stale kick fired on a live
// partner. Near-zero seq after seq>=8 is a new sender; a replay just behind
// the mark still drops, and a tiny session (seq<8) still catches up fast
// enough to keep the old path.
{
  const a = makeClient({ role: 'frank', room: 'seqreset2' });
  const b = makeClient({ role: 'sydney', room: 'seqreset2' });
  await sleep(10);
  for (let i = 0; i < 12; i++) b.MP.sendState(state(1, 20, 0), true);
  await sleep(10);
  ok(a.MP.peerPresent && a.MP._peerSeq >= 8 && a.MP._peerSeq < 40,
     'short-session setup: peer seq in the old dead zone');
  const joins = a.events.filter((e) => e.t === 'peer-join').length;
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: a.MP._peerSeq - 2, x: 9, y: 0.2, z: 9, ry: 0, speed: 0 });
  ok(a.events.filter((e) => e.t === 'peer-join').length === joins,
     'short session: near replay still dropped, no phantom rejoin');
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: 1, x: -3, y: 0.2, z: 24, ry: 0, speed: 0 });
  ok(a.MP.peerPresent && a.MP._peerSeq === 1 &&
     a.events.filter((e) => e.t === 'peer-join').length === joins + 1 &&
     !a.events.some((e) => e.t === 'peer-stale'),
     'short-session seq reset recovers as rejoin, no stale kick');
  a.MP.close(); b.MP.close();
}

// 24. round35: reload first-seen seq >4 (early states missed while our
// socket reconnected / partner moved at 15 Hz): peerSeq 12, seq 5,6,7
// matched neither round33/34 gate, dropped with _lastRemoteAt frozen
// until the stale kick. A run of 3 increasing regressed seqs >=4 behind
// is a new sender; dropped states refresh liveness meanwhile; a near
// replay run (diff<4) still never rejoins.
{
  const a = makeClient({ role: 'frank', room: 'seqreset3' });
  const b = makeClient({ role: 'sydney', room: 'seqreset3' });
  await sleep(10);
  for (let i = 0; i < 12; i++) b.MP.sendState(state(1, 20, 0), true);
  await sleep(10);
  const joins = a.events.filter((e) => e.t === 'peer-join').length;
  a.MP._lastRemoteAt = 1;   // frozen long ago: dropped state must refresh it
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: 5, x: -3, y: 0.2, z: 24, ry: 0, speed: 0 });
  ok(a.MP._lastRemoteAt > 1 && a.events.filter((e) => e.t === 'peer-join').length === joins,
     'regressed seq>4: dropped state refreshes liveness, no rejoin yet');
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: 6, x: -3, y: 0.2, z: 24, ry: 0, speed: 0 });
  a.MP._ws.deliver({ t: 'state', role: 'sydney', seq: 7, x: -3, y: 0.2, z: 24, ry: 0, speed: 0 });
  ok(a.MP.peerPresent && a.MP._peerSeq === 7 &&
     a.events.filter((e) => e.t === 'peer-join').length === joins + 1 &&
     !a.events.some((e) => e.t === 'peer-stale'),
     'regressed run 5,6,7 recovers as rejoin, no stale kick');
  a.MP.close(); b.MP.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
