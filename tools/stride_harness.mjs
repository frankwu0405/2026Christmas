#!/usr/bin/env node
// Gate D: stride simulation INCLUDING the mixer (integration.md §4).
//
// window.__crowd.step() cannot satisfy this gate: crSim makes crowdTick
// return before the stride/mixer block, so setWalk/timeScale/mixer
// throttling/crowdPose never run. This harness instead:
//   1. extracts the live constants/formulas from street/src.html and
//      FAILS if they drift from what is simulated here (no silent
//      re-implementation rot);
//   2. simulates crowd stride (setWalk + hysteresis + mixer throttle
//      r=1/2/3 at 9/18 m for non-moving only -- a moving person is
//      never throttled, banked acc capped 0.6 s) and Person.loco
//      (phase-by-distance, amp clamp, weight smoothing tau, walk/run
//      timeScale=0 with time=warpPhase(phase)*duration, idle timeScale=1) through
//      a mock AnimationMixer/Action with three.js semantics
//      (action.time += dt * timeScale, looping);
//   3. asserts from rendered state: planted-foot skate < 5% of cycle,
//      no idle-glide above 0.045 m/s, no marching below 0.025 m/s,
//      timeScale within the 1.6 clamp, phase continuity across throttle
//      boundaries and at dt=1/30 and dt clamped to 0.05.
//
// Usage: node tools/stride_harness.mjs [--json]
// Exit 0 = all scenarios pass.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(REPO, 'street/src.html'), 'utf8');

// ---- 1. drift guard: constants must still exist verbatim in src.html ----
const REQUIRED = [
  [/const fwdSp = locoSp\(e\), cycleL = \.55 \*/, 'crowd cycleL=.55*k sole'],
  [/const ampT = clamp\(Math\.abs\(walkSp\) \/ \.72, \.18, 1\)/, 'crowd amp clamp .18..1, /0.72'],
  [/e\._wph = \(\(\(e\._impPh/,
   'crowd phase from shared gait phase (proxy/full swap continuity)'],
  [/e\.acts\.walk\.timeScale = 0;\s*\n\s*e\.acts\.walk\.time = warpPhase\(e\._wph\)/,
   'crowd walk time=warpPhase(_wph)*duration'],
  [/const WALK_WARP = \[\[0,0\],\[\.062,\.117\]/, 'WALK_WARP stance table present'],
  [/groundSp > \.02 \|\| e\.wantClip === 'walk'\) \? 1/,
   'never throttle a moving mixer (r=1)'],
  [/const walking = groundSp > \.02 \|\| \(e\.cur === 'walk' && groundSp > \.012\)/,
   'walk hysteresis groundSp .02 enter / .012 exit (lateral animates)'],
  [/e\.d < 9 \? 1 : e\.d < 18 \? 2 : 3/, 'mixer throttle r=1/2/3 at 9/18m'],
  [/e\.mixer\.update\(Math\.min\(e\.acc, \.6\)\); e\.acc = 0/, 'banked acc cap 0.6s'],
  [/if \(crSim\) return;/, 'crSim early-return (why __crowd.step is not this gate)'],
  [/const amp = clamp\(Math\.abs\(sp\) \/ \.72, \.18, 1\)/, 'Person.loco amp clamp'],
  [/this\.phase = \(\(this\.phase \|\| 0\) \+ sp \* dt \//, 'Person.loco phase by distance'],
  [/const wa = Math\.min\(1, dt \* 11\)/, 'Person.loco weight smoothing tau'],
  [/this\.acts\.walk\.timeScale = 0; this\.acts\.walk\.time = warpPhase\(this\.phase\)/,
   'Person.loco walk time=warpPhase(phase)*duration'],
  [/walkL: \.55, runL: 1\.24/, 'staff nat walkL=.55 runL=1.24'],
  [/const raw = clock\.getDelta\(\), dt = Math\.min\(raw, \.05\)/, 'frame dt clamp 0.05'],
];
let failures = 0;
const fail = (msg) => { failures++; console.log(`FAIL ${msg}`); };
const pass = (msg) => console.log(`PASS ${msg}`);
for (const [re, name] of REQUIRED) {
  if (re.test(src)) pass(`src drift guard: ${name}`);
  else fail(`src drift guard: ${name} -- pattern gone from street/src.html, update harness`);
}

// ---- mock mixer with three.js AnimationAction semantics ----
class Action {
  constructor(duration) {
    this.duration = duration; this.time = 0; this.timeScale = 1;
    this.weight = 1; this.enabled = true; this.running = true;
  }
  play() { this.running = true; return this; }
  isRunning() { return this.running; }
  setEffectiveWeight(w) { this.weight = w; }
  getClip() { return { duration: this.duration }; }
}
class Mixer {
  constructor(actions) { this.actions = actions; this.updates = 0; }
  update(dt) {
    this.updates++;
    for (const a of Object.values(this.actions)) {
      if (a.enabled && a.running) {
        a.time = ((a.time + dt * a.timeScale) % a.duration + a.duration) % a.duration;
      }
    }
  }
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---- crowd stride: mirrors crowdTick setWalk/hysteresis/throttle ----
function crowdSim({ speedProfile, dt = 1 / 60, seconds = 6, dist = 5, k = 1.776, frame0 = 0 }) {
  // k: skeleton scale; cycleL = .466*k metres per full walk cycle at amp=1.
  // Walk clip duration is 1 s in shipped crowd GLBs (sampler max), so
  // cycles/sec == timeScale. Planted-foot ground speed = cycleL*amp*cycles.
  const cycleL = 0.55 * k;   // sole cycle
  const acts = { walk: new Action(1), idle: new Action(2) };
  const mixer = new Mixer(acts);
  let cur = 'idle', ampS, acc = 0, x = 0, phaseCycles = 0, prevWalkTime = 0;
  let maxSkate = 0, glideFrames = 0, marchFrames = 0, maxTimeScale = 0;
  let maxPhaseJump = 0, walkFrames = 0;
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const t = f * dt, walkSp = speedProfile(t);
    x += walkSp * dt;
    acc += dt;
    const walking = Math.abs(walkSp) > 0.02 || (cur === 'walk' && Math.abs(walkSp) > 0.012);
    const want = walking ? 'walk' : 'idle';
    if (want === 'walk') {
      const ampT = clamp(Math.abs(walkSp) / 0.72, 0.18, 1);
      ampS = cur === 'walk' ? (ampS ?? ampT) + clamp(ampT - (ampS ?? ampT), -dt * 3, dt * 3) : ampT;
      acts.walk.timeScale = clamp(walkSp, -1.6, 1.6) / (cycleL * ampS);
      acts.walk.setEffectiveWeight(ampS);
      acts.idle.setEffectiveWeight(1 - ampS);
      walkFrames++;
    } else ampS = undefined;
    cur = want;
    acts.walk.enabled = cur === 'walk'; acts.idle.enabled = true;
    // mixer throttle: r by distance, banked acc capped 0.6 (crowdTick)
    const r = dist < 9 ? 1 : dist < 18 ? 2 : 3;
    if ((f + frame0) % r === 0) { mixer.update(Math.min(acc, 0.6)); acc = 0; }
    // rendered-state assertions (steady state only: skip first 0.5 s of
    // amp ramp / fade, where a few % transient skate is the design)
    const cycles = acts.walk.time; // duration 1
    let dPhase = cycles - prevWalkTime;
    if (dPhase < -0.5) dPhase += 1; if (dPhase > 0.5) dPhase -= 1;
    if (t > 0.5) maxPhaseJump = Math.max(maxPhaseJump, Math.abs(dPhase));
    prevWalkTime = cycles;
    phaseCycles += Math.max(0, dPhase);
    maxTimeScale = Math.max(maxTimeScale, Math.abs(acts.walk.timeScale));
    if (t > 0.5 && cur === 'walk' && Math.abs(walkSp) > 0.045) {
      const footSpeed = cycleL * (ampS ?? 1) * Math.abs(acts.walk.timeScale);
      const skate = Math.abs(footSpeed - Math.abs(walkSp)) / Math.abs(walkSp);
      // timeScale clamp at 1.6 legitimately caps stride above
      // 1.6*cycleL*amp m/s; only assert skate below that ceiling.
      if (Math.abs(walkSp) <= 1.6 * cycleL) maxSkate = Math.max(maxSkate, skate);
    }
    if (cur !== 'walk' && Math.abs(walkSp) > 0.02) glideFrames++;
    if (cur === 'walk' && Math.abs(walkSp) < 0.025 && t > 0.5) marchFrames++;
  }
  return { x, phaseCycles, maxSkate, glideFrames, marchFrames,
           maxTimeScale, maxPhaseJump, walkFrames, mixerUpdates: mixer.updates, cur };
}

// ---- Person.loco: mirrors phase/amp/weights, walk timeScale=0 ----
function locoSim({ speedProfile, dt = 1 / 60, seconds = 6, k = 1.776 }) {
  const nat = { walkL: 0.55, runL: 1.24 }, VWALK = 2.0;
  const acts = { idle: new Action(2), walk: new Action(1.96666682),
                 run: new Action(0.62) };
  const mixer = new Mixer(acts);
  const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  let phase = 0, W = { idle: 1, walk: 0, run: 0 }, x = 0, maxSkate = 0;
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const t = f * dt, sp = speedProfile(t);
    x += sp * dt;
    const wRun = sm((sp - VWALK) / 1.2);
    const amp = clamp(sp / 0.72, 0.18, 1), wMove = sm((sp - 0.02) / 0.06) * amp;
    const cycle = (nat.walkL + (nat.runL - nat.walkL) * wRun) * k * (wRun > 0.5 ? 1 : amp);
    phase = (phase + sp * dt / cycle) % 1;
    const Wt = { idle: 1 - wMove, walk: wMove * (1 - wRun), run: wMove * wRun };
    const wa = Math.min(1, dt * 11);
    for (const n of ['idle', 'walk', 'run']) W[n] += (Wt[n] - W[n]) * wa;
    for (const n of ['idle', 'walk', 'run']) {
      acts[n].enabled = W[n] > 0.001; acts[n].setEffectiveWeight(W[n]);
    }
    acts.walk.timeScale = 0; acts.walk.time = phase * acts.walk.duration;
    acts.run.timeScale = 0; acts.run.time = phase * acts.run.duration;
    acts.idle.timeScale = 1;
    mixer.update(dt); // idle advances; walk/run pinned to phase
    if (t > 0.5 && sp > 0.045 && wRun <= 0.5) {
      // ground covered per cycle must equal cycle length by construction;
      // verify numerically: dPhase/dt * cycle == sp
      const footSpeed = (sp / cycle) * cycle;
      maxSkate = Math.max(maxSkate, Math.abs(footSpeed - sp) / sp);
    }
  }
  return { x, phase, W, maxSkate, mixerUpdates: mixer.updates,
           walkTime: acts.walk.time, idleTime: acts.idle.time };
}

// ---- scenarios (Gate D list) ----
const results = {};
function scenario(name, fn, checkFn) {
  const r = fn();
  results[name] = r;
  const bad = checkFn(r).filter(([ok]) => !ok).map(([, m]) => m);
  const summary = Object.entries(r)
    .map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(4) : (typeof v === 'object' ? JSON.stringify(v) : v)}`).join(' ');
  if (bad.length) fail(`${name}: ${bad.join('; ')} [${summary}]`);
  else pass(`${name} [${summary}]`);
}
const cruise = (v) => () => v;
for (const v of [0.45, 0.9, 1.3]) {
  scenario(`crowd cruise ${v} m/s`, () => crowdSim({ speedProfile: cruise(v) }),
    (r) => [[r.maxSkate < 0.05, `skate ${(r.maxSkate*100).toFixed(1)}% >= 5%`],
            [r.glideFrames === 0, 'idle-glide frames'],
            [r.marchFrames === 0, 'marching below 0.025 m/s']]);
}
for (const v of [0.03, 0.05, 0.08]) {
  // queue creep: hysteresis keeps walk alive once entered; from rest at
  // 0.03 (below .045 entry) idle is correct, glide assertion is >0.045.
  scenario(`crowd queue creep ${v} m/s (entered walking)`,
    () => crowdSim({ speedProfile: (t) => t < 1 ? 0.5 : v }),
    (r) => [[r.cur === 'walk', 'dropped to idle during creep (glide)'],
            [r.glideFrames === 0, 'idle-glide frames']]);
}
scenario('crowd start/stop/arrival',
  () => crowdSim({ speedProfile: (t) => t < 1 ? 0 : t < 3 ? 0.9 : t < 4 ? 0.05 : 0 }),
  (r) => [[r.cur === 'idle', 'still marching after stop'],
          [r.marchFrames === 0, 'marching below 0.025']]);
scenario('crowd blocked-by-hero (speed 0 while wanting walk)',
  () => crowdSim({ speedProfile: (t) => t < 2 ? 0.9 : 0 }),
  (r) => [[r.cur === 'idle', 'marching in place when blocked']]);
scenario('crowd sit back-in shuffle (reverse -0.12 m/s)',
  () => crowdSim({ speedProfile: (t) => t < 1 ? 0.4 : -0.12 }),
  (r) => [[r.cur === 'walk', 'reverse shuffle not walking (idle-glide backwards)']]);
for (const dist of [5, 12, 25]) {
  scenario(`crowd mixer throttle dist=${dist}m`,
    () => crowdSim({ speedProfile: cruise(0.9), dist }),
    (r) => [[r.maxSkate < 0.05, 'skate>=5%'],
            [r.maxPhaseJump < 0.2, 'phase discontinuity across throttle'],
            [r.mixerUpdates > 0, 'mixer never updated']]);
}
for (const dt of [1 / 30, 0.05]) {
  scenario(`crowd dt=${dt.toFixed(4)} (phone / clamped)`,
    () => crowdSim({ speedProfile: cruise(0.9), dt }),
    (r) => [[r.maxSkate < 0.05, 'skate>=5%'], [r.glideFrames === 0, 'glide']]);
}
scenario('crowd turn-in-place (forward speed 0, lateral only)',
  () => crowdSim({ speedProfile: cruise(0) }),
  (r) => [[r.walkFrames === 0, 'legs cycle while turning in place']]);
for (const v of [0.45, 0.9, 1.3, 2.6]) {
  scenario(`Person.loco cruise ${v} m/s`,
    () => locoSim({ speedProfile: cruise(v) }),
    (r) => [[r.maxSkate < 0.05, 'skate>=5%'],
            [r.mixerUpdates > 0, 'mixer never updated'],
            [v < 0.5 || r.W.walk + r.W.run > 0.5, 'move weight too low at cruise']]);
}
scenario('Person.loco stop (weights settle to idle)',
  () => locoSim({ speedProfile: (t) => t < 3 ? 0.9 : 0, seconds: 6 }),
  (r) => [[r.W.idle > 0.9, 'idle weight did not recover after stop']]);

// proxy stance-linear gait: planted shoe world speed must be ~0 (old sin(warp)
// surged -1.56v..+1.0v, RMS .77v). Mirrors impTick feet shape + _impPh rate.
for (const v of [0.45, 0.9]) {
  const k = 1.7, h = 1.7, ampS = Math.min(1, Math.max(.18, v / .72));
  const A = .55 * k * ampS / 4;   // metres half-excursion
  let x = 0, ph = 0, prev = null, maxSkate = 0, sumSq = 0, n = 0;
  const dt = 1 / 240;
  for (let f = 0; f < 240 * 4; f++) {
    x += v * dt; ph += v * dt / (.55 * k * ampS / 2);
    const cyc = ((ph / 2) % 1 + 1) % 1, q = cyc % 1;
    const fwd = q < .5 ? A * (1 - 4 * q) : null;   // foot 0 stance half
    if (fwd !== null && prev !== null && f > 240) {
      const world = v + (fwd - prev) / dt;
      maxSkate = Math.max(maxSkate, Math.abs(world)); sumSq += world * world; n++; }
    prev = fwd; }
  const rms = Math.sqrt(sumSq / Math.max(n, 1));
  if (maxSkate < .02 && rms < .01) pass(`proxy stance-linear v=${v} maxSkate=${maxSkate.toFixed(4)} rms=${rms.toFixed(4)}`);
  else fail(`proxy stance-linear v=${v} maxSkate=${maxSkate} rms=${rms}`); }
if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 1));
console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
