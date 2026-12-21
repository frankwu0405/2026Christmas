#!/usr/bin/env node
// Sliding behaviour gate (guardrail workflow, tools/INVARIANTS.md INV-01..05).
//
// Unlike tools/stride_harness.mjs (formula mirror + drift needles), this gate
// SAMPLES THE ACTUAL TOWN: it serves this worktree, loads street/ in headless
// Chromium (CDP, no deps, same driver shape as the cinematic shoot scripts),
// steps the real crowd simulation on main street, and measures per person
//   root displacement  vs  leg-phase travel (sole travel)
// for full-model and proxy walkers, turns, avoidance, queue/chat/photo state
// changes, full<->proxy swaps, and static idle (no marching). A short
// real-time rAF sample at phone and desktop framing additionally catches
// render-loop-only effects (mixer throttle, walk-clip time vs shared phase).
//
// Usage:
//   node tools/sliding_gate.mjs [--root <worktree>] [--seconds 24]
//                               [--dt 0.0333] [--json] [--skip-realtime]
// Exit 0 = every scenario passes its predeclared thresholds; 1 = a scenario
// failed (numbers printed — a failure here is a FINDING, do not tune the
// thresholds to make it pass; fix the gait or record the residue).
//
// Source vs generated: by default the gate injects street/src.html + the HDRI
// block from street/index.html, so source-only inspector branches are gated
// as authored (integrator regen is a separate check.py gate). --shipped
// serves street/index.html exactly as Pages would.
//
// Limits (plain): headless SwiftShader fps is far below a phone/desktop GPU,
// so the real-time sample proves phase/root agreement under dt clamp +
// throttle, not perceived smoothness at 60/120 Hz. Deterministic stepping
// drives crowdTick (gait owner) but not the render loop, so proxy shoe
// matrices and full-model bones are inferred from the shared gait phase
// (_impPh/_impAmp) that both tiers read; the real-time sample cross-checks
// full-model walk-clip time against that phase. Crew Person.loco bodies are
// covered by stride_harness mirrors, not sampled here.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const ROOT = opt('--root', join(dirname(fileURLToPath(import.meta.url)), '..'));
const SECONDS = +opt('--seconds', 24);
const DT = +opt('--dt', 1 / 30);
const JSON_OUT = args.includes('--json');
const SHIPPED = args.includes('--shipped');
const SKIP_RT = args.includes('--skip-realtime');

// Predeclared thresholds. Cruise planted-skate ideal is <5% (stride gate);
// behaviour sampling includes amp slew, settle steps, pivot compensation and
// avoidance veers inside 0.5 s windows, so the window band is wider while the
// MEDIAN must stay tight — a systematic slide moves the median, transients
// only widen the tails.
const TH = {
  medianLo: 0.85, medianHi: 1.15,   // sole/root median, moving windows
  bandLo: 0.6, bandHi: 1.6, bandMin: 0.90,  // >=90% of moving windows in band
  glideMax: 0.02,                   // <=2% moving windows with ratio < 0.35
  marchMax: 0.01,                   // <=1% static windows phase-travelling
  swapJumpP95: 0.10,                // half-cycles, phase jump at tier swap
  clipPhaseP95: 0.12,               // cycles, |walk-clip travel - phase travel|
  minWindows: 20,                   // below this a scenario is INSUFFICIENT
};

// ---- in-page sampler (stringified; runs against the real town) ----
const SAMPLER = `
window.__slideGate = (seconds, dt) => {
  const MH = { barista:1.0656, bartender:.9886, bobavendor:1.0698, businessman:1.0007,
    chef:1.0738, cinema:.9978, fashionclerk:1.0007, giftclerk:1.0005, hipster:1.0658,
    performer:1.0065, photographer:1.0020, security:1.0735, streetwearclerk:1.0688,
    student:1.0007, vendor:.9866, waiter:1.0007 };  // mirror of CR_MODEL_H (crK)
  const C = window.__crowd.CROWD;
  const snap = e => ({ x:e.x, z:e.z, ry:e.ry, ph:(e._impPh ?? e.ph*3), amp:(e._impAmp ?? 0),
    tier:(e.on && e.obj) ? 'full' : (e._imp ? 'proxy' : 'undrawn'),
    mode:e.mode, kind:e.kind||'', q:!!e.qname, belt:!!e.belt, clip:e.clipNow||(e.clipHold&&e.clipHold.name)||'',
    want:e.wantClip||'', sit:(e.sitAmt||0), settling:!!e._settling,
    avoid:((e.blockedT||0)>0 || (e.detourT||0)>0),
    walkT:(e.acts && e.acts.walk) ? e.acts.walk.time : null,
    walkD:(e.acts && e.acts.walk) ? e.acts.walk.getClip().duration : null });
  const W = Math.max(2, Math.round(0.5/dt));       // 0.5 s windows
  const steps = Math.round(seconds/dt);
  let prev = C.map(snap), winStart = C.map(snap), winFlags = C.map(()=>({avoid:false,state:false,swap:0,swapJump:0}));
  const rows = [];
  const angD = (a,b)=>{ let d=a-b; while(d>Math.PI)d-=2*Math.PI; while(d<-Math.PI)d+=2*Math.PI; return d; };
  for (let s=1;s<=steps;s++){
    window.__crowd.step(dt, dt);
    for (let i=0;i<C.length;i++){
      const e=C[i], cur=snap(e), p=prev[i], f=winFlags[i];
      if (cur.avoid) f.avoid=true;
      if (cur.mode!==p.mode || cur.clip!==p.clip || cur.q!==p.q) f.state=true;
      if (cur.tier!==p.tier && p.tier!=='undrawn' && cur.tier!=='undrawn'){
        f.swap++;
        const k=e.h/(MH[e.m]||1), rootD=Math.hypot(cur.x-p.x,cur.z-p.z);
        const expect=rootD/(0.55*k*Math.max(cur.amp,0.14))*2;   // half-cycles
        f.swapJump=Math.max(f.swapJump, Math.abs(Math.abs(cur.ph-p.ph)-expect));
      }
      prev[i]=cur;
    }
    if (s%W===0){
      for (let i=0;i<C.length;i++){
        const e=C[i], a=winStart[i], b=prev[i], f=winFlags[i], dur=W*dt;
        const rootD=Math.hypot(b.x-a.x,b.z-a.z), speed=rootD/dur;
        const k=e.h/(MH[e.m]||1), ampAvg=(a.amp+b.amp)/2;
        const sole=Math.abs(b.ph-a.ph)/2*0.55*k*ampAvg;
        rows.push({ kind:b.kind, mode:b.mode, tier:b.tier, q:b.q, clip:!!b.clip,
          speed:+speed.toFixed(3), ratio: speed>=0.08 && !a.belt && !b.belt ? +(sole/rootD).toFixed(3) : null,  // belt-carried escalator rider: root moves, legs stand (hero escDx parity), not glide
          dRy:+Math.abs(angD(b.ry,a.ry)).toFixed(3),
          phaseCyc:+(Math.abs(b.ph-a.ph)/2).toFixed(4),
          sit:b.sit>0.5, settling:b.settling, avoid:f.avoid, state:f.state,
          swap:f.swap, swapJump:+f.swapJump.toFixed(4),
          clipErr:null,  // mixer skipped under crSim; walk-clip check is realtime-only
          x:+b.x.toFixed(1), z:+b.z.toFixed(1) });
        winStart[i]=b; winFlags[i]={avoid:false,state:false,swap:0,swapJump:0};
      }
    }
  }
  return rows;
};`;

// ---- scenario analysis (shared by deterministic + realtime rows) ----
const pct = (a, q) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : null;
const med = a => pct(a, 0.5);
function movingScenario(name, rows) {
  const r = rows.filter(w => w.ratio !== null && !w.sit);
  if (r.length < TH.minWindows) return { name, status: 'INSUFFICIENT', n: r.length };
  const ratios = r.map(w => w.ratio);
  const inBand = ratios.filter(v => v >= TH.bandLo && v <= TH.bandHi).length / r.length;
  const glide = ratios.filter(v => v < 0.35).length / r.length;
  const m = med(ratios);
  const worst = [...r].sort((a, b) => Math.abs(Math.log(b.ratio || 0.01)) - Math.abs(Math.log(a.ratio || 0.01))).slice(0, 3)
    .map(w => `${w.kind || w.mode}/${w.tier} ratio=${w.ratio} sp=${w.speed} @${w.x},${w.z}`);
  const ok = m >= TH.medianLo && m <= TH.medianHi && inBand >= TH.bandMin && glide <= TH.glideMax;
  return { name, status: ok ? 'PASS' : 'FAIL', n: r.length, median: +m.toFixed(3),
    p10: +pct(ratios, 0.1).toFixed(3), p90: +pct(ratios, 0.9).toFixed(3),
    inBand: +inBand.toFixed(3), glide: +glide.toFixed(3),
    under: +(ratios.filter(v=>v<0.6).length/r.length).toFixed(3),
    over: +(ratios.filter(v=>v>1.6).length/r.length).toFixed(3), worst };
}
function analyse(rows, label) {
  const out = [];
  out.push(movingScenario(`${label} cruise steady (sp .5-1.2, straight)`, rows.filter(w => w.speed>=0.5 && w.speed<=1.2 && w.dRy<0.05 && !w.state && !w.avoid)));
  out.push(movingScenario(`${label} main-street walkers full`, rows.filter(w => w.tier === 'full')));
  out.push(movingScenario(`${label} main-street walkers proxy`, rows.filter(w => w.tier === 'proxy')));
  out.push(movingScenario(`${label} turns while moving (dRy>=0.15)`, rows.filter(w => w.dRy >= 0.15)));
  out.push(movingScenario(`${label} avoidance (blocked/detour)`, rows.filter(w => w.avoid)));
  out.push(movingScenario(`${label} queue entry/exit + creep (q or queue mode)`,
    rows.filter(w => w.q || w.mode === 'queue')));
  out.push(movingScenario(`${label} chat/photo state-change windows`, rows.filter(w => w.state)));
  out.push(movingScenario(`${label} action-clip windows (legs under clip)`, rows.filter(w => w.clip)));
  // static idle: no marching (settle step to passing is exempt, it ends)
  const stat = rows.filter(w => w.speed < 0.01 && w.dRy < 0.02 && !w.sit && !w.settling && w.tier !== 'undrawn');
  const march = stat.filter(w => w.phaseCyc > 0.04);
  out.push({ name: `${label} static idle no marching`, n: stat.length,
    status: stat.length < TH.minWindows ? 'INSUFFICIENT'
      : (march.length / stat.length <= TH.marchMax ? 'PASS' : 'FAIL'),
    marchFrac: stat.length ? +(march.length / stat.length).toFixed(4) : null,
    worst: march.slice(0, 3).map(w => `${w.kind || w.mode}/${w.tier} phaseCyc=${w.phaseCyc} @${w.x},${w.z}`) });
  // standing turns must shuffle, not pivot-slide
  const piv = rows.filter(w => w.speed < 0.08 && w.dRy >= 0.15 && !w.sit && w.tier !== 'undrawn');
  const pivBad = piv.filter(w => w.phaseCyc < 0.01);
  out.push({ name: `${label} standing turn shuffle (no pivot slide)`, n: piv.length,
    status: piv.length < 5 ? 'INSUFFICIENT' : (pivBad.length / piv.length <= 0.1 ? 'PASS' : 'FAIL'),
    pivotSlideFrac: piv.length ? +(pivBad.length / piv.length).toFixed(3) : null });
  // full<->proxy swaps preserve gait phase
  const swaps = rows.filter(w => w.swap > 0);
  const jumps = swaps.map(w => w.swapJump);
  out.push({ name: `${label} full<->proxy swap phase continuity`, n: swaps.length,
    status: swaps.length < 5 ? 'INSUFFICIENT' : (pct(jumps, 0.95) <= TH.swapJumpP95 ? 'PASS' : 'FAIL'),
    jumpP95: jumps.length ? +pct(jumps, 0.95).toFixed(4) : null,
    jumpMax: jumps.length ? +Math.max(...jumps).toFixed(4) : null });
  // full-model walk clip time tracks shared phase (render loop; realtime rows)
  const ce = rows.filter(w => w.clipErr !== null).map(w => w.clipErr);
  if (ce.length) out.push({ name: `${label} walk-clip time vs gait phase (full)`, n: ce.length,
    status: ce.length < TH.minWindows ? 'INSUFFICIENT' : (pct(ce, 0.95) <= TH.clipPhaseP95 ? 'PASS' : 'FAIL'),
    errP95: +pct(ce, 0.95).toFixed(4) });
  return out;
}

// ---- headless driver (same shape as cinematic shoot scripts) ----
async function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = join(process.env.HOME, '.cache/ms-playwright');
  for (const d of await readdir(base).catch(() => [])) {
    const p = join(base, d, 'chrome-headless-shell-linux64/chrome-headless-shell');
    if (existsSync(p)) return p;
  }
  throw new Error('no headless chromium under ~/.cache/ms-playwright (set CHROME=)');
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.css': 'text/css', '.wasm': 'application/wasm' };
async function serve() {
  const srv = createServer(async (req, res) => {
    try {
      const p = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
      if (!p.startsWith(ROOT)) throw 0;
      let b = await readFile(p);
      if (req.url.includes('memories.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end('/* veil disabled for gate */'); return; }
      if (!SHIPPED && req.url.includes('/street/index.html')) {
        const src = await readFile(join(ROOT, 'street/src.html'), 'utf8');
        const hdri = b.toString().match(/<script type="text\/plain" id="hdri">([^<]*)<\/script>/)[1];
        b = Buffer.from(src.replace('__HDRI__', hdri));
      }
      res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); res.end(b);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return srv;
}
async function runViewport(srv, { name, width, height, mobile }) {
  const chrome = spawn(await chromePath(),
    ['--headless', '--disable-gpu-sandbox', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
     '--remote-debugging-port=0', `--window-size=${width},${height}`, 'about:blank'],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    let wsUrl = null;
    await new Promise((res, rej) => { let buf = '';
      chrome.stderr.on('data', d => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) { wsUrl = m[0]; res(); } });
      setTimeout(() => rej(new Error('no devtools ws: ' + buf.slice(-300))), 20000); });
    const ws = new WebSocket(wsUrl); await new Promise(r => ws.onopen = r);
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data);
      if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
    const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend.set(i, r);
      ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
    const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
    const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId);
    await S('Page.enable'); await S('Runtime.enable');
    await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    const ev = async expr => { const r = await S('Runtime.evaluate',
      { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
      return r.result?.result?.value; };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    await S('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/street/index.html?fresh` });
    let ready = 0;
    for (let i = 0; i < 150; i++) { await sleep(1000); ready = await ev('window.__townReady||0').catch(() => 0); if (ready) break; }
    if (!ready) throw new Error(`${name}: town never ready`);
    await sleep(6000);
    await ev(`__town.setMemLock(false,'veil'); document.querySelectorAll('.mem-veil').forEach(e=>e.remove());
      __town.place(0,-30,0,.3,null,[0.9,-30],7,0); 1`);
    await sleep(1500);
    await ev(SAMPLER + '; 1');
    const det = await ev(`JSON.stringify(__slideGate(${SECONDS}, ${DT}))`);
    const detRows = JSON.parse(det);
    let rtRows = [], fps = null;
    if (!SKIP_RT) {
      // real-time rAF sampling: same windows, wall-clock dt, render loop live
      await ev(`window.__rtRows=null; (()=>{ const rows=[]; let last=performance.now(), frames=0;
        const t0=last; const C=window.__crowd.CROWD;
        const snap=e=>({x:e.x,z:e.z,ry:e.ry,ph:(e._impPh??e.ph*3),amp:(e._impAmp??0),
          tier:(e.on&&e.obj)?'full':(e._imp?'proxy':'undrawn'),mode:e.mode,kind:e.kind||'',q:!!e.qname,belt:!!e.belt,
          clip:!!(e.clipNow||e.clipHold),want:e.wantClip||'',sit:(e.sitAmt||0)>0.5,settling:!!e._settling,
          avoid:((e.blockedT||0)>0||(e.detourT||0)>0),
          walkT:(e.acts&&e.acts.walk)?e.acts.walk.time:null,
          walkD:(e.acts&&e.acts.walk)?e.acts.walk.getClip().duration:null, m:e.m, h:e.h});
        let winStart=C.map(snap), winT=performance.now();
        const MH={barista:1.0656,bartender:.9886,bobavendor:1.0698,businessman:1.0007,chef:1.0738,cinema:.9978,fashionclerk:1.0007,giftclerk:1.0005,hipster:1.0658,performer:1.0065,photographer:1.0020,security:1.0735,streetwearclerk:1.0688,student:1.0007,vendor:.9866,waiter:1.0007};
        const angD=(a,b)=>{let d=a-b;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return d;};
        const tick=()=>{ frames++; const now=performance.now();
          if (now-winT>=500){ const dur=(now-winT)/1000;
            C.forEach((e,i)=>{ const a=winStart[i], b=snap(e);
              const rootD=Math.hypot(b.x-a.x,b.z-a.z), speed=rootD/dur;
              const k=e.h/(MH[e.m]||1), sole=Math.abs(b.ph-a.ph)/2*0.55*k*(a.amp+b.amp)/2;
              rows.push({kind:b.kind,mode:b.mode,tier:b.tier,q:b.q,clip:b.clip,
                speed:+speed.toFixed(3), ratio:speed>=0.08&&!a.belt&&!b.belt?+(sole/rootD).toFixed(3):null,
                dRy:+Math.abs(angD(b.ry,a.ry)).toFixed(3), phaseCyc:+(Math.abs(b.ph-a.ph)/2).toFixed(4),
                sit:b.sit, settling:b.settling, avoid:b.avoid, state:false, swap:0, swapJump:0,
                clipErr:(a.walkT!==null&&b.walkT!==null&&b.tier==='full'&&a.tier==='full'&&speed>=0.08&&!a.belt&&!b.belt)
                  ?+Math.abs(Math.abs(b.walkT-a.walkT)/b.walkD-Math.abs(b.ph-a.ph)/2).toFixed(4):null,
                x:+b.x.toFixed(1), z:+b.z.toFixed(1)}); winStart[i]=b; });
            winT=now; }
          if (now-t0<8000) requestAnimationFrame(tick);
          else window.__rtRows={rows, fps:+(frames/((now-t0)/1000)).toFixed(1)}; };
        requestAnimationFrame(tick); })(); 1`);
      for (let i = 0; i < 40; i++) { await sleep(1000);
        const r = await ev('window.__rtRows?JSON.stringify(window.__rtRows):null').catch(() => null);
        if (r) { const o = JSON.parse(r); rtRows = o.rows; fps = o.fps; break; } }
    }
    ws.close();
    return { name, detRows, rtRows, fps };
  } finally { chrome.kill('SIGKILL'); }
}

const srv = await serve();
const results = [];
try {
  const VPS = [{ name: 'phone', width: 390, height: 844, mobile: true },
               { name: 'desktop', width: 1440, height: 900, mobile: false }]
    .filter(v => !opt('--viewport', null) || v.name === opt('--viewport', null));
  for (const vp of VPS) {
    const { detRows, rtRows, fps } = await runViewport(srv, vp);
    results.push(...analyse(detRows, `${vp.name}-sim`));
    if (rtRows.length && fps >= 10) {
      const rt = analyse(rtRows, `${vp.name}-realtime(fps=${fps})`)
        .filter(r => /walkers|static|walk-clip/.test(r.name));
      results.push(...rt);
    } else if (!SKIP_RT) results.push({ name: `${vp.name}-realtime`, status: 'INSUFFICIENT', n: rtRows.length, fps, note: 'headless fps<10 cannot witness render-loop behaviour; sim scenarios cover gait, Frank phone/desktop check owed' });
  }
} finally { srv.close(); }

const failed = results.filter(r => r.status === 'FAIL');
if (JSON_OUT) console.log(JSON.stringify({ thresholds: TH, results }, null, 1));
else {
  console.log(`sliding gate: root=${ROOT} ${SHIPPED ? 'shipped index' : 'src+HDRI'} sim=${SECONDS}s dt=${DT.toFixed(4)}`);
  for (const r of results) {
    const nums = Object.entries(r).filter(([k]) => !['name', 'status', 'worst'].includes(k))
      .map(([k, v]) => `${k}=${v}`).join(' ');
    console.log(`${r.status.padEnd(12)} ${r.name} [${nums}]`);
    if (r.worst?.length) console.log(`             worst: ${r.worst.join(' | ')}`);
  }
  console.log(failed.length ? `SLIDING GATE FAIL (${failed.length} scenario(s)) — finding, see numbers above`
    : 'SLIDING GATE PASS');
}
process.exit(failed.length ? 1 : 0);
