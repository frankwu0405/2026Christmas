#!/usr/bin/env node
// Stride gate: NPC locomotion simulation with drift guards against src.html.
//
// Round-14 + sole-root sliding audit, round-15 npcworld batch. The harness
// mirrors shipped formulas and FAILS if they drift:
//   * crowd: sole cycle .55*crK, shared gait phase, sole PCHIP warp, ONE
//     amp owner (gait loop slews _impAmp; proxy + full model read it),
//     turn shuffle (proxy feet step, not feet-together pivot), stop-settle
//     step to passing, sit back-in suppression, hysteresis;
//   * Person.loco NPC branch: signed reverse, turn shuffle, dt*7 smoothing,
//     stop-settle step, reverse amp-ramp compensation; heroes guarded;
//   * crew signed stride feeds (roamers/homeWalk/staffWalk/show-way);
//   * proxy: stance-linear shoe travel, ramp compensation both signs,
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
  [/e\._ampS = e\._impAmp \?\? clamp\(Math\.sqrt\(Math\.abs\(walkSp\) \/ \.72\), \.34, 1\)/, 'full model reads single-owner _impAmp sqrt-amp fallback (round19)'],
  [/const settling = e\._settling = Math\.abs\(eff\) <= \.005/, 'crowd stop-settle gate'],
  [/rate = clamp\(settleD \/ Math\.max\(dt, 1e-4\), -cap, cap\)/, 'crowd settle step rate cap'],
  [/if \(eff !== 0 && dt > 0\) rate \+= \(\(e\._impAmp - amp0\) \/ dt\) \* \(1 - 4 \* h0\) \/ \(4 \* e\._impAmp\)/, 'shared-phase amp-ramp compensation both signs'],
  [/const turnG = sitA < \.5 && \(!\(e\.clipNow \|\| e\.clipHold\) \|\| turnEff > \.07\) \? turnEff : 0/, 'gait turn shuffle under clip past .07 (round19: real turn steps, tweak pivots)'],
  [/e\.acts\.walk\.time = warpPhase\(e\._wph\)/, 'crowd walk time=sole warpPhase(_wph)'],
  [/const WALK_WARP = \[\[0,0\],\[\.062,\.117\]/, 'sole WALK_WARP table'],
  [/const backSp = rawFwd < 0 && !e\._trans/, 'sit back-in reverse-cycle suppression'],
  [/const turnSp = e\.sitAmt < \.5 && \(!\(e\.clipNow \|\| e\.clipHold\) \|\| \(e\._turnEff \|\| 0\) > \.07\) \? \(e\._turnEff \|\| 0\) : 0/, 'crowd turn shuffle gate (round19 clip threshold)'],
  [/const walking = groundSp > \.012 \|\| \(e\.cur === 'walk' && groundSp > \.008\) \|\| Math\.abs\(walkSp\) > \.012 \|\| e\._settling/, 'walk hysteresis creep .012 triggers (round19)'],
  [/e\._wph = \(\(\(e\._impPh \?\? e\.ph \* 3\) \/ 2\) % 1 \+ 1\) % 1; e\._ampS = e\._impAmp/, 'swap-in phase/amp resync'],
  [/e\._wph = \(\(\(e\._impPh/, 'full phase from shared gait phase'],
  [/e\.kind === 'crewCopy' \|\| e\._shuffle/, 'queue exact velocity exempt from EMA'],
  [/if \(Math\.abs\(fa\) > \.05\)/, 'lateral heading clamp .05 rad (round16: 7%->5% saturated lateral slide)'],
  [/e\.crew\.p\.phase !== e\._crewPh/, 'slim-copy phase sync gated on crew phase advancing (frozen crew phase must not freeze copy feet)'],
  [/if \(c\.p\) crewLoco\(c, locoSpSigned\(c\), dt\);   \/\/ loco even while capped out/, 'homeWalk loco runs capped-out (copy phase advances)'],
  [/if \(e\.clipNow \|\| e\.clipHold\) rate = Math\.min\(rate, 1\.4\)/, 'clip turn cap 1.4, shuffle past .8 rad/s (round19)'],
  [/const piv = c\.p && \(c\.p\.busy > 0 \|\| c\.p\.held\) \? \.65 : 2\.6/, 'crew gesture/sing pivot cap .65 rad/s (round19)'],
  [/c\.ry = c\.copy\.ry/, 'crew return inherits copy facing (no swap snap)'],
  [/const arcRate = clamp\(1\.5 \/ Math\.max\(e\.vel \|\| 0, \.5\), 1\.2, 3\.0\)/, 'crMove arc-yaw cap velocity-scaled (round17: 3.0 rad/s swept planted feet .51 m/s at cruise)'],
  [/crTurn\(e, want, dt, arcRate\)/, 'crMove main turn arc-capped'],
  [/crTurn\(e, Math\.atan2\(dx, dz\), dt, arcRate\)/, 'crMove waypoint turn arc-capped'],
  [/\(!e\.on \|\| !e\.obj\) && !e\.tourHold/, 'loading full model keeps proxy (no invisible-solid pop-in)'],
  [/want === 'walk' \? \.03 : e\.cur === 'walk' \? \.12/, 'clip->walk fade .03 (round19 excursion dilution)'],
  [/this\.acts\[this\.cur\]\.fadeOut\(\.06\)/, 'Person gesture->loco fade .06 (round19)'],
  [/crMove\(e, w\.leg\[0\], w\.leg\[1\], dt, 1\.05, w\.legs\.length \? \.3 : \.09\)/, 'dine waiter aisle nodes flow arr .3, final mark .09'],
  // proxy gait
  [/const feet = _impFeet/, 'proxy stance-linear feet (pooled, round18)'],
  [/if \(skipped\) impColors\(\);/, 'proxy colour re-compaction on stale-entry skip (round18)'],
  [/for \(const a of CR_HASH\.values\(\)\) a\.length = 0/, 'hash cell arrays pooled (round18)'],
  [/const nb = _crNb; nb\.length = 0/, 'crMove neighbour scratch pooled (round18)'],
  [/const crossers = typeof CROWD !== 'undefined' \? CROWD\.filter/, 'moveCars crossers hoisted out of per-car loop (round18)'],
  [/GOV\.ema < 16\.9/, 'governor promote only on 60fps headroom (round18 anti-oscillation)'],
  [/crMove\(e2, e2\.crossTz < 15 \? 2\.6 : -2\.6, e2\.crossTz/, 'crosser fixed keep-right lane target (round18)'],
  [/const ampS = e\._impAmp \?\? clamp\(Math\.sqrt\(sp \/ \.72\), \.34, 1\)/, 'proxy ampS = single-owner _impAmp sqrt fallback (round19)'],
  [/e\._impAmp = amp0 \+ clamp\(ampT - amp0, -dt \* 2, dt \* 2\)/, 'gait amp slew 2/s (only owner)'],
  [/put\(impParts\.shoe, i \* 2 \+ sd, side \* \.095,/, 'proxy shoe at leg end'],
  [/const turnEff = e\._turnEff = clamp\(\(dt > 0 \? dRy \/ dt : 0\) \* \.16 - \.06, 0, \.55\)/, 'turn shuffle equivalent speed'],
  // Person.loco NPC branch + hero preservation
  [/const npc = !!this\.npcLoco/, 'Person.loco npc branch'],
  [/p\.npcLoco = true/, 'crew npcLoco set'],
  [/wMove = sm\(\(Math\.abs\(sp\) - \.005\) \/ \.03\) \* amp/, 'Person low-speed weight ramp'],
  [/const wa = Math\.min\(1, dt \* \(npc \? 7 : 11\)\)/, 'weight smoothing npc dt*7 hero dt*11'],
  [/const ampEff = Math\.max\(W\.walk, \.05\)/, 'ampEff divide guard .05'],
  [/if \(sp !== 0 && W\.walk > \.02\) dPhase \+= \(W\.walk - wWalk0\) \* settleD/, 'Person amp-ramp compensation both signs'],
  [/const settling = npc && Math\.abs\(sp\) <= \.02 && this\.locoW && this\.locoW\.walk >= \.15/, 'Person NPC stop-settle gate'],
  [/function locoSpSigned\(e\)/, 'crew signed stride helper'],
  [/crewLoco\(c, locoSpSigned\(c\), dt\)/, 'crew signed stride feeds (roamer/homeWalk/staffWalk)'],
  [/this\.acts\.walk\.time = warpPhase\(this\.phase\)/, 'Person sole warp'],
  [/function crewLoco\(c, sp, dt\)/, 'crewLoco turn-shuffle driver'],
  [/crewLoco\(c, clamp\(c\.avx \* Math\.sin\(c\.ry\) \+ c\.avz \* Math\.cos\(c\.ry\)/, 'waiterSlide signed stride'],
  [/s\.dur = Math\.max\(dur, Math\.abs\(angDiff\(r0, t\)\) \/ \(c\.p && \(c\.p\.busy > 0 \|\| c\.p\.held\) \? \.8 : 1\.7\)\)/, 'staffFace angle-scaled duration (gesture pivot slower)'],
  // unchanged infrastructure
  [/groundSp > \.008 \|\| e\.wantClip === 'walk'\) \? 1/, 'never throttle a moving/creeping mixer (round19)'],
  [/e\.d < 9 \? 1 : e\.d < 18 \? 2 : 3/, 'mixer throttle r=1/2/3'],
  [/e\.mixer\.update\(Math\.min\(e\.acc, \.6\)\); e\.acc = 0/, 'banked acc cap 0.6s'],
  [/const raw = clock\.getDelta\(\), dt = Math\.min\(raw, \.05\)/, 'frame dt clamp 0.05'],
  [/walkL: \.55, runL: 1\.24/, 'staff nat walkL=.55 sole runL=1.24'],
  // round19 same-kind walk-vs-slide state coverage
  [/const ampT = Math\.abs\(eff\) > \.005 \? clamp\(Math\.sqrt\(Math\.abs\(eff\) \/ \.72\), \.34, 1\) : settling \? amp0 : \.34/, 'crowd sqrt amp floor .34 (creep legs visible, round19)'],
  [/const amp = npc \? clamp\(Math\.sqrt\(Math\.abs\(sp\) \/ \.72\), \.34, 1\) : clamp\(Math\.abs\(sp\) \/ \.72, \.18, 1\)/, 'Person NPC sqrt amp, hero linear unchanged (round19)'],
  [/let eff = Math\.abs\(fwd\) >= turnG \? \(e\._trans && fwd < 0 \? fwd \* \(1 - sitA\) : fwd\) : turnG/, 'sit travel forward full, back-in suppressed (round19)'],
  [/npc && Math\.abs\(sp\) > \.12/, 'Person NPC busy gesture cancels when body translates (round19)'],
  [/\(npc \? Math\.abs\(sp\) : sp\) < \(npc \? \.02 : \.05\)/, 'Person NPC held creep threshold .02, hero .05 (round19)'],
  [/e\._dispSp = Math\.min\(dsp, 1\.6\)/, 'measured-displacement walk trigger (concurrent 339762c kept)'],
  [/c\.copy\.obj\.visible = \(!on \|\| !c\.p\) && !!c\.copy\._live/, 'crewCopy single-owner _live cap (concurrent 339762c kept)'],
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

// ---- crowd gait-loop + full-model mirror (single amp owner) ----
// profile(t) -> {sp, turn} signed forward speed + turn-shuffle equivalent.
function crowdSim({ profile, dt = 1 / 60, seconds = 6, k = 1.776 }) {
  const cycleL = 0.55 * k;   // sole cycle
  let cur = 'idle', ampS, phase = 0.25, x = 0, prevOff = null, prevH = 0;   // start settled at passing
  let walkFrames = 0, glideFrames = 0, marchFrames = 0, maxStep = 0, settleFrames = 0, maxExc = 0;
  const skate = [];
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const t = f * dt, { sp = 0, turn = 0 } = profile(t);
    let eff = sp;
    if (turn > Math.abs(eff)) eff = turn;
    x += sp * dt;
    const h0 = ((phase % 1) + 1) % 1 % 0.5, settleD = 0.25 - h0;
    const amp0 = ampS ?? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.34, 1);
    const settling = Math.abs(eff) <= 0.005 && amp0 >= 0.18 && Math.abs(settleD) > 0.02;
    if (settling) settleFrames++;
    const ampT = Math.abs(eff) > 0.005 ? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.34, 1) : settling ? amp0 : 0.34;
    ampS = amp0 + clamp(ampT - amp0, -dt * 2, dt * 2);   // gait loop: only amp owner
    if (Math.abs(eff) > 0.005 || settling || Math.abs(ampS - amp0) > 1e-4) {
      let rate;
      if (settling) { const cap = 0.35 / (cycleL * Math.max(ampS, 0.18)); rate = clamp(settleD / dt, -cap, cap); }
      else { rate = clamp(eff, -1.6, 1.6) / (cycleL * ampS);
        if (eff !== 0) rate += ((ampS - amp0) / dt) * (1 - 4 * h0) / (4 * ampS); }
      maxStep = Math.max(maxStep, Math.abs(rate * dt));
      phase += rate * dt;
    }
    const walking = Math.abs(sp) > 0.012 || (cur === 'walk' && Math.abs(sp) > 0.008) || Math.abs(eff) > 0.012 || settling;
    if (walking) walkFrames++;
    const h = ((phase % 1) + 1) % 1 % 0.5;
    const off = ampS * cycleL * (0.25 - h);
    maxExc = Math.max(maxExc, Math.abs(off));
    if (prevOff !== null && Math.abs(h - prevH) < 0.25 && t > 0.2 && Math.abs(sp) > 0.02)
      skate.push(sp + (off - prevOff) / dt);   // planted skate only while body translates (settle/turn shoe motion is stepping)
    prevOff = off; prevH = h;
    cur = walking ? 'walk' : 'idle';
    if (cur !== 'walk' && Math.abs(sp) > 0.02) glideFrames++;
    if (cur === 'walk' && Math.abs(eff) < 0.012 && !settling && t > 0.5) marchFrames++;
  }
  const hEnd = ((phase % 1) + 1) % 1 % 0.5;
  return { x: +x.toFixed(3), phase: +phase.toFixed(3), cur, walkFrames,
           glideFrames, marchFrames, maxStep: +maxStep.toFixed(4), settleFrames,
           maxExc: +maxExc.toFixed(3), finalOff: +(ampS * cycleL * (0.25 - hEnd)).toFixed(3),
           skateRMS: +rms(skate).toFixed(4),
           skateP95: +([...skate].map(Math.abs).sort((a, b) => a - b)[Math.floor(skate.length * 0.95)] || 0).toFixed(4) };
}

// ---- Person.loco NPC mirror ----
// profile(t) -> {sp, turnSp}
function locoSim({ profile, dt = 1 / 60, seconds = 6, k = 1.776 }) {
  const cycle = 0.55 * k;   // sole cycle
  const sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  let phase = 0.25, W = { idle: 1, walk: 0, run: 0 }, x = 0, prevOff = null, prevH = 0, settleFrames = 0;   // start settled at passing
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
    const amp = clamp(Math.sqrt(Math.abs(sp) / 0.72), 0.34, 1);   // NPC sqrt amp (round19)
    const wMove = sm((Math.abs(sp) - 0.005) / 0.03) * amp;
    const h0 = ((phase % 0.5) + 0.5) % 0.5, settleD = 0.25 - h0;
    const settling = Math.abs(sp) <= 0.02 && W.walk >= 0.15 && Math.abs(settleD) > 0.02;
    if (settling) settleFrames++;
    const Wt = settling ? { idle: 1 - W.walk, walk: W.walk, run: 0 } : { idle: 1 - wMove, walk: wMove, run: 0 };
    const wa = Math.min(1, dt * 7), wWalk0 = W.walk;
    for (const n of ['idle', 'walk', 'run']) W[n] += (Wt[n] - W[n]) * wa;
    const ampEff = Math.max(W.walk, 0.05);
    let dPhase;
    if (settling) { const cap = 0.35 / (cycle * Math.max(W.walk, 0.18)); dPhase = clamp(settleD, -cap * dt, cap * dt); }
    else { dPhase = sp * dt / (cycle * ampEff);
      if (sp !== 0 && W.walk > 0.02) dPhase += (W.walk - wWalk0) * settleD / Math.max(W.walk, 0.05); }
    phase += dPhase;
    const h = ((phase % 1) + 1) % 1 % 0.5;
    const off = W.walk * cycle * (0.25 - h);
    if (prevOff !== null && Math.abs(h - prevH) < 0.25 && t > 0.2 && W.walk > 0.02 && Math.abs(profile(t).sp || 0) > 0.02)
      skate.push((profile(t).sp || 0) + (off - prevOff) / dt);
    prevOff = off; prevH = h;
  }
  const hEnd = ((phase % 1) + 1) % 1 % 0.5;
  return { x: +x.toFixed(3), phase: +phase.toFixed(3),
           Wwalk: +W.walk.toFixed(3), Widle: +W.idle.toFixed(3), settleFrames,
           finalOff: +(W.walk * cycle * (0.25 - hEnd)).toFixed(3),
           skateRMS: +rms(skate).toFixed(4) };
}

// ---- proxy triangular gait mirror ----
function proxySim({ profile, dt = 1 / 60, seconds = 6, k = 1.66 }) {
  const cyc = 0.55 * k;   // sole cycle
  let amp, phase = 0.25, x = 0, prevShoe = null, prevFp = 0, settleFrames = 0, maxExc = 0;   // start settled at passing
  const skate = [];
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const t = f * dt, eff = profile(t);
    x += eff * dt;
    const h0 = ((phase % 1) + 1) % 1 % 0.5, settleD = 0.25 - h0;
    const amp0 = amp ?? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.34, 1);
    const settling = Math.abs(eff) <= 0.005 && amp0 >= 0.18 && Math.abs(settleD) > 0.02;
    if (settling) settleFrames++;
    const ampT = Math.abs(eff) > 0.005 ? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.34, 1) : settling ? amp0 : 0.34;
    amp = amp0 + clamp(ampT - amp0, -dt * 2, dt * 2);   // single owner; impTick reads amp as ampS
    if (Math.abs(eff) > 0.005 || settling || Math.abs(amp - amp0) > 1e-4) {
      let rate;
      if (settling) { const cap = 0.35 / (cyc * Math.max(amp, 0.18)); rate = clamp(settleD / dt, -cap, cap); }
      else { rate = eff / (cyc * amp);
        if (eff !== 0) rate += ((amp - amp0) / dt) * (1 - 4 * h0) / (4 * amp); }
      phase += rate * dt;
    }
    const fp = ((phase % 1) + 1) % 1; // foot L phase; stance [0,.5]
    const tri = fp < 0.5 ? 1 - 4 * fp : -3 + 4 * fp;
    const shoe = x + tri * cyc * amp / 4; maxExc = Math.max(maxExc, Math.abs(tri * cyc * amp / 4));
    if (prevShoe !== null && fp > 0.02 && fp < 0.48 && Math.abs(fp - prevFp) < 0.25 && t > 0.2 && Math.abs(eff) > 0.02)
      skate.push((shoe - prevShoe) / dt);
    prevShoe = shoe; prevFp = fp;
  }
  const fpEnd = ((phase % 1) + 1) % 1, triEnd = fpEnd < 0.5 ? 1 - 4 * fpEnd : -3 + 4 * fpEnd;
  return { x: +x.toFixed(3), phase: +phase.toFixed(3), skateRMS: +rms(skate).toFixed(4),
           skateMax: +Math.max(0, ...skate.map(Math.abs)).toFixed(4), settleFrames,
           maxExc: +maxExc.toFixed(3), finalShoeOff: +(triEnd * cyc * amp / 4).toFixed(3) };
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
          [r.maxExc > 0.08, `proxy/full shoe excursion ${r.maxExc} (feet-together pivot if ~0)`],
          [r.cur === 'idle', 'still shuffling after turn'], [r.phase > 0.5, 'phase did not advance'],
          [Math.abs(r.finalOff) < 0.02, `feet not together after settle, off ${r.finalOff}`]]);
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
scenario('Person NPC stop (settle step to passing, then idle)',
  () => locoSim({ profile: (t) => ({ sp: t < 3 ? 0.9 : 0 }) }),
  (r) => [[r.Widle > 0.9, 'idle weight did not recover'], [r.skateRMS < 0.02, `skate RMS ${r.skateRMS}`],
          [Math.abs(r.finalOff) < 0.02, `feet not together after settle, off ${r.finalOff}`]]);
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
scenario('proxy start/stop/brake + settle', () => proxySim({
    profile: (t) => t < 1 ? 0 : t < 3 ? 0.9 : t < 3.6 ? 0.25 : 0 }),
  (r) => [[r.skateRMS < 0.03, `planted shoe RMS ${r.skateRMS}`],
          [Math.abs(r.finalShoeOff) < 0.02, `shoes not together after settle, off ${r.finalShoeOff}`]]);
scenario('proxy queue creep 0.05', () => proxySim({ profile: (t) => t < 1 ? 0.5 : 0.05 }),
  (r) => [[r.skateRMS < 0.02, `planted shoe RMS ${r.skateRMS}`]]);
scenario('proxy reverse -0.3', () => proxySim({ profile: () => -0.3 }),
  (r) => [[r.phase < -1, 'phase did not reverse']]);
scenario('proxy dt=0.05 cruise', () => proxySim({ profile: () => 0.9, dt: 0.05 }),
  (r) => [[r.skateRMS < 0.02, `planted shoe RMS ${r.skateRMS}`]]);

if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 1));
// round16: slim copy walking a lane while crew phase is FROZEN (capped-out
// homeWalk/standing): old per-frame phase reset netted 0 phase advance over
// the whole lane (frozen split feet gliding); gated sync lets the gait loop
// advance it. Mirror both.
scenario('slim-copy frozen crew phase (round16 gate)', () => {
  const dt = 1 / 60, sp = 1.0, cycleL = 0.55 * 1.776;
  let oldPh = 0.3, newPh = 0.3, crewPh = 0.15, lastCrew = undefined, x = 0;
  for (let f = 0; f < 360; f++) { x += sp * dt;
    oldPh = crewPh * 2 + (sp / (cycleL * 1)) * 2 * dt;            // reset + one gait frame, every frame
    if (crewPh !== lastCrew) { lastCrew = crewPh; newPh = crewPh * 2; }
    newPh += (sp / (cycleL * 1)) * 2 * dt; }                      // gait loop owns it
  return { x: +x.toFixed(2), oldAdvance: +(oldPh - 0.3).toFixed(3),
           newAdvance: +(newPh - 0.3).toFixed(2), latFrac05: +Math.sin(0.05).toFixed(4) };
}, (r) => [[Math.abs(r.oldAdvance) < 0.05, 'old reset should net ~0 (bug mirror)'],
           [r.newAdvance > 5, `gated copy phase advance ${r.newAdvance} over 6 m lane`],
           [r.latFrac05 < 0.051, 'lateral clamp fraction']]);

// round17: arc-yaw planted-foot sweep. Root yaw omega sweeps the planted
// foot sideways at omega*r (r~.17 m shoe offset); old flat 3.0 rad/s at
// cruise = .51 m/s sweep, 43 deg yaw inside one .25 s stance. Velocity-
// scaled cap 1.5/vel: ~1.6 rad/s at .95 m/s, rising as cos(diff) slows a
// turn-first start. Mirror heading/speed/step-direction-clamp dynamics.
scenario('arc-yaw cap (round17)', () => {
  const sim = (capFn, err0, sp = 0.95, dt = 1 / 60) => {
    let ry = 0, vel = sp, t = 0, lat = 0, maxOm = 0, x = 0, z = 0;
    for (let f = 0; f < 600; f++) { t += dt; const diff = err0 - ry;
      const step = clamp(diff, -capFn(vel) * dt, capFn(vel) * dt); ry += step;
      maxOm = Math.max(maxOm, Math.abs(step) / dt);
      vel += clamp(sp * clamp(.25 + .75 * Math.cos(diff), .1, 1) - vel, -2.6 * dt, dt);
      const a = ry + clamp(err0 - ry, -.05, .05);
      x += Math.sin(a) * vel * dt; z += Math.cos(a) * vel * dt;
      lat += Math.abs(Math.sin(clamp(err0 - ry, -.05, .05))) * vel * dt;
      if (Math.abs(err0 - ry) < .01 && f > 10) break; }
    return { t, lat, maxOm, sweepSp: maxOm * .17 }; };
  const cap = v => clamp(1.5 / Math.max(v, .5), 1.2, 3.0);
  const old66 = sim(() => 3.0, 1.15), new66 = sim(cap, 1.15), new23 = sim(cap, .4);
  const corner = capFn => { let ry = 0, vel = .95, x = 0, z = 0, over = 0, dt = 1 / 60;
    for (let f = 0; f < 900; f++) { const want = Math.atan2(20 - x, -z);
      const diff = ((want - ry + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      ry += clamp(diff, -capFn(vel) * dt, capFn(vel) * dt);
      vel += clamp(.95 * clamp(.25 + .75 * Math.cos(diff), .1, 1) - vel, -2.6 * dt, dt);
      const a = ry + clamp(diff, -.05, .05); x += Math.sin(a) * vel * dt; z += Math.cos(a) * vel * dt;
      over = Math.max(over, Math.abs(z)); if (x > 19) break; } return over; };
  return { oldSweep: +old66.sweepSp.toFixed(2), newSweep: +(cap(.95) * .17).toFixed(2), maxOm66: +new66.maxOm.toFixed(2),   // cruise sweep at .95 m/s; maxOm66 rises only as cos(diff) slows the turn-first start
    align66Old: +old66.t.toFixed(2), align66New: +new66.t.toFixed(2),
    lat66New: +new66.lat.toFixed(3), align23New: +new23.t.toFixed(2),
    cornerOld: +corner(() => 3).toFixed(2), cornerNew: +corner(cap).toFixed(2) };
}, (r) => [[r.newSweep < .3, `cruise planted sweep ${r.newSweep} m/s (old ${r.oldSweep})`],
  [r.align66New < .85, `66deg align ${r.align66New}s (old ${r.align66Old})`],
  [r.lat66New < .04, `lateral during align ${r.lat66New} m`],
  [r.cornerNew < .45, `corner overshoot ${r.cornerNew} m (old ${r.cornerOld})`]]);

// round18: stale impList colour shift + governor oscillation mirrors.
scenario('proxy colour compaction + GOV hysteresis (round18)', () => {
  // 72 proxies, entry 5's full model lands between picks: matrices compact
  // to 71 write slots; old colours stayed at impList index -> 66 people
  // wore the previous person's colours for up to .3 s. New: recolour at
  // compacted index same frame -> 0 mismatched.
  const list = Array.from({length: 72}, (_, i) => i), skip = 5;
  const oldMismatch = list.filter(i => i > skip).length;
  const compact = list.filter(i => i !== skip);
  const newMismatch = compact.filter((person, w) => person !== compact[w]).length;
  // GOV: demoted tier runs 17.5 ms, promoted runs 24 ms. Old promote
  // threshold 18.2 -> cycle down(2s slow)/up(5s fast) forever; new 16.9
  // -> stays demoted (stable), promotes only if demoted tier hits <16.9.
  const gov = (promoteMs, demotedMs, promotedMs = 24) => { let tier = 1, slow = 0, fast = 0, changes = 0;
    for (let sec = 0; sec < 120; sec++) { const ema = tier ? demotedMs : promotedMs;
      if (ema > 22.2) { fast = 0; if (++slow >= 2 && tier < 3) { tier++; slow = 0; changes++; } }
      else if (ema < promoteMs) { slow = 0; if (++fast >= 5 && tier > 0) { tier--; fast = 0; changes++; } }
      else slow = fast = 0; }
    return { tier, changes }; };
  const oldGov = gov(18.2, 17.5), newGov = gov(16.9, 17.5), newGovFast = gov(16.9, 15.5, 16.0);
  return { oldMismatch, newMismatch, oldGovChanges: oldGov.changes,
    newGovChanges: newGov.changes, newGovTier: newGov.tier, fastTier: newGovFast.tier };
}, (r) => [[r.oldMismatch === 66, `old colour-shift count ${r.oldMismatch}`],
  [r.newMismatch === 0, `new colour mismatches ${r.newMismatch}`],
  [r.oldGovChanges > 10, `old GOV should oscillate, changes ${r.oldGovChanges}/120s`],
  [r.newGovChanges === 0 && r.newGovTier === 1, `new GOV stable demoted, changes ${r.newGovChanges}`],
  [r.fastTier === 0, 'new GOV still promotes on real headroom']]);


// round19: same-kind walk-vs-slide state coverage. Frank: some of a kind walk,
// some slide, walk loop seemingly not triggered. Cruise was always correct;
// the sliding individuals were in low-amp / gated states the cruise harness
// never enumerated: queue/arrival/follow creep (linear amp .18-.28, walk
// weight diluted by idle, excursion +-4-7 cm), creep .012-.02 under the want
// threshold (idle/clip while translating), real turns under a work clip
// (shuffle gated off, planted pivot), sit/stand forward travel scaled by
// 1-sitA (phase half-rate, .25 m/s skate). Mirror shipped vs fixed formulas.
scenario('same-kind walk-vs-slide states (round19)', () => {
  const cycle = 0.55 * 1.776;
  const ampOld = e => clamp(Math.abs(e) / .72, .18, 1);
  const ampNew = e => clamp(Math.sqrt(Math.abs(e) / .72), .34, 1);
  const exc = (ampFn, sp) => ampFn(sp) * cycle / 4;   // +- sole excursion, walk weight = amp
  // sit travel: body fwd .5, sitA .5: old eff .25 (phase half rate), new eff .5
  const sitSkateOld = Math.abs(.5 - .25), sitSkateNew = Math.abs(.5 - .5);
  // clip turn omega 1.4: old turnG gated 0 (pivot tangential .17*1.0 cap),
  // new turnEff .164 > .07 shuffle-steps, want=walk
  const turnEff = clamp(1.4 * .16 - .06, 0, .55);
  return { cruiseExc: +exc(ampNew, .9).toFixed(3),
    creep05Old: +exc(ampOld, .05).toFixed(3), creep05New: +exc(ampNew, .05).toFixed(3),
    follow15Old: +exc(ampOld, .15).toFixed(3), follow15New: +exc(ampNew, .15).toFixed(3),
    arrival30Old: +exc(ampOld, .3).toFixed(3), arrival30New: +exc(ampNew, .3).toFixed(3),
    creep015WantOld: .015 > .02 ? 1 : 0, creep015WantNew: .015 > .012 ? 1 : 0,
    sitSkateOld, sitSkateNew, clipTurnEff: +turnEff.toFixed(3),
    cadence30New: +(2 * .3 / (cycle * ampNew(.3))).toFixed(2) };
}, (r) => [[r.cruiseExc > .23, 'cruise excursion unchanged'],
  [r.creep05Old < .05 && r.creep05New > .08, `queue creep excursion old ${r.creep05Old} new ${r.creep05New}`],
  [r.follow15New > r.follow15Old * 1.4, 'follow excursion up >40%'],
  [r.arrival30New > .14, 'arrival excursion visible'],
  [r.creep015WantOld === 0 && r.creep015WantNew === 1, 'creep .015 now triggers walk'],
  [r.sitSkateOld > .2 && r.sitSkateNew === 0, 'sit travel skate removed'],
  [r.clipTurnEff > .07, 'clip turn shuffle triggers'],
  [r.cadence30New > .8 && r.cadence30New < 1.3, `arrival cadence ${r.cadence30New} steps/s readable`]]);

console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
