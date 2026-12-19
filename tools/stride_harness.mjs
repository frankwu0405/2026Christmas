#!/usr/bin/env node
// Stride gate: NPC locomotion simulation with drift guards against src.html.
//
// Round-14 + sole-root sliding audit. The harness mirrors shipped formulas
// and FAILS if they drift:
//   * crowd: sole cycle .55*crK, shared gait phase, sole PCHIP warp,
//     amp slew/memory, turn shuffle, sit back-in suppression, hysteresis;
//   * Person.loco NPC branch: signed reverse, turn shuffle, dt*7 smoothing;
//     heroes keep sole formulas (guarded);
//   * proxy: stance-linear shoe travel, slewed amp + ramp compensation,
//     swing lift, hat-model cycle via CR_MODEL_H/crK.
// Planted-foot skate is measured numerically: foot offset rel body centre
// is amp*cycle*(.25-h), h=phase mod .5 (FK-linearised), so world foot
// velocity = body speed + d(offset)/dt. RMS over stance frames (foot
// switches excluded) must stay small through starts/stops/brakes/creep.
//
// Usage: node tools/stride_harness.mjs [--json]
// Exit 0 = all scenarios pass.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(REPO, 'street/src.html'), 'utf8');

const REQUIRED = [
  // crowd full model
  [/const fwdSp = locoSp\(e\), cycleL = \.55 \* crK\(e\)/, 'crowd cycleL=.55*crK sole (hat-model k)'],
  [/const CR_MODEL_H = \{ barista: 1\.0656/, 'CR_MODEL_H bbox table'],
  [/const ampT = clamp\(Math\.abs\(walkSp\) \/ \.72, \.18, 1\), amp0 = e\._ampS \?\? ampT/, 'crowd amp clamp + remembered amp'],
  [/e\._ampS = amp0 \+ clamp\(ampT - amp0, -dt \* 2\.2 \* mult, dt \* 2\.2 \* mult\)/, 'crowd amp slew 2.2/s'],
  [/rate \+= \(\(e\._impAmp - amp0\) \/ dt\) \* \(1 - 4 \* hh\) \/ \(4 \* e\._impAmp\)/, 'shared-phase amp-ramp compensation'],
  [/e\.acts\.walk\.time = warpPhase\(e\._wph\)/, 'crowd walk time=sole warpPhase(_wph)'],
  [/const WALK_WARP = \[\[0,0\],\[\.062,\.117\]/, 'sole WALK_WARP table'],
  [/const backSp = rawFwd < 0 && !e\._trans/, 'sit back-in reverse-cycle suppression'],
  [/const turnSp = \(!e\.clipNow && !e\.clipHold && e\.sitAmt < \.5\) \? \(e\._turnEff \|\| 0\) : 0/, 'crowd turn shuffle gate'],
  [/const walking = groundSp > \.02 \|\| \(e\.cur === 'walk' && groundSp > \.012\)/, 'walk hysteresis groundSp .02/.012'],
  [/e\._wph = \(\(\(e\._impPh \?\? e\.ph \* 3\) \/ 2\) % 1 \+ 1\) % 1; e\._ampS = e\._impAmp/, 'swap-in phase/amp resync'],
  [/e\._wph = \(\(\(e\._impPh/, 'full phase from shared gait phase'],
  [/e\.kind === 'crewCopy' \|\| e\._shuffle/, 'queue exact velocity exempt from EMA'],
  [/if \(Math\.abs\(fa\) > \.07\)/, 'lateral heading clamp .07 rad'],
  [/crTurn\(e, want, dt, 3\.0\)/, 'crMove turn rate 3.0'],
  // proxy gait
  [/const feet = \[0, 1\]\.map/, 'proxy stance-linear feet'],
  [/e\._impAmp = \(e\._impAmp \?\? ampT\) \+ clamp/, 'proxy slewed amp'],
  [/e\._impAmp = amp0 \+ clamp\(ampT - amp0, -dt \* 2, dt \* 2\)/, 'proxy amp slew 2/s'],
  [/rate \+= \(\(e\._impAmp - amp0\) \/ dt\) \* \(1 - 4 \* hh\) \/ \(4 \* e\._impAmp\)/, 'proxy amp-ramp compensation'],
  [/put\(impParts\.shoe, i \* 2 \+ sd, side \* \.095,/, 'proxy shoe at leg end'],
  [/const turnEff = e\._turnEff = clamp\(\(dt > 0 \? dRy \/ dt : 0\) \* \.16 - \.06, 0, \.55\)/, 'turn shuffle equivalent speed'],
  // Person.loco NPC branch + hero preservation
  [/const npc = !!this\.npcLoco/, 'Person.loco npc branch'],
  [/p\.npcLoco = true/, 'crew npcLoco set'],
  [/wMove = sm\(\(Math\.abs\(sp\) - \.005\) \/ \.03\) \* amp/, 'Person low-speed weight ramp'],
  [/const wa = Math\.min\(1, dt \* \(npc \? 7 : 11\)\)/, 'weight smoothing npc dt*7 hero dt*11'],
  [/const ampEff = Math\.max\(W\.walk, \.05\)/, 'ampEff divide guard .05'],
  [/dPhase \+= \(W\.walk - wWalk0\) \* \(\.25 - hh\)/, 'Person amp-ramp compensation'],
  [/this\.acts\.walk\.time = warpPhase\(this\.phase\)/, 'Person sole warp'],
  [/function crewLoco\(c, sp, dt\)/, 'crewLoco turn-shuffle driver'],
  [/crewLoco\(c, clamp\(c\.avx \* Math\.sin\(c\.ry\) \+ c\.avz \* Math\.cos\(c\.ry\)/, 'waiterSlide signed stride'],
  [/s\.dur = Math\.max\(dur, Math\.abs\(angDiff\(r0, t\)\) \/ 1\.7\)/, 'staffFace angle-scaled duration'],
  // unchanged infrastructure
  [/groundSp > \.02 \|\| e\.wantClip === 'walk'\) \? 1/, 'never throttle a moving mixer'],
  [/e\.d < 9 \? 1 : e\.d < 18 \? 2 : 3/, 'mixer throttle r=1/2/3'],
  [/e\.mixer\.update\(Math\.min\(e\.acc, \.6\)\); e\.acc = 0/, 'banked acc cap 0.6s'],
  [/const raw = clock\.getDelta\(\), dt = Math\.min\(raw, \.05\)/, 'frame dt clamp 0.05'],
  [/walkL: \.55, runL: 1\.24/, 'staff nat walkL=.55 sole runL=1.24'],
];
let failures = 0;
const fail = (msg) => { failures++; console.log(`FAIL ${msg}`); };
const pass = (msg) => console.log(`PASS ${msg}`);
for (const [re, name] of REQUIRED) {
  if (re.test(src)) pass(`src drift guard: ${name}`);
  else fail(`src drift guard: ${name} -- pattern gone, update harness`);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rms = (a) => a.length ? Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) : 0;

// ---- crowd full-model setWalk mirror ----
// profile(t) -> {sp, turn} signed forward speed + turn-shuffle equivalent.
function crowdSim({ profile, dt = 1 / 60, seconds = 6, k = 1.776 }) {
  const cycleL = 0.55 * k;   // sole cycle
  let cur = 'idle', ampS, phase = 0, x = 0, prevOff = null, prevH = 0;
  let walkFrames = 0, glideFrames = 0, marchFrames = 0, maxStep = 0;
  const skate = [];
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const t = f * dt, { sp = 0, turn = 0 } = profile(t);
    let walkSp = sp;
    if (turn > Math.abs(walkSp)) walkSp = turn;
    x += sp * dt;
    const walking = Math.abs(walkSp) > 0.02 || (cur === 'walk' && Math.abs(walkSp) > 0.012);
    if (walking) {
      const ampT = clamp(Math.abs(walkSp) / 0.72, 0.18, 1), amp0 = ampS ?? ampT;
      ampS = amp0 + clamp(ampT - amp0, -dt * 2, dt * 2);   // shared-phase amp slew
      let rate = clamp(walkSp, -1.6, 1.6) / (cycleL * ampS);
      if (walkSp > 0) { const hh = ((phase % 1) + 1) % 1 % 0.5; rate += ((ampS - amp0) / dt) * (1 - 4 * hh) / (4 * ampS); }
      const dPh = rate * dt;
      maxStep = Math.max(maxStep, Math.abs(dPh));
      phase += dPh;
      walkFrames++;
      const h = ((phase % 1) + 1) % 1 % 0.5;
      const off = ampS * cycleL * (0.25 - h);
      if (prevOff !== null && Math.abs(h - prevH) < 0.25 && t > 0.2)
        skate.push(sp + (off - prevOff) / dt);
      prevOff = off; prevH = h;
    } else {
      if (ampS !== undefined) ampS += clamp(0.18 - ampS, -dt * 1.5, dt * 1.5);
      prevOff = null;
    }
    cur = walking ? 'walk' : 'idle';
    if (cur !== 'walk' && Math.abs(sp) > 0.02) glideFrames++;
    if (cur === 'walk' && Math.abs(walkSp) < 0.012 && t > 0.5) marchFrames++;
  }
  return { x: +x.toFixed(3), phase: +phase.toFixed(3), cur, walkFrames,
           glideFrames, marchFrames, maxStep: +maxStep.toFixed(4),
           skateRMS: +rms(skate).toFixed(4),
           skateP95: +([...skate].map(Math.abs).sort((a, b) => a - b)[Math.floor(skate.length * 0.95)] || 0).toFixed(4) };
}

// ---- Person.loco NPC mirror ----
// profile(t) -> {sp, turnSp}
function locoSim({ profile, dt = 1 / 60, seconds = 6, k = 1.776 }) {
  const cycle = 0.55 * k;   // sole cycle
  const sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  let phase = 0, W = { idle: 1, walk: 0, run: 0 }, x = 0, prevOff = null, prevH = 0;
  const skate = [];
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const t = f * dt;
    let { sp = 0, turnSp = 0 } = profile(t);
    x += sp * dt;
    if (turnSp) {
      const tEff = turnSp * (1 - clamp(Math.abs(sp) / 0.3, 0, 1));
      if (tEff > Math.abs(sp)) sp = tEff;
    }
    const amp = clamp(Math.abs(sp) / 0.72, 0.18, 1);
    const wMove = sm((Math.abs(sp) - 0.005) / 0.03) * amp;
    const Wt = { idle: 1 - wMove, walk: wMove, run: 0 };
    const wa = Math.min(1, dt * 7), wWalk0 = W.walk;
    for (const n of ['idle', 'walk', 'run']) W[n] += (Wt[n] - W[n]) * wa;
    const ampEff = Math.max(W.walk, 0.05);
    let dPhase = sp * dt / (cycle * ampEff);
    if (sp > 0 && W.walk > 0.02) { const hh = ((phase % 0.5) + 0.5) % 0.5; dPhase += (W.walk - wWalk0) * (0.25 - hh) / Math.max(W.walk, 0.05); }
    phase += dPhase;
    const h = ((phase % 1) + 1) % 1 % 0.5;
    const off = W.walk * cycle * (0.25 - h);
    if (prevOff !== null && Math.abs(h - prevH) < 0.25 && t > 0.2 && W.walk > 0.02)
      skate.push((profile(t).sp || 0) + (off - prevOff) / dt);
    prevOff = off; prevH = h;
  }
  return { x: +x.toFixed(3), phase: +phase.toFixed(3),
           Wwalk: +W.walk.toFixed(3), Widle: +W.idle.toFixed(3),
           skateRMS: +rms(skate).toFixed(4) };
}

// ---- proxy triangular gait mirror ----
function proxySim({ profile, dt = 1 / 60, seconds = 6, k = 1.66 }) {
  const cyc = 0.55 * k;   // sole cycle
  let amp, phase = 0, x = 0, prevShoe = null, prevFp = 0;
  const skate = [];
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const t = f * dt, eff = profile(t);
    x += eff * dt;
    const ampT = clamp(Math.abs(eff) / 0.72, 0.18, 1), amp0 = amp ?? ampT;
    amp = amp0 + clamp(ampT - amp0, -dt * 2, dt * 2);
    if (Math.abs(eff) > 0.005 || Math.abs(amp - amp0) > 1e-4) {
      let rate = eff / (cyc * amp);
      if (eff > 0) {
        const hh = ((phase % 1) + 1) % 1 % 0.5;
        rate += ((amp - amp0) / dt) * (1 - 4 * hh) / (4 * amp);
      }
      phase += rate * dt;
    }
    const fp = ((phase % 1) + 1) % 1; // foot L phase; stance [0,.5]
    const tri = fp < 0.5 ? 1 - 4 * fp : -3 + 4 * fp;
    const shoe = x + tri * cyc * amp / 4;
    if (prevShoe !== null && fp > 0.02 && fp < 0.48 && Math.abs(fp - prevFp) < 0.25 && t > 0.2)
      skate.push((shoe - prevShoe) / dt);
    prevShoe = shoe; prevFp = fp;
  }
  return { x: +x.toFixed(3), phase: +phase.toFixed(3), skateRMS: +rms(skate).toFixed(4),
           skateMax: +Math.max(0, ...skate.map(Math.abs)).toFixed(4) };
}

const results = {};
function scenario(name, fn, checkFn) {
  const r = fn();
  results[name] = r;
  const bad = checkFn(r).filter(([ok]) => !ok).map(([, m]) => m);
  const summary = Object.entries(r).map(([k2, v]) => `${k2}=${v}`).join(' ');
  if (bad.length) fail(`${name}: ${bad.join('; ')} [${summary}]`);
  else pass(`${name} [${summary}]`);
}
const cruise = (v) => () => ({ sp: v });

for (const v of [0.45, 0.9, 1.3]) {
  scenario(`crowd cruise ${v} m/s`, () => crowdSim({ profile: cruise(v) }),
    (r) => [[r.skateRMS < 0.02, `skate RMS ${r.skateRMS}`],
            [r.glideFrames === 0, 'idle-glide'], [r.marchFrames === 0, 'marching']]);
}
for (const v of [0.03, 0.05, 0.08]) {
  scenario(`crowd queue creep ${v} m/s`, () => crowdSim({ profile: (t) => ({ sp: t < 1 ? 0.5 : v }) }),
    (r) => [[r.cur === 'walk', 'dropped to idle in creep'], [r.skateRMS < 0.05, `skate RMS ${r.skateRMS}`]]);
}
scenario('crowd start/stop/brake (shared-phase amp compensation)',
  () => crowdSim({ profile: (t) => ({ sp: t < 1 ? 0 : t < 3 ? 0.9 : t < 3.6 ? 0.25 : t < 4.2 ? 0.05 : 0 }) }),
  (r) => [[r.cur === 'idle', 'marching after stop'], [r.skateRMS < 0.06, `skate RMS ${r.skateRMS}`]]);
scenario('crowd queue pulses', () => crowdSim({
    profile: (t) => ({ sp: (t % 2) < 0.7 ? 0.35 : 0.02 }), seconds: 8 }),
  (r) => [[r.skateRMS < 0.06, `skate RMS ${r.skateRMS}`]]);
scenario('crowd reverse step-back -0.3 m/s',
  () => crowdSim({ profile: (t) => ({ sp: t < 1 ? 0.4 : -0.3 }) }),
  (r) => [[r.cur === 'walk', 'reverse not walking'], [r.phase < 0.6, 'phase did not reverse']]);
scenario('crowd sit back-in suppressed (sp forced 0)',
  () => crowdSim({ profile: () => ({ sp: 0 }) }),
  (r) => [[r.walkFrames === 0, 'legs cycle through back-in']]);
scenario('crowd turn-in-place shuffle then settle',
  () => crowdSim({ profile: (t) => ({ sp: 0, turn: t < 2 ? 0.32 : 0 }) }),
  (r) => [[r.walkFrames > 60, 'no shuffle steps while turning'],
          [r.cur === 'idle', 'still shuffling after turn'], [r.phase > 0.5, 'phase did not advance']]);
for (const dt of [1 / 30, 0.05]) {
  scenario(`crowd dt=${dt.toFixed(4)}`, () => crowdSim({ profile: cruise(0.9), dt }),
    (r) => [[r.skateRMS < 0.03, `skate RMS ${r.skateRMS}`], [r.maxStep < 0.1, 'phase jump']]);
}
scenario('crowd hat-model k (chef 1.66) cruise',
  () => crowdSim({ profile: cruise(0.9), k: 1.66 }),
  (r) => [[r.skateRMS < 0.02, `skate RMS ${r.skateRMS}`]]);

for (const v of [0.02, 0.03, 0.05]) {
  scenario(`Person NPC creep ${v} m/s (Santa/caroler arrival)`,
    () => locoSim({ profile: () => ({ sp: v }) }),
    (r) => [[r.skateRMS < 0.012, `skate RMS ${r.skateRMS}`], [r.Wwalk > 0.01, 'no walk weight at creep']]);
}
scenario('Person NPC cruise 0.88 (Santa)', () => locoSim({ profile: () => ({ sp: 0.88 }) }),
  (r) => [[r.skateRMS < 0.03, `skate RMS ${r.skateRMS}`], [r.Wwalk > 0.9, 'walk weight low']]);
scenario('Person NPC stop (amp-ramp compensation)',
  () => locoSim({ profile: (t) => ({ sp: t < 3 ? 0.9 : 0 }) }),
  (r) => [[r.Widle > 0.9, 'idle weight did not recover'], [r.skateRMS < 0.16, `skate RMS ${r.skateRMS}`]]);
scenario('Person NPC brake 0.9->0.2',
  () => locoSim({ profile: (t) => ({ sp: t < 3 ? 0.9 : 0.2 }) }),
  (r) => [[r.skateRMS < 0.1, `skate RMS ${r.skateRMS}`]]);
scenario('Person NPC reverse waiter slide -0.45 m/s',
  () => locoSim({ profile: (t) => ({ sp: t < 1 ? 0 : -0.45 }) }),
  (r) => [[r.phase < -0.5, 'phase did not reverse'], [r.Wwalk > 0.4, 'no reverse walk weight']]);
scenario('Person NPC turn shuffle (sp 0, turnSp .4)',
  () => locoSim({ profile: (t) => ({ sp: 0, turnSp: t < 2 ? 0.4 : 0 }) }),
  (r) => [[r.phase > 0.5, 'no shuffle phase'], [r.Widle > 0.9, 'did not settle']]);

scenario('proxy cruise 0.9 (stance-linear)', () => proxySim({ profile: () => 0.9 }),
  (r) => [[r.skateRMS < 0.01, `planted shoe RMS ${r.skateRMS}`], [r.skateMax < 0.03, `max ${r.skateMax}`]]);
scenario('proxy start/stop/brake', () => proxySim({
    profile: (t) => t < 1 ? 0 : t < 3 ? 0.9 : t < 3.6 ? 0.25 : 0 }),
  (r) => [[r.skateRMS < 0.03, `planted shoe RMS ${r.skateRMS}`]]);
scenario('proxy queue creep 0.05', () => proxySim({ profile: (t) => t < 1 ? 0.5 : 0.05 }),
  (r) => [[r.skateRMS < 0.02, `planted shoe RMS ${r.skateRMS}`]]);
scenario('proxy reverse -0.3', () => proxySim({ profile: () => -0.3 }),
  (r) => [[r.phase < -1, 'phase did not reverse']]);
scenario('proxy dt=0.05 cruise', () => proxySim({ profile: () => 0.9, dt: 0.05 }),
  (r) => [[r.skateRMS < 0.02, `planted shoe RMS ${r.skateRMS}`]]);

if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 1));
console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
