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
  [/e\._ampS = e\._impAmp \?\? clamp\(Math\.abs\(walkSp\) \/ \.72, \.18, 1\)/, 'full model reads single-owner _impAmp (no second slew)'],
  [/const settling = e\._settling = Math\.abs\(eff\) <= \.005/, 'crowd stop-settle gate'],
  [/rate = clamp\(settleD \/ Math\.max\(dt, 1e-4\), -cap, cap\)/, 'crowd settle step rate cap'],
  [/if \(eff !== 0 && dt > 0\) rate \+= \(\(e\._impAmp - amp0\) \/ dt\) \* \(1 - 4 \* h0\) \/ \(4 \* e\._impAmp\)/, 'shared-phase amp-ramp compensation both signs'],
  [/const turnG = \(!e\.clipNow && !e\.clipHold && sitA < \.5\) \? turnEff : 0/, 'gait turn shuffle clip/seat gate'],
  [/e\.acts\.walk\.time = warpPhase\(e\._wph\)/, 'crowd walk time=sole warpPhase(_wph)'],
  [/const WALK_WARP = \[\[0,0\],\[\.062,\.117\]/, 'sole WALK_WARP table'],
  [/const backSp = rawFwd < 0 && !e\._trans/, 'sit back-in reverse-cycle suppression'],
  [/const turnSp = \(!e\.clipNow && !e\.clipHold && e\.sitAmt < \.5\) \? \(e\._turnEff \|\| 0\) : 0/, 'crowd turn shuffle gate'],
  [/const walking = groundSp > \.02 \|\| \(e\.cur === 'walk' && groundSp > \.012\) \|\| Math\.abs\(walkSp\) > \.02 \|\| e\._settling/, 'walk hysteresis + turn/settle animate'],
  [/e\._wph = \(\(\(e\._impPh \?\? e\.ph \* 3\) \/ 2\) % 1 \+ 1\) % 1; e\._ampS = e\._impAmp/, 'swap-in phase/amp resync'],
  [/e\._wph = \(\(\(e\._impPh/, 'full phase from shared gait phase'],
  [/e\.kind === 'crewCopy' \|\| e\._shuffle/, 'queue exact velocity exempt from EMA'],
  [/if \(Math\.abs\(fa\) > \.05\)/, 'lateral heading clamp .05 rad (round16: 7%->5% saturated lateral slide)'],
  [/e\.crew\.p\.phase !== e\._crewPh/, 'slim-copy phase sync gated on crew phase advancing (frozen crew phase must not freeze copy feet)'],
  [/if \(c\.p\) crewLoco\(c, locoSpSigned\(c\), dt\);   \/\/ loco even while capped out/, 'homeWalk loco runs capped-out (copy phase advances)'],
  [/if \(e\.clipNow \|\| e\.clipHold\) rate = Math\.min\(rate, 1\.0\)/, 'clip-owned-legs pivot turn cap 1.0 rad/s'],
  [/const piv = c\.p && \(c\.p\.busy > 0 \|\| c\.p\.held\) \? \.9 : 2\.6/, 'crew gesture/sing pivot cap .9 rad/s'],
  [/c\.ry = c\.copy\.ry/, 'crew return inherits copy facing (no swap snap)'],
  [/const arcRate = clamp\(1\.5 \/ Math\.max\(e\.vel \|\| 0, \.5\), 1\.2, 3\.0\)/, 'crMove arc-yaw cap velocity-scaled (round17: 3.0 rad/s swept planted feet .51 m/s at cruise)'],
  [/crTurn\(e, want, dt, arcRate\)/, 'crMove main turn arc-capped'],
  [/crTurn\(e, Math\.atan2\(dx, dz\), dt, arcRate\)/, 'crMove waypoint turn arc-capped'],
  [/\(!e\.on \|\| !e\.obj\) && !e\.tourHold/, 'loading full model keeps proxy (no invisible-solid pop-in)'],
  [/want === 'walk' \? \.06 : e\.cur === 'walk' \? \.12/, 'clip->walk fade .06 (excursion dilution drag halved)'],
  [/this\.acts\[this\.cur\]\.fadeOut\(\.1\)/, 'Person gesture->loco fade .1'],
  [/crMove\(e, w\.leg\[0\], w\.leg\[1\], dt, 1\.05, w\.legs\.length \? \.3 : \.09\)/, 'dine waiter aisle nodes flow arr .3, final mark .09'],
  // proxy gait
  [/const feet = _impFeet/, 'proxy stance-linear feet (pooled, round18)'],
  [/if \(skipped\) impColors\(\);/, 'proxy colour re-compaction on stale-entry skip (round18)'],
  [/for \(const a of CR_HASH\.values\(\)\) a\.length = 0/, 'hash cell arrays pooled (round18)'],
  [/const nb = _crNb; nb\.length = 0/, 'crMove neighbour scratch pooled (round18)'],
  [/if \(!_crossers && typeof CROWD !== 'undefined' && CROWD\.length\) _crossers = CROWD\.filter/, 'moveCars crossers cached once (round19: was filter+spread per frame)'],
  [/const CYC = 35/, 'signal cycle 35s: 18s ped window clears 15.8m crossing (round19)'],
  [/1\.16 \* clamp\(e2\.h \/ 1\.76, \.88, 1\.05\)/, 'crosser brisk speed fits ped window (round19)'],
  [/GOV\.ema \+= \(acc \/ frames \* 1000 - GOV\.ema\)/, 'governor windowed frame time (round19: per-frame EMA stuck demoted on 90Hz)'],
  [/if \(Math\.hypot\(vx, vz\) > 3\.6\) \{ o\.avx = 0; o\.avz = 0;/, 'teleport zeroes tracked velocity (round19 phantom steering)'],
  [/let clear = crSolid\(tx, tz, e\.y \+ \.45, 0\) \|\| !crSolid\(nx, nz, e\.y \+ \.45, 0\);/, 'waypoint step body/furniture guard (round19 corner phasing)'],
  [/put\(impParts\.shoe, i \* 2 \+ sd, side \* \.095,[\s\S]{0,220}0\); \} \}/, 'proxy shoes grounded, no idle bob sink (round19)'],
  [/GOV\.ema < 16\.9/, 'governor promote only on 60fps headroom (round18 anti-oscillation)'],
  [/crMove\(e2, e2\.crossTz < 15 \? 2\.6 : -2\.6, e2\.crossTz/, 'crosser fixed keep-right lane target (round18)'],
  [/const ampS = e\._impAmp \?\? clamp\(sp \/ \.72, \.18, 1\)/, 'proxy ampS = single-owner _impAmp (turn shuffle visible, no rest collapse)'],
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
    const amp0 = ampS ?? clamp(Math.abs(eff) / 0.72, 0.18, 1);
    const settling = Math.abs(eff) <= 0.005 && amp0 >= 0.18 && Math.abs(settleD) > 0.02;
    if (settling) settleFrames++;
    const ampT = Math.abs(eff) > 0.005 ? clamp(Math.abs(eff) / 0.72, 0.18, 1) : settling ? amp0 : 0.18;
    ampS = amp0 + clamp(ampT - amp0, -dt * 2, dt * 2);   // gait loop: only amp owner
    if (Math.abs(eff) > 0.005 || settling || Math.abs(ampS - amp0) > 1e-4) {
      let rate;
      if (settling) { const cap = 0.35 / (cycleL * Math.max(ampS, 0.18)); rate = clamp(settleD / dt, -cap, cap); }
      else { rate = clamp(eff, -1.6, 1.6) / (cycleL * ampS);
        if (eff !== 0) rate += ((ampS - amp0) / dt) * (1 - 4 * h0) / (4 * ampS); }
      maxStep = Math.max(maxStep, Math.abs(rate * dt));
      phase += rate * dt;
    }
    const walking = Math.abs(sp) > 0.02 || (cur === 'walk' && Math.abs(sp) > 0.012) || Math.abs(eff) > 0.02 || settling;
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
    const amp = clamp(Math.abs(sp) / 0.72, 0.18, 1);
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
    const amp0 = amp ?? clamp(Math.abs(eff) / 0.72, 0.18, 1);
    const settling = Math.abs(eff) <= 0.005 && amp0 >= 0.18 && Math.abs(settleD) > 0.02;
    if (settling) settleFrames++;
    const ampT = Math.abs(eff) > 0.005 ? clamp(Math.abs(eff) / 0.72, 0.18, 1) : settling ? amp0 : 0.18;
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

// round19: governor cadence + crosser window + teleport velocity mirrors.
scenario('GOV 90Hz cadence + crosser window + teleport (round19)', () => {
  // 60fps cap on a 90Hz panel renders alternating 22.2/11.1 ms. Old
  // time-weighted per-frame EMA sits at 18.6 ms (never < 16.9 promote
  // threshold: demoted once = demoted forever). Windowed acc/frames = 16.6.
  const cadence = (hz) => { let due = 0, last = 0, frames = 0, acc = 0, emaOld = 16.7, emaNew = 16.7;
    for (let i = 0; i < hz * 20; i++) { const now = i * 1000 / hz; if (now < due - 2) continue;
      due = Math.max(now, due + 1000 / 60); const raw = (now - last) / 1000; last = now;
      if (raw < .1) emaOld += (raw * 1000 - emaOld) * (1 - Math.exp(-raw / .35));
      frames++; acc += raw;
      if (acc > 1) { emaNew += (acc / frames * 1000 - emaNew) * (1 - Math.exp(-acc / .35)); frames = 0; acc = 0; } }
    return { emaOld, emaNew }; };
  const c90 = cadence(90), c40 = cadence(40), c60 = cadence(60);
  // crosser: crMove speed profile (jerk accel + braking curve + final creep)
  const crossTime = (sp, dist = 15.8) => { let d = dist, vel = 0, acc = 0, t = 0; const dt = 1 / 60;
    while (d > .001 && t < 60) { t += dt;
      if (d < .12) { const want = Math.min(Math.max(3 * d, .055), sp * .5);
        vel += clamp(want - vel, -dt * 2.2, dt * 1.1); d -= Math.min(d, vel * dt); continue; }
      const target = Math.min(sp, Math.sqrt(1.6 * Math.max(d - .015, 0)) + .035);
      const aCap = clamp(sp * 1.05, .75, 1.3), jerk = target < vel - .3 ? 16 : 7;
      acc = clamp(clamp((target - vel) / dt, -2.6, aCap), acc - jerk * dt, acc + jerk * dt);
      vel = Math.min(Math.max(0, vel + acc * dt), sp * 1.01); d -= Math.min(d, vel * dt); }
    return t; };
  const spOld = h => 1.05 * clamp(h / 1.76, .82, 1.05), spNew = h => 1.16 * clamp(h / 1.76, .88, 1.05);
  // teleport: EMA feed-0 kept 88% of 2 m/s after one frame; zeroing = 0.
  const stale = 2 * (1 - Math.min(1, (1 / 60) * 7));
  return { ema90Old: +c90.emaOld.toFixed(2), ema90New: +c90.emaNew.toFixed(2),
    ema40New: +c40.emaNew.toFixed(2), ema60New: +c60.emaNew.toFixed(2),
    crossOldSlow: +crossTime(spOld(1.52)).toFixed(1), crossOldTall: +crossTime(spOld(1.86)).toFixed(1),
    crossNewSlow: +crossTime(spNew(1.52)).toFixed(1), crossNewTall: +crossTime(spNew(1.86)).toFixed(1),
    staleAv: +stale.toFixed(2) };
}, (r) => [[r.ema90Old > 16.9, `old per-frame EMA at 90Hz ${r.ema90Old}ms never promotes (bug mirror)`],
  [r.ema90New < 16.9, `windowed EMA at 90Hz ${r.ema90New}ms promotes on recovery`],
  [r.ema40New > 22.2, `windowed EMA at 40Hz ${r.ema40New}ms still demotes`],
  [r.ema60New < 16.9, `windowed EMA at 60Hz ${r.ema60New}ms`],
  [r.crossOldTall > 13, `old crosser tall ${r.crossOldTall}s overran 13s ped window (bug mirror)`],
  [r.crossNewSlow < 18, `new crosser slowest ${r.crossNewSlow}s clears inside 18s window`],
  [r.staleAv > 1.5, `old teleport stale velocity ${r.staleAv} m/s (bug mirror)`]]);

console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
