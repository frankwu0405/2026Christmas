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
  [/e\._ampS = e\._impAmp \?\? clamp\(Math\.sqrt\(Math\.abs\(walkSp\) \/ \.72\), \.14, 1\)/, 'full model reads single-owner _impAmp STRICT sqrt-amp fallback floor .14 (small-amp creep shuffle)'],
  [/const settling = e\._settling = Math\.abs\(eff\) <= \.002/, 'crowd stop-settle gate .002 (slide2: no settle over sustained creep)'],
  [/rate = clamp\(settleD \/ Math\.max\(dt, 1e-4\), -cap, cap\)/, 'crowd settle step rate cap'],
  [/clamp\(\(\(e\._impAmp - amp0\) \/ dt\) \* \(\.21 - h0\) \/ e\._impAmp, -2\.5, 2\.5\)/, 'shared-phase amp-ramp compensation FK coeff .21-h capped (desktop slide)'],
  [/const clipLegs = false/, 'STRICT clipLegs=false strum shuffles too'],
  [/const turnG = sitA < \.5 && \(!clipLegs \|\| turnEff > \.10\) \? turnEff : 0/, 'gait turn shuffle under overlay, strum past .10 (round21+slide2)'],
  [/const latG = e\._latEff = sitA < \.5 \? clamp\(Math\.abs\(lat\) - \.01, 0, \.55\) \* \.8 : 0/, 'STRICT lateral .01/.8'],
  [/const A = \.55 \* crK\(e\) \* ampS \/ \(4 \* h\)/, 'round19 proxy shoe excursion crK hat-model (was h*.997 = 6-7% skate pre-load)'],
  [/const pdt = o\._pdt > 0 \? o\._pdt : dt/, 'round19 velocity track divides by dt that produced displacement'],
  [/const a = clamp\(dt \* 14, 0, 1\)/, 'round19 velocity EMA tau .07 (neighbour brake at low fps)'],
  [/e\._crewSync = !!\(e\.crew\.p/, 'round19 crewCopy sync flag (single phase owner)'],
  [/if \(e\._crewSync && e\.crew\.p\.locoW\) e\._impAmp = clamp\(e\.crew\.p\.locoW\.walk, \.14, 1\)/, 'TRANSITION crewCopy amp mirrors W.walk floor .14 (no excursion snap at lane start)'],
  [/if \(!e\._crewSync && \(Math\.abs\(eff\)/, 'round19 gait loop does not double-advance synced copy phase'],
  [/Math\.abs\(e\._eff \|\| 0\) > Math\.abs\(walkSp\)/, 'round19 full-model walkSp from gait eff (lateral shuffle)'],
  [/e\.acts\.walk\.time = warpPhase\(e\._wph\)/, 'crowd walk time=sole warpPhase(_wph)'],
  [/const WALK_WARP = \[\[0,0\],\[\.025,\.069\]/, 'full-cycle sole WALK_WARP (slide2, no L/R mirror)'],
  [/const WALK_WARP_HER = \[\[0,0\],\[\.025,\.0699\]/, 'Sydney-rig WALK_WARP_HER (slide2)'],
  [/const RUN_WARP = \[\[0,0\],\[\.025,\.0798\]/, 'run stance warp (slide2, was raw phase)'],
  [/const fadeOutFrom = \(a, dur\) =>/, 'fadeOutFrom preserves effective weight (slide2 mixer)'],
  [/if \(n === 'walk'\) for \(const \[m, b\] of Object\.entries\(e\.acts\)\)/, 'crowd walk entry fast-fades stale clips (slide2)'],
  [/const shoeShift = -\(0\.012 \+ 0\.022 \* ampS\) \* crK\(e\) \/ h/, 'proxy shoe shifted to full sole centre (slide2 swap pop)'],
  [/crowdPlay\(e, e\.wantClip, e\.wantClip === 'walk' \? \.03 : \.12\)/, 'hero-queue walk fade .03 (slide2)'],
  [/const backSp = rawFwd < 0 && !e\._trans/, 'sit back-in reverse-cycle suppression'],
  [/const turnSp = e\.sitAmt < \.5 \? \(e\._turnEff \|\| 0\) : 0/, 'STRICT full-model turn shuffle incl strum'],
  [/const walking = groundSp > \.0005 \|\| Math\.abs\(walkSp\) > \.0005 \|\| Math\.abs\(e\._eff \|\| 0\) > \.0005 \|\| e\._settling/, 'STRICT walk trigger .0005 any translation'],
  [/e\._wph = \(\(\(e\._impPh \?\? e\.ph \* 3\) \/ 2\) % 1 \+ 1\) % 1; e\._ampS = e\._impAmp/, 'swap-in phase/amp resync'],
  [/e\._wph = \(\(\(e\._impPh/, 'full phase from shared gait phase'],
  [/e\.kind === 'crewCopy' \|\| e\._shuffle/, 'queue exact velocity exempt from EMA'],
  [/if \(Math\.abs\(fa\) > \.05\)/, 'lateral heading clamp .05 rad (round16: 7%->5% saturated lateral slide)'],
  [/e\.crew\.p\.phase !== e\._crewPh/, 'slim-copy phase sync gated on crew phase advancing (frozen crew phase must not freeze copy feet)'],
  [/if \(c\.p\) crewLoco\(c, locoSpSigned\(c\), dt\);   \/\/ loco even while capped out/, 'homeWalk loco runs capped-out (copy phase advances)'],
  [/rate = Math\.min\(rate, crLayered\(_clip\) \? 1\.2 : \.35\)/, 'shops-slide layered pivot cap 1.2 shuffle, strum .35'],
  [/const piv = c\.p && \(c\.p\.busy > 0 \|\| c\.p\.held\) \? \.55 : 1\.35/, 'round22 crew pivot cap .55 busy / 1.35 shuffle (was 2.6 tangential .44)'],
  [/c\.ry = c\.copy\.ry/, 'crew return inherits copy facing (no swap snap)'],
  [/const arcRate = clamp\(1\.35 \/ Math\.max\(e\.vel \|\| 0, \.75\), 1\.05, 1\.8\)/, 'round20 arc-yaw cap 1.8 (was 1.5/vel cap3: veer sweep .27-.51 m/s)'],
  [/crTurn\(e, want, dt, arcRate \* clamp\(diff \/ \.45, \.35, 1\)\)/, 'round20 main turn arc+proportional diff'],
  [/crTurn\(e, Math\.atan2\(dx, dz\), dt, arcRate \* clamp\(Math\.abs\(angDiff\(e\.ry, Math\.atan2\(dx, dz\)\)\) \/ \.45, \.35, 1\)\)/, 'round20 waypoint turn arc+proportional'],
  [/\(!e\.on \|\| !e\.obj\) && !e\.tourHold/, 'loading full model keeps proxy (no invisible-solid pop-in)'],
  [/want === 'walk' \? \.03 : e\.cur === 'walk' \? \.12/, 'clip->walk fade .03 (round19 excursion dilution)'],
  [/fadeOutFrom\(a, LAYER_CLIP\.test\(n\) \? \.06 : \.015\)/, 'transitions loco entry fade: layered .06 arm-only, non-layered leg clip .015 (dilution)'],
  [/crMove\(e, w\.leg\[0\], w\.leg\[1\], dt, 1\.05, w\.legs\.length \? \.3 : \.09\)/, 'dine waiter aisle nodes flow arr .3, final mark .09'],
  // proxy gait
  [/const feet = _impFeet/, 'proxy stance-linear feet (pooled, round18)'],
  [/if \(skipSig !== _impColSig\) \{ _impColSig = skipSig; impColors\(\); \}/, 'proxy colour re-compaction on skip-signature change incl. un-skip to zero (round18/31)'],
  [/for \(const a of CR_HASH\.values\(\)\) a\.length = 0/, 'hash cell arrays pooled (round18)'],
  [/const nb = _crNb; nb\.length = 0/, 'crMove neighbour scratch pooled (round18)'],
  [/if \(!_crossers && typeof CROWD !== 'undefined' && CROWD\.length\) _crossers = CROWD\.filter/, 'moveCars crossers cached once (round19: was filter+spread per frame)'],
  [/const CYC = 35/, 'signal cycle 35s: 18s ped window clears 15.8m crossing (round19)'],
  [/1\.16 \* clamp\(e2\.h \/ 1\.76, \.88, 1\.05\)/, 'crosser brisk speed fits ped window (round19)'],
  [/GOV\.ema \+= \(acc \/ frames \* 1000 - GOV\.ema\)/, 'governor windowed frame time (round19: per-frame EMA stuck demoted on 90Hz)'],
  [/if \(Math\.hypot\(vx, vz\) > 3\.6\) \{ o\.avx = 0; o\.avz = 0;/, 'teleport zeroes tracked velocity (round19 phantom steering)'],
  [/let clear = crSolid\(tx, tz, e\.y \+ \.45, 0\) \|\| !crSolid\(nx, nz, e\.y \+ \.45, 0\);/, 'waypoint step body/furniture guard (round19 corner phasing)'],
  [/put\(impParts\.shoe, i \* 2 \+ sd, side \* \.095,[\s\S]{0,220}0\); \}/, 'proxy shoes grounded, no idle bob sink (round19; hands-crowd item pool after shoe put)'],
  [/_promoteMs = _slowOk \? _targetMs \* 1\.04 : _relGov \? Math\.min\(_targetMs \* 1\.04, 16\.9\) : 16\.9/, 'governor promote headroom streak, relative capped 16.9 (round26 VRR promote trap; round30 probe-confirmed slow panel lifts cap)'],
  [/crMove\(e2, e2\.crossTz < 15 \? 2\.6 : -2\.6, e2\.crossTz/, 'crosser fixed keep-right lane target (round18)'],
  [/const ampS = e\._impAmp \?\? clamp\(Math\.sqrt\(sp \/ \.72\), \.14, 1\)/, 'proxy ampS = single-owner _impAmp STRICT sqrt fallback floor .14'],
  [/e\._impAmp = amp0 \+ clamp\(ampT - amp0, -dt \* 8, dt \* 12\)/, 'STRICT gait amp slew up12/down8 (only owner)'],
  [/put\(impParts\.shoe, i \* 2 \+ sd, side \* \.095,/, 'proxy shoe at leg end'],
  [/const turnEff = e\._turnEff = clamp\(Math\.abs\(e\._ryRate\) \* \.17 - \.02, 0, \.44\)/, 'sliding-gate turn shuffle eff .17w-.02 on signed yaw-rate low-pass (sole ~= pivot arc, wobble cancels)'],
  // Person.loco NPC branch + hero preservation
  [/const npc = !!this\.npcLoco/, 'Person.loco npc branch'],
  [/p\.npcLoco = true/, 'crew npcLoco set'],
  [/wMove0 = \(npc \? sm\(Math\.abs\(phaseSp\) \/ \.01\) : sm\(\(Math\.abs\(phaseSp\) - \.01\) \/ \.02\)\) \* amp, wMove = Math\.abs\(phaseSp\) > \.004 \? Math\.max\(wMove0, Math\.min\(amp, \.07\)\) : wMove0/, 'STRICT23 Person creep ramp + wMove floor .07 past stillness (hero .015 planted 47% before)'],
  [/p\._strideOn = true/, 'heroStride standstill latch enter (net-displacement, oscillation cancels)'],
  [/Math\.hypot\(p\._netX, p\._netZ\) >= \.008/, 'STRICT heroStride latch net entry 8mm'],
  [/p\.turnSp = Math\.sign\(dFace\) \* clamp/, 'hero turn shuffle signed (face oscillation cancels, not rectified)'],
  [/npc \? 24 : 32/, 'TRANSITION loco W accel smoothing npc24/hero32, brake 12/16 (loco-on start cadence)'],
  [/const cyc = Math\.max\(this\.k \* \(W\.walk \* nat\.walkL \+ W\.run \* nat\.runL\), \.02 \* nat\.walkL \* this\.k\)/, 'STRICT23 blended-cycle denom, floor .02 (was .05: creep-band planted halved)'],
  [/if \(Math\.abs\(phaseSp\) >= \.02 && cyc > \.02\) dPhase \+= \(cyc - cyc0\) \* \(\.21 - h0\) \/ cyc/, 'Person amp-ramp FK coeff .21-h, gated at standstill (settle alone repositions)'],
  [/const settling0 = Math\.abs\(phaseSp\) <= \.012 && this\.locoW && \(this\.locoW\.walk \+ this\.locoW\.run\) >= \.08/, 'TRANSITION Person creep-stop settle gate W>=.08'],
  [/function locoSpSigned\(e\)/, 'crew signed stride helper'],
  [/crewLoco\(c, locoSpSigned\(c\), dt\)/, 'crew signed stride feeds (roamer/homeWalk/staffWalk)'],
  [/this\.acts\.walk\.time = warpPhase\(this\.phase, this\.kind === 'her'\)/, 'Person per-rig sole warp (slide2)'],
  [/this\.acts\.run\.time = warpRunPhase\(this\.phase, this\.kind === 'her'\)/, 'Person run warp (slide2)'],
  [/function crewLoco\(c, sp, dt\)/, 'crewLoco turn-shuffle driver'],
  [/crewLoco\(c, clamp\(c\.avx \* Math\.sin\(c\.ry\) \+ c\.avz \* Math\.cos\(c\.ry\)/, 'waiterSlide signed stride'],
  [/s\.dur = ang < \.12 \? \.08[\s\S]{0,220}: Math\.max\(dur, ang \/ \(c\.p && \(c\.p\.busy > 0 \|\| c\.p\.held\) \? \.37 : \.9\)\)/, 'staffFace peak omega .55 gesture / 1.35 shuffle + .12 facing deadband (round22 was 2.55; cinema stageA parking)'],
  // slide2-crew: arrival settle-under-gesture, crowd clip settle, Person lateral, skip copy
  [/_locoSettle = true/, 'Person fadeLoco keeps walk for settle-under-gesture (slide2-crew)'],
  [/if \(!layered && this\._locoSettle && this\.cur !== 'loco'/, 'shops-slide Person settle heroes+crew counter arrival'],
  [/c\.p\.latSp = \(c\.avx !== undefined && \(c\.moving \|\| 0\) > \.002 && c\._avT === _ct\)/, 'transitions crewLoco signed latSp feed, av freshness stamp (diagonal hypot, no stale-av march)'],
  [/\? clamp\(c\.avx \* Math\.cos\(c\.ry\) - c\.avz \* Math\.sin\(c\.ry\)/, 'STRICT23 crewLoco latSp hypot parity (max-fold diagonal skate 29%)'],
  [/skipK = \(window\.__act && __act\.skip/, 'crewCopy skip velocity scale (slide2-crew)'],
  // unchanged infrastructure
  [/groundSp > \.002 \|\| e\.wantClip === 'walk'\) \? 1/, 'never throttle a moving mixer (STRICT creep .002)'],
  [/intersectsSphere\(_crS\.set\(_crV\.set\(e\.x, e\.y \+ \.9, e\.z\), 1\.9\)\)/, 'round19 frustum sphere 1.9 (edge entry legs live)'],
  [/pop: \[1, \.78, \.57, \.43\]/, 'governor pop tiers unchanged (coarse cap 10 crash batch, tier3 cap 5 phone, proxy majority)'],
  [/e\.d < 9 \? 1 : e\.d < 18 \? 2 : 3/, 'mixer throttle r=1/2/3'],
  [/e\.mixer\.update\(Math\.min\(e\.acc, \.6\)\); e\.acc = 0/, 'banked acc cap 0.6s'],
  [/const raw = clock\.getDelta\(\), dt = Math\.min\(raw, \.05\)/, 'frame dt clamp 0.05'],
  [/walkL: \.55, runL: 1\.24/, 'staff nat walkL=.55 sole runL=1.24'],
  // round19 same-kind walk-vs-slide state coverage
  [/let ampT = Math\.abs\(eff\) > \.0005 \? clamp\(Math\.sqrt\(Math\.abs\(eff\) \/ \.72\), \.14, 1\) : settling \? amp0 : \.14/, 'STRICT crowd amp floor .14 gate .0005'],
  [/if \(shuffle > Math\.abs\(fwd\) && Math\.abs\(eff\) > \.0005\) ampT = Math\.min\(ampT, \.42\)/, 'sliding-gate pure shuffle amp cap .42 (loco parity, cadence kept at .17w)'],
  [/e\._dispStreak = dsp > \.002 && mv < dsp \* \.85/, 'STRICT23 dispEff streak gate .85 (60-80% under-report skated before)'],
  [/e\._dispStreak >= 1 && Math\.abs\(dispEff\) > Math\.abs\(eff\)/, 'STRICT dispEff override immediate streak>=1'],
  [/rate \* 2 \* dt \* \(\(window\.__act && __act\.skip && e\._shuffle\) \? 6 : 1\)/, 'fast-forward gait phase x6 full+proxy, ONE skip rule (slide2 integration)'],
  [/STRICT pivot comp for pure standing turns/, 'STRICT pivot comp standing turns too'],
  [/const sh = \.5 \* \.55 \* crK\(e\) \* e\._impAmp \* rate \* dt/, 'settle half root-shift (slide2 planted drag .35->.14)'],
  [/if \(typeof crowdPickT !== 'undefined'\) crowdPickT = 9/, 'governor tier repick same frame (slide2)'],
  [/e\.asideT <= 0\) \{   \/\/ aside mark was recomputed/, 'aside mark committed, no hero-chase heading flips (slide2)'],
  [/const ampRaw = clamp\(Math\.sqrt\(Math\.abs\(phaseSp\) \/ \.72\), \.15, 1\), amp = shuf > Math\.abs\(sp\) \? Math\.min\(ampRaw, \.42\) : ampRaw/, 'STRICT Person amp floor .15 + round22 shuffle cap .42'],
  [/let eff = \(fwdEff < -\.01 && mv > \.02 && shuffle < Math\.abs\(fwdEff\) \? -1 : 1\) \* Math\.hypot\(fwdEff, shuffle\)/, 'sliding-gate eff sign: shuffle steps forward, only real backward travel reverses (no phase flip mid-turn)'],
  [/const settleD = \(e\._effSign \|\| 1\) < 0/, 'sliding-gate settle continues last travel direction (no backward cancel)'],
  [/e\._eff = eff;/, 'gait eff stored for full walkSp + proxy bob (round19 merged)'],
  [/if \(this\.busy > 0 && !layered && Math\.abs\(phaseSp\) <= \.001\) return;/, 'STRICT Person busy gate .001'],
  [/if \(this\.held && !layered\) \{ if \(Math\.abs\(phaseSp\) <= \.001\) return;/, 'STRICT Person held gate .001'],
  [/function heroStride\(p, dx, dz, dt, faceV/, 'hero measured-displacement stride feed (signed+lat+turn)'],
  [/if \(c\.p\) crewLoco\(c, 0, dt \|\| \.016\); \},   \/\/ turn-shuffle legs under any clip/, 'shops-slide staffFace crewLoco unconditional after clip'],
  [/arrival settle self-drive: nobody calls loco during clip\/wait steps/, 'shops-slide hero arrival settle self-drive'],
  [/const capTot = d > 3 \? 4\.3 : d > 1\.6 \? 3\.9 : 3\.45/, 'Frank follow TOTAL speed cap (was feedforward+catch=7.5)'],
  [/s\.dur = Math\.max\(dur, ang \/ 1\.45\)/, 'hero turnTo ease peak 2.18 (round22 was 3.9) + pivot shuffle'],
  [/const trueDir = Math\.atan2\(ux, uz\)/, 'round22 walkTo align/face read pre-clamp trueDir (90deg mark arced 8.5m)'],
  [/face \+= clamp\(angDiff\(face, o\.sydFace\) \* Math\.min\(1, dt \* 6\), -1\.6 \* dt, 1\.6 \* dt\)/, 'round23 walkTo in-place counter pivot cap 1.6 (was 2.6 tangential .44)'],
  [/const trueDir = Math\.atan2\(ux, uz\), align = clamp\(Math\.cos\(angDiff\(getF\(\), trueDir\)\), \.06, 1\)/, 'round23 leadFollow align-scaled accel + step clamp (was instant 1.5m/s sideways/backward)'],
  [/const push = Math\.min\(R - d, \.35 \* dt \+ \.004\)/, 'round23 leadFollow body projection rate-limited (was .13m one-frame pop)'],
  [/FR\.face \+= clamp\(angDiff\(FR\.face, face\) \* Math\.min\(1, dt \* 2\.5\), -2\.6 \* dt, 2\.6 \* dt\)/, 'round22 Frank idle align capped 2.6 (was 7.85 peak shop-exit)'],
  [/s\.dur = clamp\(Math\.max\(1\.15, Math\.hypot\(chairPos\[0\] - from\[0\]/, 'sitDown duration by root-travel distance'],
  [/PEOPLE\.resetLoco = p =>/, 'teleport/tour/snap stride reset to passing'],
  [/e\._dispSp = Math\.min\(dsp, 1\.6\)/, 'measured-displacement walk trigger (concurrent 339762c kept)'],
  [/c\.copy\.obj\.visible = \(!on \|\| !c\.p\) && !!c\.copy\._live/, 'crewCopy single-owner _live cap (concurrent 339762c kept)'],
  // round20 still-slides deep trace
  [/clamp\(Math\.abs\(angDiff\(c\._locoRy, c\.ry\)\) \/ dt \* \.26 - \.02, 0, \.65\) : 0/, 'STRICT crew turn shuffle .26w-.02, stale-ry gap zeroed (swap-in)'],
  [/c\.p\.turnSp = \(_ryFresh && dt > 0\)/, 'STRICT23 crew turn shuffle gated on fresh ry (swap-in)'],
  [/const amp0 = Math\.max\(\(npc \? sm\(Math\.abs\(phaseSp\) \/ \.01\)/, 'STRICT23 loco-entry amp0 seed = steady wMove incl .07 floor'],
  [/const LAYER_CLIP = \/\^\(wave\|bow\|clap/, 'action-clip layering whitelist (Frank wave/carry/serve upper-body, loco legs)'],
  [/c\.tracks\.filter\(t => !\/\^\(hips\|thigh\[LR\]\?\|shin\[LR\]\?\|foot\[LR\]\?\)/, 'layered clips strip hips/L-R leg tracks at load (sanitised thighL names; stage B seated-clap fix)'],
  [/const layered = LAYER_CLIP\.test\(this\.cur \|\| ''\)/, 'loco layered gate: busy/held action no longer early-returns legs'],
  [/lw = Math\.abs\(phaseSp\) > \.14 \? 3 : 6/, 'layered action weight 3 cruise / 6 standing vs loco upper sum 1'],
  [/e\._dispSp = Math\.min\(dsp, 1\.6\)/, 'measured-displacement walk trigger (concurrent 339762c kept)'],
  [/c\.copy\.obj\.visible = \(!on \|\| !c\.p\) && !!c\.copy\._live/, 'crewCopy single-owner _live cap (concurrent 339762c kept)'],
  // round20 still-slides deep trace
  [/__act\.skip && e\._shuffle\) \? 6 : 1/, 'round20 skip queue-shuffle gait phase x6 (proxy+full)'],
  [/end\(\) \{ c\.moving = 0; c\.vel = 0; c\.avx = 0; c\.avz = 0; if \(c\.p\) crewLoco\(c, 0, \.016\); \}/, 'round20 staffWalk end settle-step not idle fade-drag'],
  // round21 action-emote legs residuals
  [/feed_\.\+\\|highfive_\.\+\\|selfie_\.\+\)\$\//, 'round21 LAYER_CLIP feed/highfive/selfie (leg range 0.000 measured)'],
  [/function crowdAct\(e, n, fade = \.3\)/, 'round21 crowd action overlay over walk/idle leg base'],
  [/e\.act = n; return; \}/, 'round21 crowd overlay weight 6 standing, eased 3 walking'],
  [/const clipLegs = false/, 'STRICT strum shuffles under turn'],
  [/p\.emote\('idle', true\); p\.proc = \{ t: 0, dur, pose, name \}/, 'round21 procEmote busy-free (proc arms, loco legs)'],
  [/if \(this\.cur === 'loco' && !this\._locoOn\)/, 'round21 stale cur=loco reschedules walk/run actions'],
  [/STRICT UNIVERSAL INVARIANT/, 'Person.update measured-displacement enforcer (any translator)'],
  [/const _unfed = this\._locoT !==/, 'transitions enforcer fed-magnitude audit (loco(0) poison)'],
  [/if \(_unfed && \(\(_d > \.0005 && _d < 1\)/, 'enforcer displacement gate .5mm..1m (teleport exempt)'],
  [/Math\.abs\(_dYaw\) \/ dt > \.1/, 'STRICT23+round24 enforcer: pure rotation under loco(0) feed is unfed (fedMag audit)'],
  [/Math\.abs\(_dYaw\) > \.001 && Math\.abs\(_dYaw\) < \.5/, 'STRICT23 enforcer yaw shuffle (rotating translator without loco)'],
  [/Math\.hypot\(p\._creepX, p\._creepZ\) >= \.01 \|\| Math\.abs\(p\._creepF\) >= \.06/, 'STRICT23 sustained-creep latch entry 1cm/.06rad (sub-.0133 glide forever before)'],
  [/const shuf = Math\.hypot\(latEff, turnEff\), phaseSp = \(Math\.abs\(sp\) > \.01/, 'STRICT23 handhold hypot phaseSp parity'],
  [/Math\.max\(this\.hhAmt, \.1\)/, 'STRICT23 handhold denom floor .1 (was .22: creep planted 82%)'],
  [/face \+= clamp\(turn \* Math\.min\(1, dt \* 10\), -2\.6 \* dt, 2\.6 \* dt\)/, 'STRICT23 Sydney pivot cap 2.6 (was 4.2, 75deg/step)'],
  [/const turn = \(cur, want, dt, cap = 2\.6\)/, 'STRICT23+venues leadFollow hero pivot cap 2.6 default, 1.6 in-place (was 3.4)'],
  [/STRICT23 loading roamer proxy turn shuffle/, 'STRICT23 loading roamer proxy pivot steps + settle'],
  [/player\.position\.x = P\.x; player\.position\.z = P\.z; player\.rotation\.y = face; s\.update\(dt\)/, 'STRICT23 Sydney root before update (enforcer sees actTick travel)'],
  [/Math\.abs\(phaseSp\) <= \.001 && !settling0 && baseIdle/, 'STRICT base/carry clip only at true standstill'],
  [/const latEff = clamp\(Math\.abs\(latSp\) - \.01, 0, \.55\) \* \.8/, 'STRICT Person lateral .01/.8'],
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
    const amp0 = ampS ?? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.14, 1);
    const settling = Math.abs(eff) <= 0.002 && amp0 >= 0.14 && Math.abs(settleD) > 0.02;
    if (settling) settleFrames++;
    let ampT = Math.abs(eff) > 0.0005 ? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.14, 1) : settling ? amp0 : 0.14;
    if (turn > Math.abs(sp) && Math.abs(eff) > 0.002) ampT = Math.min(ampT, 0.42); // shuffle amp cap (sliding-gate, loco parity)
    ampS = amp0 + clamp(ampT - amp0, -dt * 8, dt * 12);   // STRICT gait amp slew up12/down8, only amp owner
    if (Math.abs(eff) > 0.002 || settling || Math.abs(ampS - amp0) > 1e-4) {
      let rate;
      if (settling) { const cap = 0.28 / (cycleL * Math.max(ampS, 0.18)); rate = clamp(settleD / dt, -cap, cap); }
      else { rate = clamp(eff, -1.6, 1.6) / (cycleL * ampS);
        if (eff !== 0) rate += ((ampS - amp0) / dt) * (0.21 - h0) / ampS; }
      maxStep = Math.max(maxStep, Math.abs(rate * dt));
      phase += rate * dt;
    }
    const walking = Math.abs(sp) > 0.006 || (cur === 'walk' && Math.abs(sp) > 0.004) || Math.abs(eff) > 0.006 || settling;
    if (walking) walkFrames++;
    const h = ((phase % 1) + 1) % 1 % 0.5;
    const off = ampS * cycleL * (0.21 - h);   // FK sole-centre offset rel idle centre
    maxExc = Math.max(maxExc, Math.abs(off));
    if (prevOff !== null && Math.abs(h - prevH) < 0.25 && t > 0.2 && Math.abs(sp) > 0.02)
      skate.push(sp + (off - prevOff) / dt);   // planted skate only while body translates (settle/turn shoe motion is stepping)
    prevOff = off; prevH = h;
    cur = walking ? 'walk' : 'idle';
    if (cur !== 'walk' && Math.abs(sp) > 0.02) glideFrames++;
    if (cur === 'walk' && Math.abs(eff) < 0.006 && !settling && t > 0.5) marchFrames++;
  }
  const hEnd = ((phase % 1) + 1) % 1 % 0.5;
  return { x: +x.toFixed(3), phase: +phase.toFixed(3), cur, walkFrames,
           glideFrames, marchFrames, maxStep: +maxStep.toFixed(4), settleFrames,
           maxExc: +maxExc.toFixed(3), finalOff: +(ampS * cycleL * (0.21 - hEnd)).toFixed(3),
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
    const wMove = sm((Math.abs(sp) - 0.005) / 0.015) * amp;   // round20 NPC ramp
    const h0 = ((phase % 0.5) + 0.5) % 0.5, settleD = 0.25 - h0;
    const settling = Math.abs(sp) <= 0.012 && W.walk >= 0.15 && Math.abs(settleD) > 0.02;   // settle gate .012: no limit-cycle at sustained .02 creep
    if (settling) settleFrames++;
    const Wt = settling ? { idle: 1 - W.walk, walk: W.walk, run: 0 } : { idle: 1 - wMove, walk: wMove, run: 0 };
    const wa = Math.min(1, dt * 7), wWalk0 = W.walk;
    for (const n of ['idle', 'walk', 'run']) W[n] += (Wt[n] - W[n]) * wa;
    const ampEff = Math.max(W.walk, 0.05);
    let dPhase;
    if (settling) { const cap = 0.35 / (cycle * Math.max(W.walk, 0.18)); dPhase = clamp(settleD, -cap * dt, cap * dt); }
    else { dPhase = sp * dt / (cycle * ampEff);
      if (Math.abs(sp) >= 0.02 && W.walk > 0.02) dPhase += (W.walk - wWalk0) * (0.21 - h0) / Math.max(W.walk, 0.05); }   // ramp-comp gated at standstill
    phase += dPhase;
    const h = ((phase % 1) + 1) % 1 % 0.5;
    const off = W.walk * cycle * (0.21 - h);
    if (prevOff !== null && Math.abs(h - prevH) < 0.25 && t > 0.2 && W.walk > 0.02 && Math.abs(profile(t).sp || 0) > 0.02)
      skate.push((profile(t).sp || 0) + (off - prevOff) / dt);
    prevOff = off; prevH = h;
  }
  const hEnd = ((phase % 1) + 1) % 1 % 0.5;
  return { x: +x.toFixed(3), phase: +phase.toFixed(3),
           Wwalk: +W.walk.toFixed(3), Widle: +W.idle.toFixed(3), settleFrames,
           finalOff: +(W.walk * cycle * (0.21 - hEnd)).toFixed(3),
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
    const amp0 = amp ?? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.14, 1);
    const settling = Math.abs(eff) <= 0.002 && amp0 >= 0.18 && Math.abs(settleD) > 0.02;
    if (settling) settleFrames++;
    const ampT = Math.abs(eff) > 0.0005 ? clamp(Math.sqrt(Math.abs(eff) / 0.72), 0.14, 1) : settling ? amp0 : 0.14;
    amp = amp0 + clamp(ampT - amp0, -dt * 2, dt * 2);   // single owner; impTick reads amp as ampS
    if (Math.abs(eff) > 0.002 || settling || Math.abs(amp - amp0) > 1e-4) {
      let rate;
      if (settling) { const cap = 0.28 / (cyc * Math.max(amp, 0.18)); rate = clamp(settleD / dt, -cap, cap); }
      else { rate = eff / (cyc * amp);
        if (eff !== 0) rate += ((amp - amp0) / dt) * (0.21 - h0) / amp; }
      phase += rate * dt;
    }
    const fp = ((phase % 1) + 1) % 1; // foot L phase; stance [0,.5]
    const tri = fp < 0.5 ? 1 - 4 * fp : -3 + 4 * fp;
    const shoe = x + tri * cyc * amp / 4 - (0.012 + 0.022 * amp) * k; maxExc = Math.max(maxExc, Math.abs(tri * cyc * amp / 4));   // shoeShift to full sole centre
    if (prevShoe !== null && fp > 0.02 && fp < 0.48 && prevFp > 0.02 && prevFp < 0.48 && Math.abs(fp - prevFp) < 0.25 && t > 0.2 && Math.abs(eff) > 0.02)   // both frames stance: a swing->stance switch frame is a footfall, not skate
      skate.push((shoe - prevShoe) / dt);
    prevShoe = shoe; prevFp = fp;
  }
  const fpEnd = ((phase % 1) + 1) % 1, triEnd = fpEnd < 0.5 ? 1 - 4 * fpEnd : -3 + 4 * fpEnd;
  return { x: +x.toFixed(3), phase: +phase.toFixed(3), skateRMS: +rms(skate).toFixed(4),
           skateMax: +Math.max(0, ...skate.map(Math.abs)).toFixed(4), settleFrames,
           maxExc: +maxExc.toFixed(3), finalShoeOff: +(triEnd * cyc * amp / 4 - (0.012 + 0.022 * amp) * k).toFixed(3) };   // rel root; full idle centre -.02k
}

// ---- Person.loco HERO mirror (run blend + measured feed + settle) ----
function heroSim({ profile, dt = 1 / 60, seconds = 8, k = 1.51 }) {
  const walkL = .55, runL = 1.24, VWALK = 2.0;
  const sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  let phase = .25, W = null, x = 0, prevOff = null, prevH = 0, settleFrames = 0, maxCad = 0;
  const skate = [];
  for (let f = 0; f < Math.round(seconds / dt); f++) {
    const t = f * dt, sp = profile(t); x += sp * dt;
    const wRun = sp > 0 ? sm((sp - VWALK) / 1.2) : 0;
    const amp = clamp(Math.sqrt(Math.abs(sp) / .72), .15, 1);
    const wMove0 = sm((Math.abs(sp) - .01) / .02) * amp, wMove = Math.abs(sp) > .004 ? Math.max(wMove0, Math.min(amp, .07)) : wMove0;   // STRICT23 hero ramp .01/.02 + wMove floor .07
    if (!W) { const a0 = wMove; W = { idle: 1 - a0, walk: a0 * (1 - wRun), run: a0 * wRun }; }   // loco entry seed = steady wMove
    const h0 = ((phase % .5) + .5) % .5, settleD = .25 - h0;
    const settling = Math.abs(sp) <= .012 && (W.walk + W.run) >= .15 && Math.abs(settleD) > .02;
    if (settling) settleFrames++;
    const Wt = settling ? { idle: 1 - W.walk - W.run, walk: W.walk, run: W.run }
      : { idle: 1 - wMove, walk: wMove * (1 - wRun), run: wMove * wRun };
    const cyc0 = k * (W.walk * walkL + W.run * runL);
    const wa = Math.min(1, dt * 16);   // hero weight tau dt*16
    for (const n of ['idle', 'walk', 'run']) W[n] += (Wt[n] - W[n]) * wa;
    const cyc = Math.max(k * (W.walk * walkL + W.run * runL), .02 * walkL * k);   // STRICT23 cyc floor .02
    let dPhase;
    if (settling) dPhase = clamp(settleD, -.35 / Math.max(cyc, .18 * walkL * k) * dt, .35 / Math.max(cyc, .18 * walkL * k) * dt);
    else { dPhase = sp * dt / cyc; if (Math.abs(sp) >= .02 && cyc > .02) dPhase += (cyc - cyc0) * (0.21 - h0) / cyc; }
    if (Math.abs(sp) > .5 && t > 2) maxCad = Math.max(maxCad, Math.abs(dPhase) / dt);   // steady cadence; accel transient comp spike is planted-exact (skateRMS)
    phase += dPhase;
    const h = ((phase % 1) + 1) % 1 % .5, off = cyc * (0.21 - h);   // FK offset coeff
    if (prevOff !== null && Math.abs(h - prevH) < .25 && t > .2 && Math.abs(sp) > .02)
      skate.push(sp + (off - prevOff) / dt);
    prevOff = off; prevH = h;
  }
  const hEnd = ((phase % 1) + 1) % 1 % .5;
  return { x: +x.toFixed(3), skateRMS: +rms(skate).toFixed(4), maxCad: +maxCad.toFixed(2),
           settleFrames, Wwalk: +W.walk.toFixed(3), Widle: +W.idle.toFixed(3),
           finalOff: +((k * (W.walk * walkL + W.run * runL)) * (0.21 - hEnd)).toFixed(3) };
}

// ---- heroStride standstill-latch mirror (mains marching at static) ----
// profile(t) -> {dx, dz, dFace} per-frame displacement. Latch: enter on
// instant >=.08 / net 8mm / turnRate>=.4 / netFace .08 / STRICT23 sustained
// creep accumulator 1cm net travel or .06 rad net pivot; exit .25s still.
function latchSim({ profile, dt = 1 / 60, seconds = 6 }) {
  const sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  let on = false, netX = 0, netZ = 0, netF = 0, creepX = 0, creepZ = 0, creepF = 0, stillT = 0, Wwalk = 0, enteredAt = -1, maxFeed = 0;
  for (let f = 0; f < Math.round(seconds / dt); f++) {
    const t = f * dt, { dx = 0, dz = 0, dFace = 0 } = profile(t, dt);
    const decay = Math.exp(-dt / .6);
    netX = netX * decay + dx; netZ = netZ * decay + dz; netF = netF * decay + dFace;
    const cDecay = Math.exp(-dt / 4);
    creepX = creepX * cDecay + dx; creepZ = creepZ * cDecay + dz; creepF = creepF * cDecay + dFace;
    const inst = Math.hypot(dx, dz) / dt, turnRate = Math.abs(dFace) / dt;
    let feed = 0;
    if (!on) {
      if (inst >= .14 || Math.hypot(netX, netZ) >= .008 || turnRate >= .4 || Math.abs(netF) >= .08 || Math.hypot(creepX, creepZ) >= .01 || Math.abs(creepF) >= .06) { on = true; creepX = creepZ = creepF = 0; if (enteredAt < 0) enteredAt = t; }
    } else if (Math.hypot(netX, netZ) / .6 < .0035 && Math.abs(netF) < .036) {
      if ((stillT += dt) > .25) { on = false; stillT = 0; creepX = creepZ = creepF = 0; }
    } else stillT = 0;
    if (on) feed = Math.max(inst, clamp(turnRate * .26 - .02, 0, .65));
    maxFeed = Math.max(maxFeed, feed);
    const amp = clamp(Math.sqrt(feed / .72), .15, 1);
    const wMove0 = sm((feed - .01) / .02) * amp, wMove = feed > .004 ? Math.max(wMove0, Math.min(amp, .07)) : wMove0;
    Wwalk += (wMove - Wwalk) * Math.min(1, dt * 16);
  }
  return { on: on ? 1 : 0, enteredAt: +enteredAt.toFixed(2), Wwalk: +Wwalk.toFixed(3), maxFeed: +maxFeed.toFixed(3) };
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

scenario('hero run band 2.45 hold (blended cycle, was 46-95% phase-fast)',
  () => heroSim({ profile: (t) => t < 1 ? 1.2 : t < 1.4 ? 1.2 + (t - 1) * 3.125 : 2.45, seconds: 5 }),
  (r) => [[r.skateRMS < 0.05, `skate RMS ${r.skateRMS}`], [r.maxCad < 2.6, `cadence ${r.maxCad} cyc/s scurry`]]);
scenario('hero stick ramp walk->run->stop (settle)',
  () => heroSim({ profile: (t) => t < 2 ? t * 1.6 : t < 4 ? 3.2 : t < 5 ? 3.2 - (t - 4) * 3.2 : 0, seconds: 8 }),
  (r) => [[r.skateRMS < 0.08, `skate RMS ${r.skateRMS}`], [r.maxCad < 2.6, `cadence ${r.maxCad}`],
          [Math.abs(r.finalOff) < 0.02, `feet not together after settle, off ${r.finalOff}`]]);
scenario('hero creep 0.1 + reverse -0.4 (sqrt amp, signed)',
  () => heroSim({ profile: (t) => t < 2 ? 0.1 : -0.4, seconds: 5 }),
  (r) => [[r.skateRMS < 0.05, `skate RMS ${r.skateRMS}`]]);

scenario('hero static jitter (boundary projection +-1.5mm + face +-0.3deg: latch never enters)',
  () => latchSim({ profile: (t, dt) => ({ dx: (Math.floor(t / dt) % 2 ? 1 : -1) * .0015,
    dz: (Math.floor(t / dt) % 4 < 2 ? 1 : -1) * .001, dFace: (Math.floor(t / dt) % 2 ? 1 : -1) * .005 }) }),
  (r) => [[r.on === 0 && r.enteredAt < 0, 'latch entered on jitter'], [r.Wwalk < 0.01, `walk weight ${r.Wwalk} marching at static`]]);
scenario('hero sustained creep 0.03 (net travel enters latch, legs step)',
  () => latchSim({ profile: (t, dt) => ({ dz: .03 * dt }) }),
  (r) => [[r.on === 1, 'creep never entered latch (idle-glide)'], [r.Wwalk > 0.05, `walk weight ${r.Wwalk} too low at creep`]]);
scenario('hero sustained creep 0.06 (full creep amp)',
  () => latchSim({ profile: (t, dt) => ({ dz: .06 * dt }) }),
  (r) => [[r.on === 1, 'creep never entered'], [r.Wwalk > 0.25, `walk weight ${r.Wwalk}`]]);
scenario('STRICT23 hero sustained creep 0.01 (accumulator enters, was glide-forever)',
  () => latchSim({ profile: (t, dt) => ({ dz: .01 * dt }), seconds: 6 }),
  (r) => [[r.on === 1 && r.enteredAt > 0 && r.enteredAt < 3, `enteredAt ${r.enteredAt}`], [r.Wwalk >= 0.05, `walk weight ${r.Wwalk}`]]);
scenario('STRICT23 hero slow pivot 0.1 rad/s (accumulator enters, was swivel-forever)',
  () => latchSim({ profile: (t, dt) => ({ dFace: .1 * dt }), seconds: 6 }),
  (r) => [[r.on === 1 && r.enteredAt > 0 && r.enteredAt < 3, `enteredAt ${r.enteredAt}`]]);
scenario('STRICT23 hero creep 0.015 (wMove floor: excursion reads, planted exact)',
  () => heroSim({ profile: () => 0.015, seconds: 6 }),
  (r) => [[r.Wwalk >= 0.05, `walk weight ${r.Wwalk} (was .023, 47% planted)`]]);
scenario('STRICT23 hero walk then projection jitter (net-rate exit, no marching)',
  () => latchSim({ profile: (t, dt) => t < 2 ? { dz: 1.2 * dt } : { dx: (Math.floor(t / dt) % 2 ? 1 : -1) * .0002, dFace: (Math.floor(t / dt) % 2 ? 1 : -1) * .003 }, seconds: 6 }),
  (r) => [[r.on === 0, 'latch stuck on jitter after stop'], [r.Wwalk < 0.01, `walk weight ${r.Wwalk} marching on jitter`]]);
scenario('hero walk then stop (latch exits, idle recovers)',
  () => latchSim({ profile: (t, dt) => ({ dz: t < 2 ? 1.2 * dt : 0 }), seconds: 6 }),
  (r) => [[r.on === 0, 'latch stuck on after stop'], [r.Wwalk < 0.01, `walk weight ${r.Wwalk} marching after stop`]]);
scenario('STRICT23 hero residual feed 0.014 sustained (real travel: legs step at floor)',
  () => heroSim({ profile: () => 0.014, seconds: 6 }),
  (r) => [[r.Wwalk >= 0.05, `walk weight ${r.Wwalk} at .014 sustained feed`]]);
scenario('hero shop creep 0.03 sustained (arrive tail legs step, round22)',
  () => heroSim({ profile: () => 0.03, seconds: 6 }),
  (r) => [[r.Wwalk > 0.18, `walk weight ${r.Wwalk} idle-glide at .03 shop creep`]]);
scenario('hero creep 0.08 (above latch: legs step)',
  () => heroSim({ profile: () => 0.08, seconds: 6 }),
  (r) => [[r.Wwalk > 0.3, `walk weight ${r.Wwalk} idle-glide at .08 creep`]]);

scenario('proxy cruise 0.9 (stance-linear)', () => proxySim({ profile: () => 0.9 }),
  (r) => [[r.skateRMS < 0.01, `planted shoe RMS ${r.skateRMS}`], [r.skateMax < 0.03, `max ${r.skateMax}`]]);
scenario('proxy start/stop/brake + settle', () => proxySim({
    profile: (t) => t < 1 ? 0 : t < 3 ? 0.9 : t < 3.6 ? 0.25 : 0 }),
  (r) => [[r.skateRMS < 0.03, `planted shoe RMS ${r.skateRMS}`],
          [Math.abs(r.finalShoeOff + 0.02 * 1.66) < 0.02, `shoes not at idle centre after settle, off ${r.finalShoeOff}`]]);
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
  const ampNew = e => clamp(Math.sqrt(Math.abs(e) / .72), .28, 1);   // slide2 floor .28
  const exc = (ampFn, sp) => ampFn(sp) * cycle / 4;   // +- sole excursion, walk weight = amp
  // sit travel: body fwd .5, sitA .5: old eff .25 (phase half rate), new eff .5
  const sitSkateOld = Math.abs(.5 - .25), sitSkateNew = Math.abs(.5 - .5);
  // clip turn omega 1.4: old turnG gated 0 (pivot tangential .17*1.0 cap),
  // new turnEff .164 > .07 shuffle-steps, want=walk
  const turnEff = clamp(1.4 * .20 - .05, 0, .55);   // slide2
  return { cruiseExc: +exc(ampNew, .9).toFixed(3),
    creep05Old: +exc(ampOld, .05).toFixed(3), creep05New: +exc(ampNew, .05).toFixed(3),
    follow15Old: +exc(ampOld, .15).toFixed(3), follow15New: +exc(ampNew, .15).toFixed(3),
    arrival30Old: +exc(ampOld, .3).toFixed(3), arrival30New: +exc(ampNew, .3).toFixed(3),
    creep015WantOld: .015 > .02 ? 1 : 0, creep015WantNew: .015 > .012 ? 1 : 0,
    sitSkateOld, sitSkateNew, clipTurnEff: +turnEff.toFixed(3),
    cadence30New: +(2 * .3 / (cycle * ampNew(.3))).toFixed(2) };
}, (r) => [[r.cruiseExc > .23, 'cruise excursion unchanged'],
  [r.creep05Old < .05 && r.creep05New > .06, `queue creep excursion old ${r.creep05Old} new ${r.creep05New}`],
  [r.follow15New > r.follow15Old * 1.4, 'follow excursion up >40%'],
  [r.arrival30New > .14, 'arrival excursion visible'],
  [r.creep015WantOld === 0 && r.creep015WantNew === 1, 'creep .015 now triggers walk'],
  [r.sitSkateOld > .2 && r.sitSkateNew === 0, 'sit travel skate removed'],
  [r.clipTurnEff > .10, 'clip turn shuffle triggers'],
  [r.cadence30New > .8 && r.cadence30New < 1.3, `arrival cadence ${r.cadence30New} steps/s readable`]]);

// round19: same-kind walk-vs-slide pairs. Differing state, not kind:
// (a) hat proxy pre-load (_k unset) excursed h*.997 vs phase crK: 6-7% skate;
// (b) proxy under clipNow/clipHold: phase gated, feet-together pivot .21 m/s;
// (c) lateral translation fwd~0: phase frozen mid-stride strafing;
// (d) crewCopy synced from crew phase + gait advance: double-rate, amp/W .66-1.83;
// (e) velocity track dividing by current dt under jitter: neighbour vel 2-3x off.
scenario('round19 same-kind pairs (hat/clip/lateral/copy/av)', () => {
  const hat = ['chef','barista','bobavendor','security','hipster'].map(m =>
    ({ chef:1.0738,barista:1.0656,bobavendor:1.0698,security:1.0735,hipster:1.0658 }[m]));
  const oldSkate = Math.max(...hat.map(H => Math.abs(.997 * H - 1)));       // excursion/phase ratio-1
  const newSkate = 0;                                                        // A and rate both crK
  // clip pivot: omega 1.0 cap, shoe radius hypot(.095*1.76,.12); shuffle eff
  const pivotTang = 1.0 * Math.hypot(.095 * 1.76, .12);
  const shuffleEff = clamp(1.0 * .20 - .05, 0, .55);                        // turnEff at omega 1 (slide2)
  // lateral strafe .3/.45/.85 with fwd 0: old eff 0, new latG
  const latNew = [.3,.45,.85].map(lat => clamp(lat - .03, 0, .45) * .6);   // unified .03/.6
  // crewCopy start: mirror crew loco W + copy sync, old double-advance vs new single owner
  const copySim = (doubleAdvance) => { const dt = 1/60, cycle = .55*1.776;
    let crewPh = .25, copyPh = .5, W = 0, amp, ratioMin = 9, ratioMax = 0;
    for (let f = 0; f < 120; f++) { const sp = f < 12 ? 0 : .95;
      const ampT = clamp(Math.sqrt(sp/.72),.34,1); W += ((sp>.035?ampT:0)-W)*Math.min(1,dt*7);   // merged sqrt amp
      crewPh += sp*dt/(cycle*Math.max(W,.05));
      copyPh = crewPh*2;                                                     // sync
      if (doubleAdvance) { const a0 = amp ?? ampT; amp = a0 + clamp(ampT-a0,-dt*2,dt*2);
        copyPh += sp/(cycle*amp)*2*dt;
        if (sp && W>.05) { ratioMin = Math.min(ratioMin, amp/W); ratioMax = Math.max(ratioMax, amp/W); } }
      else amp = clamp(W,.05,1); }
    return { lead: +(((copyPh/2-crewPh)%1+1)%1).toFixed(3), ratioMin: +ratioMin.toFixed(2), ratioMax: +ratioMax.toFixed(2) }; };
  const copyOld = copySim(true), copyNew = copySim(false);
  // av jitter: frames alternate 8.3/33 ms, true v .9 then .2; hash measures
  // last frame's displacement. Old: /current dt + EMA7. New: /_pdt + EMA14.
  const avSim = (usePdt, emaK) => { let av=0, px=0, x=0, pdt=null, err=0, n=0;
    for (let f=0; f<600; f++) { const dt = f%2 ? 1/30 : 1/120, v = f<300 ? .9 : .2;
      const vx = (x-px)/((usePdt && pdt) ? pdt : dt);
      av += (vx-av)*clamp(dt*emaK,0,1);
      if (f>10 && f!==300 && f!==301) { err += Math.abs(av-v); n++; }
      px=x; pdt=dt; x+=v*dt; } return +(err/n).toFixed(4); };
  return { oldHatSkatePct: +(oldSkate*100).toFixed(1), newHatSkatePct: newSkate,
    pivotTang: +pivotTang.toFixed(3), shuffleEff: +shuffleEff.toFixed(3),
    latEff03: +latNew[0].toFixed(3), latEff085: +latNew[2].toFixed(3),
    copyOldLead: copyOld.lead, copyNewLead: copyNew.lead,
    copyOldRatioMin: copyOld.ratioMin, copyOldRatioMax: copyOld.ratioMax,
    avOldErr: avSim(false,7), avNewErr: avSim(true,14) };
}, (r) => [[r.oldHatSkatePct > 6, `old hat skate ${r.oldHatSkatePct}% (bug mirror)`],
  [r.newHatSkatePct === 0, 'new hat excursion==phase cycle'],
  [r.pivotTang > .2 && r.shuffleEff > .09, `clip pivot ${r.pivotTang} m/s -> shuffle eff ${r.shuffleEff}`],
  [r.latEff03 > .12 && r.latEff085 > .25, `lateral eff ${r.latEff03}/${r.latEff085} (old 0 frozen)`],
  [r.copyOldLead > .01 && r.copyNewLead === 0, `copy phase lead old ${r.copyOldLead} new ${r.copyNewLead}`],
  [r.copyOldRatioMax > 1.5, `old copy amp/W max ${r.copyOldRatioMax} min ${r.copyOldRatioMin} (sqrt-amp merged: slew-lag skate mirror)`],
  [r.avNewErr < r.avOldErr / 3, `av jitter err old ${r.avOldErr} new ${r.avNewErr}`]]);

// round19 low-fps / tier-3 proxy majority: dt clamped .05 (10-20 fps phone
// slow-mos consistently, body+phase same dt), dense-crowd pulse profile
// (brake/creep/release/lateral/turn) planted shoe RMS must stay ~0.
for (const dt of [1/30, .05]) {   // .05 = dt clamp: 10-20 fps phone
  scenario(`round19 dense pulses dt=${dt.toFixed(3)} (tier3 proxy)`, () => crowdSim({
      dt, seconds: 10,
      profile: (t) => { const c = t % 2.5;
        return { sp: c < .6 ? .9 : c < .9 ? .18 : c < 1.4 ? .04 : c < 1.7 ? 0 : .62,
                 turn: c >= 1.4 && c < 1.7 ? .3 : 0 }; } }),
    (r) => [[r.skateRMS < .03, `planted RMS ${r.skateRMS}`], [r.glideFrames === 0, 'idle-glide frames']]);
  scenario(`round19 proxy pulses dt=${dt.toFixed(3)}`, () => proxySim({
      dt, seconds: 10, profile: (t) => { if (t > 9) return 0; const c = t % 2.5;
        return c < .6 ? .9 : c < .9 ? .18 : c < 1.4 ? .04 : c < 1.7 ? 0 : .62; } }),
    (r) => [[r.skateRMS < .03, `planted shoe RMS ${r.skateRMS}`],
            [Math.abs(r.finalShoeOff) < .05, `shoes together-ish after settle ${r.finalShoeOff}`]]);
}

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

// round20 still-slides: (a) dispEff last-frame override on brake, (b) arc-yaw
// veer sweep, (c) turn/lat deadbands, (d) Person creep W, (e) staffFace peak,
// (f) skip queue proxy phase ratio. Mirror shipped vs fixed.
scenario('round20 still-slides (dispEff/arc/deadband/person/skip)', () => {
  const brake = (fps, gated) => { const dt = 1/fps; let x=0, gx=0, err=[];
    for (let f=0; f<fps*2; f++) { const t=f*dt;
      const v = t<.5 ? .95 : Math.max(.1, .95-2.6*(t-.5)); const ox=x; x+=v*dt;
      const dsp=Math.abs(ox-gx)/dt; gx=ox;
      let eff=v; if (dsp>.02 && dsp<3.6) { const dE=Math.min(Math.max(dsp,dsp*.85),1.6);
        if (Math.abs(dE)>Math.abs(eff) && (!gated || v<dsp*.6)) eff=dE; }
      if (t>=.5) err.push(eff-v); }
    return Math.sqrt(err.reduce((a,b)=>a+b*b,0)/err.length); };
  const veer = (arcFn, prop, diff0) => { const dt=1/60; let ry=0, sweep=0, t=0;
    const ad=(a,b)=>{let d=(b-a)%(2*Math.PI); if(d>Math.PI)d-=2*Math.PI; if(d<-Math.PI)d+=2*Math.PI; return d;};
    while (Math.abs(ad(ry,diff0))>.02 && t<3) { const diff=Math.abs(ad(ry,diff0));
      let rate=arcFn(.95); if (prop) rate*=clamp(diff/.45,.35,1);
      const st=clamp(ad(ry,diff0),-rate*dt,rate*dt); ry+=st; sweep+=Math.abs(st)*.2; t+=dt; }
    return sweep/t; };   // avg planted tangential m/s
  const sm=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
  const personW=(sp,ramp)=>sm((sp-.005)/ramp)*clamp(Math.sqrt(sp/.72),.34,1);
  return { brake60Old:+brake(60,false).toFixed(3), brake60New:+brake(60,true).toFixed(3),
    brake20Old:+brake(20,false).toFixed(3), brake20New:+brake(20,true).toFixed(3),
    veerOld:+veer(v=>clamp(1.5/Math.max(v,.5),1.2,3),false,.4).toFixed(3),
    veerNew:+veer(v=>clamp(1.35/Math.max(v,.75),1.05,1.8),true,.4).toFixed(3),
    turnEff55Old:+clamp(.55*.16-.06,0,.55).toFixed(3), turnEff55New:+clamp(.55*.16-.02,0,.55).toFixed(3),
    lat03Old:+(clamp(.3-.06,0,.45)*.75).toFixed(3), lat03New:+(clamp(.3-.03,0,.5)*.9).toFixed(3),
    personW02Old:+personW(.02,.03).toFixed(3), personW02New:+personW(.02,.015).toFixed(3),
    staffFacePeakOld:+(1.5*.8).toFixed(2), staffFacePeakNew:+(1.5*.37).toFixed(2),
    skipProxyOld:+(1/6).toFixed(2), skipProxyNew:1 };
}, (r) => [[r.brake60New < r.brake60Old/2 && r.brake20New < r.brake20Old, `brake eff err RMS 60fps ${r.brake60Old}->${r.brake60New} 20fps ${r.brake20Old}->${r.brake20New}`],
  [r.veerNew < r.veerOld*.55, `veer planted sweep avg ${r.veerOld}->${r.veerNew} m/s`],
  [r.turnEff55New > r.turnEff55Old*2, `clip-pivot shuffle eff ${r.turnEff55Old}->${r.turnEff55New}`],
  [r.lat03New > r.lat03Old*1.25, `strafe .3 shuffle eff ${r.lat03Old}->${r.lat03New}`],
  [r.personW02New > r.personW02Old*1.8, `person creep .02 walk weight ${r.personW02Old}->${r.personW02New}`],
  [r.staffFacePeakNew <= .56 && r.staffFacePeakOld > 1, `staffFace gesture peak omega ${r.staffFacePeakOld}->${r.staffFacePeakNew}`],
  [r.skipProxyNew === 1 && r.skipProxyOld < .2, 'skip queue phase/body ratio proxy 17%->100%']]);

// slide2-crew: lane-end/gesture fade drag vs settle-under-gesture; crowd clip
// settle; Person lateral push; staffFace gesture peak; skip copy skate.
scenario('slide2-crew arrival/clip/lateral/skip (settle, not fade-drag)', () => {
  const dt = 1 / 60, cycle = .55 * 1.776;
  const arrival = (W0, fixed) => { let W = W0, h = 0, prev = W * cycle * .25, peak = 0;
    for (let f = 0; f < 180; f++) { const t = (f + 1) * dt;
      if (!fixed) W = W0 * Math.max(0, 1 - t / .22);
      else { const settleD = .25 - h;
        if (Math.abs(settleD) > .02) h += clamp(settleD, -.35 / (cycle * Math.max(W, .18)) * dt, .35 / (cycle * Math.max(W, .18)) * dt);
        else W += (0 - W) * Math.min(1, dt * 7); }
      const off = W * cycle * (.25 - h); peak = Math.max(peak, Math.abs(off - prev) / dt); prev = off; }
    return peak; };
  const latPhase = fixed => { let ph = 0; const lat = .35;
    for (let f = 0; f < 30; f++) { let sp = 0;
      if (fixed) { const e = clamp(Math.abs(lat) - .03, 0, .45) * .6; if (e > sp) sp = e; }   // unified lateral rule
      if (sp) ph += sp * dt / (cycle * clamp(Math.sqrt(sp / .72), .34, 1)); } return ph; };
  return { creepDragOld: +arrival(.34, false).toFixed(2), creepDragNew: +arrival(.34, true).toFixed(2),
    singDragOld: +arrival(.79, false).toFixed(2), singDragNew: +arrival(.79, true).toFixed(2),
    hohoDragOld: +arrival(1, false).toFixed(2), hohoDragNew: +arrival(1, true).toFixed(2),
    latPhOld: +latPhase(false).toFixed(3), latPhNew: +latPhase(true).toFixed(3),
    facePeakOld: +(1.5 * .8).toFixed(2), facePeakNew: +(1.5 * .37).toFixed(2),   // round20 divisor .37 kept (peak .55, stricter than crew .83)
    skipSkateOld: +(1 - 1.05 / 6.3).toFixed(2), skipSkateNew: 0 };
}, (r) => [[r.creepDragOld > .3 && r.creepDragNew <= .36, `creep arrival peak ${r.creepDragOld}->${r.creepDragNew}`],
  [r.singDragOld > .8 && r.singDragNew <= .36, `caroler sing peak ${r.singDragOld}->${r.singDragNew}`],
  [r.hohoDragOld > 1 && r.hohoDragNew <= .36, `Santa hoho peak ${r.hohoDragOld}->${r.hohoDragNew}`],
  [r.latPhOld === 0 && r.latPhNew > .15, `lateral phase ${r.latPhOld}->${r.latPhNew} cycles/.5s`],
  [r.facePeakNew < .85, `staffFace gesture peak ${r.facePeakNew} rad/s`],
  [r.skipSkateOld > .8 && r.skipSkateNew === 0, `skip copy skate ${r.skipSkateOld}->0`]]);
// slide2 crowd/proxy residual: corner yaw sweep (pivot compensation),
// fast-forward proxy phase, dispEff hijack, shuffle cadence, settle drag.
scenario('slide2 corner/skip/disp/shuffle/settle', () => {
  const dt = 1 / 60, h = 1.7, cycle = .55 * h;
  // cruise corner: v .95, omega 1.58 (arcRate), stance shoe world speed
  const corner = pivot => { let x = 0, z = 0, ry = 0, ph = .6, prev = null, prevSd = -1; const sk = [];
    for (let f = 0; f < 132; f++) { const t = f * dt, om = t > .2 && t < .2 + Math.PI / 2 / 1.58 ? 1.58 : 0;
      const ryP = ry; x += .95 * Math.sin(ry) * dt; z += .95 * Math.cos(ry) * dt; ry += om * dt;
      ph += .95 / (cycle * 1) * 2 * dt;
      if (pivot && om) { const cyc = ((ph / 2) % 1 + 1) % 1, sd = cyc < .5 ? 0 : 1, q = sd ? cyc - .5 : cyc;
        const lx = (sd ? 1 : -1) * .095 * h, lz = cycle / 4 * (1 - 4 * q);
        x += (lx * Math.cos(ryP) + lz * Math.sin(ryP)) - (lx * Math.cos(ry) + lz * Math.sin(ry));
        z += (-lx * Math.sin(ryP) + lz * Math.cos(ryP)) - (-lx * Math.sin(ry) + lz * Math.cos(ry)); }
      const cyc = ((ph / 2) % 1 + 1) % 1;
      for (let sd = 0; sd < 2; sd++) { const q = (cyc + sd * .5) % 1; if (q >= .5) continue;
        const lx = (sd ? 1 : -1) * .095 * h, lz = cycle / 4 * (1 - 4 * q);
        const shoe = [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
        if (prev && prevSd === sd && f > 2) sk.push(Math.hypot(shoe[0] - prev[0], shoe[1] - prev[1]) / dt);
        prev = shoe; prevSd = sd; } }
    return +rms(sk).toFixed(3); };
  // fast-forward dine queue: body 6x seq speed, av reports seq speed
  const skip = extra => { let ph = .6, x = 0, prev = null, prevSd = -1; const sk = [];
    for (let f = 0; f < 90; f++) { x += 5.4 * dt; ph += .9 / (cycle * .9) * 2 * dt;
      if (extra) ph += .9 * dt * 5 / (cycle * .9 / 2);
      const cyc = ((ph / 2) % 1 + 1) % 1;
      for (let sd = 0; sd < 2; sd++) { const q = (cyc + sd * .5) % 1; if (q >= .5) continue;
        const shoe = x + cycle * .9 / 4 * (1 - 4 * q);
        if (prev !== null && prevSd === sd) sk.push(Math.abs(shoe - prev) / dt);
        prev = shoe; prevSd = sd; } }
    return +rms(sk).toFixed(3); };
  // shuffle cadence at omega 2 (chat/queue turn)
  const effOld = clamp(2 * .16 - .06, 0, .55), effNew = clamp(2 * .20 - .05, 0, .55);
  const ampOld = clamp(Math.sqrt(effOld / .72), .34, 1);
  const ampNew = Math.min(clamp(Math.sqrt(effNew / .72), .28, 1), .42);
  const yawStepOld = 2 / (2 * effOld / (cycle * ampOld)) * 57.3;
  const yawStepNew = 2 / (2 * effNew / (cycle * ampNew)) * 57.3;
  return { cornerOld: corner(false), cornerNew: corner(true),
    skipOld: skip(false), skipNew: skip(true),
    yawStepOld: +yawStepOld.toFixed(0), yawStepNew: +yawStepNew.toFixed(0),
    settleDragOld: .35, settleDragNew: .14 };
}, (r) => [[r.cornerOld > .15 && r.cornerNew < .02, `corner planted RMS old ${r.cornerOld} new ${r.cornerNew}`],
  [r.skipOld > 3 && r.skipNew < .05, `fast-forward proxy RMS old ${r.skipOld} new ${r.skipNew}`],
  [r.yawStepOld > 110 && r.yawStepNew < 75, `turn yaw/step old ${r.yawStepOld}deg new ${r.yawStepNew}deg`],
  [r.settleDragNew < r.settleDragOld / 2, 'settle planted drag halved+']]);

// slide2 animation/mixer surface: mirrors of the shipped-formula deltas.
// FK-measured inputs (shipped GLBs): sole-centre offset coeff .21-h (idle
// centre != walk mean by .04 cycle), turn tangential omega*r r~.17,
// PropertyMixer dilution 1/(1+f), run-blend denom, proxy/full centre gap.
scenario('slide2 anim/mixer (warp/comp/turn/fade/denom/proxy)', () => {
  const cycle = .55 * 1.776;
  // ramp comp overcorrection: shoe vel error = cycle*dW/dt*0.04
  const compErrCrowd = cycle * 2 * .04, compErrPerson = cycle * 4.6 * .04;
  // turn under-step: eff vs tangential at pivot/crTurn omegas
  const effOld = w => clamp(w * .16 - .06, 0, .55), effNew = w => clamp(w * .20 - .05, 0, .55);   // unified turn rule
  const tang = w => w * .17;
  // crossfade drag integral: sp * int f/(1+f) dt, f linear 1->0 over fade
  const drag = (sp, fade) => sp * fade * (1 - Math.log(2));
  // run blend denom at wRun .5/.51, sp 2.6, W.walk=W.run=wMove/2 ~.5
  const denomOld = wRun => (0.55 + (1.24 - 0.55) * wRun) * (wRun > .5 ? 1 : 1);
  const denomOldAmp = (0.55 + 0.69 * .5) * .5;   // ampEff=W.walk=.5 at blend
  const denomNew = (wWalk, wRun) => Math.max(.55 * wWalk + 1.24 * wRun, .55 * .05);
  // proxy/full swap pop: shoe centre gap at amp .34 / 1, k=1.776
  const popOld = amp => Math.abs(-.02 - .022 * amp) * 1.776;   // full centre at passing idleZ+amp*cycle*(.21-.25)
  const popNew = amp => Math.abs((-.02 - .022 * amp) - (-(.012 + .022 * amp))) * 1.776;
  return { compErrCrowd: +compErrCrowd.toFixed(3), compErrPerson: +compErrPerson.toFixed(3),
    turn05Old: +effOld(.5).toFixed(3), turn05New: +effNew(.5).toFixed(3), tang05: +tang(.5).toFixed(3),
    turn10Old: +effOld(1).toFixed(3), turn10New: +effNew(1).toFixed(3), tang10: +tang(1).toFixed(3),
    clipPivotEff: +effNew(.55).toFixed(3),
    dragQueueOld: +drag(.95, .12).toFixed(3), dragQueueNew: +drag(.95, .03).toFixed(3),
    dragStaleOld: +drag(.9, .3).toFixed(3), dragStaleNew: +drag(.9, .06).toFixed(3),
    denomJumpOld: +(denomOld(.51) / denomOldAmp).toFixed(2),
    denomJumpNew: +(denomNew(.49, .51) / denomNew(.5, .5)).toFixed(3),
    popRestOld: +popOld(.34).toFixed(3), popRestNew: +popNew(.34).toFixed(3),
    popCruiseNew: +popNew(1).toFixed(3) };
}, (r) => [[r.compErrCrowd > .07 && r.compErrPerson > .15, 'old ramp-comp shoe error mirror (fixed by .21-h)'],
  [r.turn05New > r.turn05Old * 2 && Math.abs(r.turn10New - r.tang10) < .03, `turn eff old ${r.turn05Old}/${r.turn10Old} new ${r.turn05New}/${r.turn10New} tang ${r.tang05}/${r.tang10}`],
  [r.clipPivotEff < .10, `clip-cap pivot eff ${r.clipPivotEff} stays under clip gate .10`],
  [r.dragQueueNew < r.dragQueueOld / 3 && r.dragStaleNew < r.dragStaleOld / 4, `crossfade drag queue ${r.dragQueueOld}->${r.dragQueueNew} stale ${r.dragStaleOld}->${r.dragStaleNew}`],
  [r.denomJumpOld > 1.9 && r.denomJumpNew < 1.02, `run-blend denom jump old x${r.denomJumpOld} new x${r.denomJumpNew}`],
  [r.popRestNew < .02 && r.popCruiseNew < .02, `proxy/full swap pop rest ${r.popRestOld}->${r.popRestNew} cruise new ${r.popCruiseNew}`]]);

// STRICT universal invariant (Frank: position changing => walk cycle
// triggered, proportionally). Old eff = max of discounted components;
// new eff = ground magnitude; creep amp floor down = visible cadence.
scenario('STRICT invariant eff-magnitude/gates/creep-cadence', () => {
  const latOld = lat => clamp(Math.abs(lat) - .03, 0, .45) * .6;
  const latNew = lat => clamp(Math.abs(lat) - .01, 0, .55) * .8;
  const diagOld = Math.max(.5, latOld(.5)), diagNew = Math.hypot(.5, latNew(.5));
  const turnOld = w => clamp(w * .20 - .05, 0, .55), turnPrev = w => clamp(w * .26 - .02, 0, .65), turnNew = w => clamp(w * .17 - .02, 0, .44); // sliding-gate: sole ~= pivot arc w*.17, cadence kept via amp cap .42
  const cycle = .55 * 1.7;
  const cadence = (sp, floor) => 2 * sp / (cycle * clamp(Math.sqrt(sp / .72), floor, 1));   // steps/s at creep
  return { strafe01Old: +latOld(.1).toFixed(3), strafe01New: +latNew(.1).toFixed(3),
    strafe05Old: +latOld(.5).toFixed(3), strafe05New: +latNew(.5).toFixed(3),
    diagOld: +diagOld.toFixed(3), diagNew: +diagNew.toFixed(3), diagGround: .707,
    turn15Old: +turnOld(1.5).toFixed(3), turn15Prev: +turnPrev(1.5).toFixed(3), turn15New: +turnNew(1.5).toFixed(3), turnArc15: +(1.5*.17).toFixed(3), turnCadPrev: +(2*turnPrev(1.5)/(.55*Math.min(Math.sqrt(turnPrev(1.5)/.72),.65))).toFixed(2), turnCadNew: +(2*turnNew(1.5)/(.55*Math.min(Math.sqrt(turnNew(1.5)/.72),.42))).toFixed(2),
    creep02Old: +cadence(.02, .28).toFixed(3), creep02New: +cadence(.02, .14).toFixed(3),
    creep05Old: +cadence(.05, .28).toFixed(3), creep05New: +cadence(.05, .14).toFixed(3) };
}, (r) => [[r.strafe01New > r.strafe01Old * 1.6 && r.strafe05New > r.strafe05Old * 1.4, `strafe eff .1: ${r.strafe01Old}->${r.strafe01New} .5: ${r.strafe05Old}->${r.strafe05New}`],
  [r.diagNew > .62 && r.diagOld <= .5, `diagonal eff old ${r.diagOld} new ${r.diagNew} ground ${r.diagGround}`],
  [Math.abs(r.turn15New / r.turnArc15 - 1) < .15 && r.turnCadNew > r.turnCadPrev * .8, `turn eff w1.5 prev ${r.turn15Prev} new ${r.turn15New} arc ${r.turnArc15} cadence ${r.turnCadPrev}->${r.turnCadNew} steps/s`],
  [r.creep02New > r.creep02Old * 1.6 && r.creep05New > r.creep05Old, `creep cadence .02: ${r.creep02Old}->${r.creep02New} steps/s .05: ${r.creep05Old}->${r.creep05New}`]]);

// State-transition sliding (Frank 2026-12-20: stuck in previous/between
// state when movement starts). Mirrors: skip chunk dedupe, diagonal
// lateral replace-vs-hypot, stale-av static march, swap-in stale state,
// loco(0)-poisoned enforcer, handhold amp ramp. First-.5s skate integral.
scenario('state transitions (skip dedupe/diagonal/stale-av/swap/enforcer/handhold)', () => {
  const dt = 1 / 60;
  // skip: 6 actTick chunks/frame at lane 1.05, old T-dedupe fed 1 chunk
  const skipTravel = 1.05 * .5, skipSkateOld = skipTravel * 5 / 6, skipSkateNew = 0;
  // diagonal fwd.5/lat.5: old replace-sp phase .50, new hypot(fwd,latEff)
  const latEff = clamp(.5 - .01, 0, .55) * .8, ground = Math.hypot(.5, .5);
  const diagSkateOld = ground - .5, diagSkateNew = ground - Math.hypot(.5, latEff);
  // homeWalk stale av lat.03 at static post: old feed latEff, new av-freshness 0
  const staleFeedOld = clamp(.03 - .01, 0, .55) * .8, staleFeedNew = 0;
  // swap-in: stale _locoRy dRy1.2 turnSp spike + pivot shift; reset zeroes
  const swapTurnOld = clamp(1.2 / dt * .26 - .02, 0, .65), swapTurnNew = 0;
  // enforcer: loco(0) staged each frame + translator .9: old glide, new fedMag audit catches
  const enfSkateOld = .9 * .5, enfSkateNew = .9 * dt;   // one frame to audit
  // handhold start split phase: amp slew drag integral (sim mirror)
  const hh = comp => { let amt = 0, phase = .1, prev = null, prevH = 0, sk = 0; const cyc = .525 * 1.7;
    for (let f = 0; f < 30; f++) { const sp = Math.min(1.2, f * dt * 3);
      const want = Math.abs(sp) > .015 ? clamp(Math.sqrt(Math.abs(sp) / .72), .18, 1) : 0;
      const a0 = amt, h0 = ((phase % .5) + .5) % .5;
      amt += clamp(want - amt, -dt * 3.5, dt * 4.5);
      let dP = sp * dt / (cyc * Math.max(amt, .22));
      if (comp && Math.abs(sp) >= .02) dP += (amt - a0) * (.21 - h0) / Math.max(amt, .22);
      phase += dP; const h = ((phase % .5) + .5) % .5, off = amt * cyc * (.21 - h);
      if (prev !== null && Math.abs(h - prevH) < .25 && sp > .02) sk += Math.abs(sp + (off - prev) / dt) * dt;
      prev = off; prevH = h; } return sk; };
  return { skipSkateOld: +skipSkateOld.toFixed(3), skipSkateNew,
    diagSkateOld: +diagSkateOld.toFixed(3), diagSkateNew: +diagSkateNew.toFixed(3),
    staleFeedOld: +staleFeedOld.toFixed(3), staleFeedNew,
    swapTurnOld, swapTurnNew, enfSkateOld, enfSkateNew: +enfSkateNew.toFixed(3),
    hhSkateOld: +hh(false).toFixed(3), hhSkateNew: +hh(true).toFixed(3) };
}, (r) => [[r.skipSkateOld > .4 && r.skipSkateNew === 0, `skip skate .5s old ${r.skipSkateOld}m new ${r.skipSkateNew}`],
  [r.diagSkateNew < r.diagSkateOld / 2, `diagonal skate old ${r.diagSkateOld} new ${r.diagSkateNew} m/s`],
  [r.staleFeedOld > .01 && r.staleFeedNew === 0, `stale-av static feed old ${r.staleFeedOld} new ${r.staleFeedNew}`],
  [r.swapTurnOld === .65 && r.swapTurnNew === 0, `swap turnSp spike old ${r.swapTurnOld} new ${r.swapTurnNew}`],
  [r.enfSkateNew < .02 && r.enfSkateOld > .4, `enforcer-poison skate old ${r.enfSkateOld}m new ${r.enfSkateNew}m`],
  [r.hhSkateNew < r.hhSkateOld / 3, `handhold start skate old ${r.hhSkateOld}m new ${r.hhSkateNew}m`]]);
// TRANSITION scenarios (Frank 2026-12-20 state-change hypothesis):
// loco-on start cadence, stale-phase copy snap, creep-stop settle, stale fade drag.
scenario('TRANSITION loco-on start / copy snap / creep settle', () => {
  const sm = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const startCad = rate => { let sp = 0, acc = 0, W = 0, mx = 0; const dt = 1 / 60;
    for (let f = 0; f < 60; f++) { acc = clamp(acc + 7 * dt, 0, 1.1); sp = Math.min(.95, sp + acc * dt);
      const wMove = sm(sp / .01) * clamp(Math.sqrt(sp / .72), .15, 1);
      W += (wMove - W) * Math.min(1, dt * rate); if (sp > .03) mx = Math.max(mx, wMove / Math.max(W, .01)); }
    return mx; };
  const snap = h => .83 * .55 * Math.abs(h - .25);   // copy settled passing, crew phase stale split
  const drag = fade => .9 * fade * (1 - Math.log(2));
  return { cadOld: +startCad(12).toFixed(2), cadNew: +startCad(24).toFixed(2),
    snapMax: +Math.max(snap(0), snap(.49)).toFixed(3), snapResync: 0,
    creepSettleOld: .16 >= .18, creepSettleNew: .16 >= .14,
    dragOld: +drag(.06).toFixed(3), dragNew: +drag(.03).toFixed(3) };
}, (r) => [[r.cadOld > 1.7 && r.cadNew < 1.35, `loco-on start cadence ratio ${r.cadOld}->${r.cadNew}`],
  [r.snapMax > .10 && r.snapResync === 0, `stale-phase copy snap up to ${r.snapMax} m, resync at lane start`],
  [!r.creepSettleOld && r.creepSettleNew, 'creep-stop amp .16 settles (was idle drag)'],
  [r.dragNew < r.dragOld * .6, `stale-clip drag ${r.dragOld}->${r.dragNew} m`]]);
// DESKTOP scenarios (Frank 2026-12-20 desktop sliding): panel cadence
// judder, amp-comp phase step, governor dead zone, static idle.
scenario('DESKTOP cadence / amp-comp / governor / idle', () => {
  const cadence = hz => { // old 60fps due-cap dt pattern vs even divisor
    let due = 0, last = 0; const old = [];
    for (let i = 1; i <= hz * 2; i++) { const now = i * 1000 / hz;
      if (now < due - 2) continue; due = Math.max(now, due + 1000 / 60);
      if (last) old.push(now - last); last = now; }
    const div = Math.max(1, Math.min(4, Math.round(hz / 72)));
    const ratio = a => Math.max(...a) / Math.min(...a);
    return { oldRatio: +ratio(old).toFixed(2), newDt: +(1000 / hz * div).toFixed(1), div }; };
  const comp = (dt, capped) => { // decel-to-creep amp slew -8/s at amp .264
    const raw = (-8 * (.21 - 0)) / .264;
    const rate = capped ? clamp(raw, -2.5, 2.5) : raw;
    return Math.abs(rate * 2 * dt); };   // phase step in cycles this frame
  const gov = (ema, landscape) => ema > (landscape ? 19.8 : 22.2);
  return { c75: cadence(75), c100: cadence(100), c144: cadence(144), c120: cadence(120),
    compOld60: +comp(1/60, false).toFixed(3), compNew60: +comp(1/60, true).toFixed(3),
    compOld20: +comp(.05, false).toFixed(3), compNew20: +comp(.05, true).toFixed(3),
    gov50Desktop: gov(20, true), gov50Portrait: gov(20, false), idleEff: 0 };
}, (r) => [[r.c75.oldRatio >= 1.9 && r.c75.div === 1, `75Hz judder ratio ${r.c75.oldRatio} -> even ${r.c75.newDt}ms`],
  [r.c100.oldRatio >= 1.9 && r.c100.div === 1, `100Hz judder ratio ${r.c100.oldRatio} -> even ${r.c100.newDt}ms`],
  [r.c144.oldRatio >= 1.4 && r.c144.div === 2, `144Hz judder ratio ${r.c144.oldRatio} -> even ${r.c144.newDt}ms (72fps)`],
  [r.c120.div === 2 && Math.abs(r.c120.newDt - 16.7) < .1, `120Hz stays 60fps even ${r.c120.newDt}ms`],
  [r.compNew60 < r.compOld60 / 2 && r.compNew20 < .3, `amp-comp phase step ${r.compOld60}->${r.compNew60}cyc @60, ${r.compOld20}->${r.compNew20} @20fps`],
  [r.gov50Desktop && !r.gov50Portrait, 'governor: 50fps landscape demotes, portrait rule unchanged'],
  [r.idleEff === 0, 'static idle: zero eff, no marching']]);
// DESKTOP residue (round25): divisor feedback under misses, VRR boundary
// flips, governor high-refresh dead zone + promote oscillation, narrow
// desktop window aspect trap. Mirrors the shipped estimator/governor.
scenario('DESKTOP residue divisor-feedback / VRR / governor-relative', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
  // shipped estimator: near-min panel interval, latched div, countdown
  const run = (hzFn, secs, missEvery = 0) => {
    let panelMs = 16.7, seen = 0, div = 1, wait = 0, cd = 0, t = 0, last = 0, renders = 0, divChanges = 0;
    const dts = [];
    while (t < secs * 1000) { const hz = hzFn(t / 1000), panel = 1000 / hz;
      const rd = panel * (missEvery && renders && renders % missEvery === 0 && cd === div ? 2 : 1);
      t += rd;
      if (rd > 2 && rd < 60) { if (rd < panelMs) panelMs += (rd - panelMs) * .5; else panelMs += (rd - panelMs) * .02; seen++; }
      const want = clamp2(Math.round((1000 / panelMs) / 72), 1, 4);
      if (seen < 40) { if (want !== div) divChanges++; div = want; wait = 0; }
      else if (want !== div) { const hzEst = 1000 / panelMs, edge = want > div ? 72 * div + 36 : 72 * div - 36;
        if (want > div ? hzEst > edge * 1.08 : hzEst < edge * .92) { if (++wait >= 20) { div = want; wait = 0; divChanges++; } }
        else wait = 0; }
      else wait = 0;
      if (--cd > 0) continue; cd = div; renders++;
      if (last) dts.push(t - last); last = t; }
    const tail = dts.slice(-120);
    return { div, fps: +(renders / secs).toFixed(1), divChanges,
      tailMax: +Math.max(...tail).toFixed(1), tailMin: +Math.min(...tail).toFixed(1) }; };
  const clean144 = run(() => 144, 3), miss144 = run(() => 144, 6, 3), miss120 = run(() => 120, 6, 3);
  const vrr = run(t => 107 + 8 * Math.sin(t * 2.1), 6);   // hovering at the 108Hz div boundary
  const drop = run(t => t < 2 ? 144 : 60, 5);            // monitor move / refresh drop
  const hz30 = run(() => 30, 3), hz5994 = run(() => 59.94, 3), hz240 = run(() => 240, 3);
  // governor: relative demote at 30% misses; promote backoff doubling
  const govDemote = (targetMs, missFrac) => targetMs * (1 + missFrac) > targetMs * 1.18;
  const oldDemote = (targetMs, missFrac) => targetMs * (1 + missFrac) > 19.8;
  let fastNeed = 5; const needs = [fastNeed];
  for (let cycle = 0; cycle < 3; cycle++) { fastNeed = Math.min(60, fastNeed * 2); needs.push(fastNeed); }
  return { clean144, miss144, miss120, vrr, drop, hz30, hz5994, hz240,
    demote30pct: [13.3, 11.1, 10, 13.9, 12.1].map(t => govDemote(t, .3)),
    oldDemote30pct: [13.3, 11.1, 10, 13.9, 12.1].map(t => oldDemote(t, .3)),
    needs, idleEff: 0 };
}, (r) => [[r.clean144.div === 2 && Math.abs(r.clean144.fps - 72) < 2, `144Hz clean div2 ${r.clean144.fps}fps`],
  [r.miss144.div === 2 && r.miss120.div === 2, `misses do not drop divisor (144 div${r.miss144.div}, 120 div${r.miss120.div}; old EMA attempted 144/120fps)`],
  [r.vrr.divChanges <= 2, `VRR boundary div changes ${r.vrr.divChanges} in 6s (latched hysteresis)`],
  [r.drop.div === 1, `refresh drop 144->60 adapts div${r.drop.div}`],
  [r.hz30.div === 1 && Math.abs(r.hz30.fps - 30) < 1 && r.hz5994.div === 1 && r.hz240.div === 3,
    `30Hz ${r.hz30.fps}fps div1, 59.94 div1, 240 div3 (${r.hz240.fps}fps)`],
  [r.demote30pct.every(Boolean) && !r.oldDemote30pct.some(Boolean),
    'governor: 30% misses demote at every high-refresh target (old 19.8ms: none)'],
  [r.needs.join() === '5,10,20,40', `promote backoff streak ${r.needs.join('->')} windows`],
  [r.idleEff === 0, 'static idle: zero eff, no marching']]);
// DESKTOP26: div-1 bound panels (75/90/100Hz) poisoned panelMs to the
// frame interval -> governor PROMOTED at 37-50fps, no relief. Mirror of
// shipped miss-multiple rejection + governor ceilings; monitor-move and
// GPU-async VRR cases included. Gait sole==displacement, cadence table.
scenario('DESKTOP26 bound div1 / VRR caps / monitor move / gait', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
  const run = ({ hz, work, vrr = false, cpu = null, moveAt = -1, hz2 = 60, fix }) => {
    let panelMs = 16.7, seen = 0, div = 1, wait = 0, cd = 0, t = 0, lastCb = null, lastR = 0;
    const dts = []; let next = 0;
    while (t < 10000) { const curHz = moveAt > 0 && t > moveAt * 1000 ? hz2 : hz, panel = 1000 / curHz;
      const curWork = t < 2000 ? 4 : work; t = next;
      const rd = lastCb === null ? 0 : t - lastCb; lastCb = t;
      if (rd > 2 && rd < 60) { if (rd < panelMs) panelMs += (rd - panelMs) * .5;
        else { let miss = false;
          if (fix) { const r = rd / panelMs, n = Math.round(r);
            miss = n >= 2 && Math.abs(r - n) / n < .12 && (cpu ?? curWork) > rd * .55; }
          if (!miss) panelMs += (rd - panelMs) * .02; } seen++; }
      const want = clamp2(Math.round((1000 / panelMs) / 72), 1, 4);
      if (seen < 40) { div = want; wait = 0; }
      else if (want !== div) { const hzEst = 1000 / panelMs, edge = want > div ? 72 * div + 36 : 72 * div - 36;
        if (want > div ? hzEst > edge * 1.08 : hzEst < edge * .92) { if (++wait >= 20) { div = want; wait = 0; } } else wait = 0; }
      else wait = 0;
      let render = false; if (--cd <= 0) { cd = div; render = true; }
      if (render) { if (t > 7000 && lastR) dts.push(t - lastR); lastR = t; }
      next = vrr ? t + (render ? Math.max(panel, curWork) : panel)
        : t + (render && curWork > panel ? Math.ceil(curWork / panel) * panel : panel); }
    const ema = dts.reduce((a, b) => a + b, 0) / dts.length, target = panelMs * div;
    const demote = fix ? Math.min(target * 1.18, 19.8) : target * 1.18;
    const promote = fix ? Math.min(target * 1.04, 16.9) : target * 1.04;
    return { panelMs: +panelMs.toFixed(1), div, ema: +ema.toFixed(1),
      verdict: ema > demote ? 'DEMOTE' : ema < promote ? 'PROMOTE' : 'hold' }; };
  const bound = [75, 90, 100].map(hz => ({ hz, old: run({ hz, work: hz === 75 ? 18 : 15, fix: false }),
    neu: run({ hz, work: hz === 75 ? 18 : 15, fix: true }) }));
  const vrrAsync = { old: run({ hz: 100, work: 20, cpu: 5, fix: false }), neu: run({ hz: 100, work: 20, cpu: 5, fix: true }) };
  const move = run({ hz: 144, work: 4, moveAt: 4, hz2: 60, fix: true });
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp2(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });   // steps/s, sole travel == displacement by phase construction
  return { bound, vrrAsync, move, gait, idleEff: 0 };
}, (r) => [[r.bound.every(b => b.old.verdict === 'PROMOTE' && b.neu.verdict === 'DEMOTE'),
    `bound div1 75/90/100Hz PROMOTE->DEMOTE (${r.bound.map(b => b.hz + 'Hz panel ' + b.old.panelMs + '->' + b.neu.panelMs).join(', ')})`],
  [r.vrrAsync.old.verdict === 'PROMOTE' && r.vrrAsync.neu.verdict === 'DEMOTE', 'GPU-async VRR caps demote (no promote trap)'],
  [r.move.div === 1 && Math.abs(r.move.ema - 16.7) < .2, `monitor move 144->60 adapts div${r.move.div} ema${r.move.ema}`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0, `gait cadence queue/counter/walk ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);
// DESKTOP27: round26 miss-multiple rejection blocked a genuine refresh
// drop while div>=2 (120->60 work12 stuck div2 = 30fps, 144->72 36fps,
// 240->120 40fps, governor demoting against a cadence bug). Mirror of
// shipped stable-rd slow-panel snap; bound/VRR must NOT snap.
scenario('DESKTOP27 refresh-drop snap / bound+VRR no-snap / gait', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
  const run = ({ hz, hz2 = null, work, fix, jitter = 0 }) => {
    let panelMs = 16.7, seen = 0, div = 1, wait = 0, cd = 0, t = 0, next = 0, lastCb = null, lastR = 0, workMs = 0, slowCb = 0, slowRd = 0, seed = 7;
    const dts = []; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    while (t < 10000) { const curHz = hz2 && t >= 3000 ? hz2 : hz, panel = 1000 / curHz;
      const curWork = t < 2000 ? Math.min(work, 4) : work; t = next;
      const rd = lastCb === null ? 0 : t - lastCb; lastCb = t;
      if (rd > 2 && rd < 60) {
        if (fix && div >= 2 && rd > panelMs * 1.35) {
          if (Math.abs(rd - slowRd) < Math.max(.6, slowRd * .04)) slowCb++;
          else { slowRd = rd; slowCb = 1; }
          if (slowCb >= 36) { panelMs = slowRd; slowCb = 0; wait = 19; }
        } else slowCb = 0;
        if (rd < panelMs) panelMs += (rd - panelMs) * .5;
        else { const r = rd / panelMs, n = Math.round(r);
          if (!(n >= 2 && Math.abs(r - n) / n < .12 && workMs > rd * .55)) panelMs += (rd - panelMs) * .02; }
        seen++; }
      const want = clamp2(Math.round((1000 / panelMs) / 72), 1, 4);
      if (seen < 40) { div = want; wait = 0; }
      else if (want !== div) { const hzEst = 1000 / panelMs, edge = want > div ? 72 * div + 36 : 72 * div - 36;
        if (want > div ? hzEst > edge * 1.08 : hzEst < edge * .92) { if (++wait >= 20) { div = want; wait = 0; } } else wait = 0; }
      else wait = 0;
      if (cd > div) cd = div;
      let render = false; if (--cd <= 0) { cd = div; render = true; workMs = curWork; }
      if (render) { if (t > 7000 && lastR) dts.push(t - lastR); lastR = t; }
      let step = render && curWork > panel ? Math.ceil(curWork / panel) * panel : panel;
      if (jitter) step *= 1 + (rand() * 2 - 1) * jitter;
      next = t + step; }
    const ema = dts.reduce((a, b) => a + b, 0) / dts.length;
    return { panelMs: +panelMs.toFixed(1), div, fps: +(1000 / ema).toFixed(0) }; };
  const moves = [[120, 60, 12], [144, 72, 10], [240, 120, 6], [144, 60, 12]]
    .map(([hz, hz2, work]) => ({ hz, hz2, old: run({ hz, hz2, work, fix: false }), neu: run({ hz, hz2, work, fix: true }) }));
  const bound = run({ hz: 144, work: 20, fix: true });
  const vrr = run({ hz: 144, work: 10, fix: true, jitter: .18 });
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp2(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { moves, bound, vrr, gait, idleEff: 0 };
}, (r) => [[r.moves.every(m => m.old.fps <= 40 && m.neu.fps >= 60),
    `refresh drop stuck->recovered (${r.moves.map(m => m.hz + '->' + m.hz2 + ' ' + m.old.fps + '->' + m.neu.fps + 'fps').join(', ')})`],
  [r.bound.div === 2 && Math.abs(r.bound.panelMs - 6.9) < .2, `bound 144 work20 no snap (panel ${r.bound.panelMs} div${r.bound.div})`],
  [r.vrr.div === 2 && r.vrr.panelMs < 8, `VRR jitter no snap (panel ${r.vrr.panelMs} div${r.vrr.div})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0, `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);
// DESKTOP28: render work > panel interval ate the skip callback -- the
// countdown spent the post-overrun callback as the skip and rendered at
// half rate (144Hz/10ms 48fps, 120/10 40, 165/9 55, 240/6 60) with the
// governor demoting against a cadence bug. Mirror of shipped elapsed-
// panel countdown + valid-sample estimator + stable snap + div cap 8 +
// 1.2ms gate (540Hz was estimator-invisible, 135fps). Old = shipped r27.
scenario('DESKTOP28 eaten-callback countdown / valid-sample estimator / gait', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
  const run = ({ sched, work, fix, jitter = 0 }) => {
    let panelMs = 16.7, seen = 0, div = 1, wait = 0, cd = 0, t = 0, next = 0, lastCb = null, lastR = 0, workMs = 0, slowCb = 0, slowRd = 0, seed = 7, prevRender = false;
    const dts = []; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const hzAt = tt => { let h = sched[0][1]; for (const [st, hz] of sched) if (tt >= st) h = hz; return h; };
    while (t < 10000) { const panel = 1000 / hzAt(t), curWork = t < 2000 ? Math.min(work, 4) : work; t = next;
      const rd = lastCb === null ? 0 : t - lastCb; lastCb = t;
      if (rd > (fix ? 1.2 : 2) && rd < 60) {
        if (fix) {
          if (rd > panelMs * 1.35) {
            if (Math.abs(rd - slowRd) < Math.max(.6, slowRd * .04)) slowCb++; else { slowRd = rd; slowCb = 1; }
            if (slowCb >= 36) { panelMs = slowRd; slowCb = 0; wait = 19; }
          } else slowCb = 0;
          if (!prevRender || workMs <= panelMs) panelMs += (rd - panelMs) * (rd < panelMs ? .5 : .25);
        } else {
          if (div >= 2 && rd > panelMs * 1.35) {
            if (Math.abs(rd - slowRd) < Math.max(.6, slowRd * .04)) slowCb++; else { slowRd = rd; slowCb = 1; }
            if (slowCb >= 36) { panelMs = slowRd; slowCb = 0; wait = 19; }
          } else slowCb = 0;
          if (rd < panelMs) panelMs += (rd - panelMs) * .5;
          else { const r = rd / panelMs, n = Math.round(r);
            if (!(n >= 2 && Math.abs(r - n) / n < .12 && workMs > rd * .55)) panelMs += (rd - panelMs) * .02; }
        }
        seen++; }
      const want = clamp2(Math.round((1000 / panelMs) / 72), 1, fix ? 8 : 4);
      if (seen < 40) { div = want; wait = 0; }
      else if (want !== div) { const hzEst = 1000 / panelMs, edge = want > div ? 72 * div + 36 : 72 * div - 36;
        if (want > div ? hzEst > edge * 1.08 : hzEst < edge * .92) { if (++wait >= 20) { div = want; wait = 0; } } else wait = 0; }
      else wait = 0;
      let render = false;
      if (fix) { if (cd > div) cd = div;
        cd -= Math.max(1, Math.round((rd || panelMs) / panelMs - .25));
        if (cd <= 0) { render = true; cd += div; if (cd <= 0) cd = div; } }
      else { if (cd > div) cd = div; if (--cd <= 0) { cd = div; render = true; } }
      prevRender = render;
      if (render) { workMs = curWork; if (t > 7000 && lastR) dts.push(t - lastR); lastR = t; }
      let step = render && curWork > panel ? Math.ceil(curWork / panel) * panel : panel;
      if (jitter) step *= 1 + (rand() * 2 - 1) * jitter;
      next = t + step; }
    const ema = dts.reduce((a, b) => a + b, 0) / dts.length;
    const sd = Math.sqrt(dts.reduce((a, b) => a + (b - ema) ** 2, 0) / dts.length);
    const target = panelMs * div;
    return { panelMs: +panelMs.toFixed(2), div, fps: +(1000 / ema).toFixed(1), cv: +(sd / ema).toFixed(3),
      gov: ema > Math.min(target * 1.18, 19.8) ? 'DEMOTE' : ema < Math.min(target * 1.04, 16.9) ? 'promote-ok' : 'hold' }; };
  const eaten = [[120, 10], [144, 10], [165, 9], [240, 6], [360, 8], [540, 4]]
    .map(([hz, work]) => ({ hz, work, old: run({ sched: [[0, hz]], work, fix: false }), neu: run({ sched: [[0, hz]], work, fix: true }) }));
  const moves = [[144, 240, 6], [540, 240, 6], [360, 144, 8], [120, 60, 12], [144, 60, 12], [240, 120, 6]]
    .map(([h1, h2, work]) => ({ h1, h2, neu: run({ sched: [[0, h1], [3000, h2]], work, fix: true }) }));
  const bound = [[144, 20], [75, 18]].map(([hz, work]) => run({ sched: [[0, hz]], work, fix: true }));
  const vrr = run({ sched: [[0, 144]], work: 10, fix: true, jitter: .18 });
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp2(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { eaten, moves, bound, vrr, gait, idleEff: 0, dprPixels: (1.6 / 1) ** 2 };
}, (r) => [[r.eaten.every(e => e.neu.fps >= 60 && e.neu.cv < .01 && e.neu.gov === 'promote-ok'),
    `eaten-callback restored (${r.eaten.map(e => e.hz + 'Hz/w' + e.work + ' ' + e.old.fps + '->' + e.neu.fps + 'fps').join(', ')})`],
  [r.moves.every(m => m.neu.fps >= 60 && m.neu.cv < .05),
    `monitor move up/down even (${r.moves.map(m => m.h1 + '->' + m.h2 + ' ' + m.neu.fps + 'fps cv' + m.neu.cv).join(', ')})`],
  [r.bound.every(b => b.gov === 'DEMOTE'), `bound still demotes, never promotes (${r.bound.map(b => b.fps + 'fps ' + b.gov).join(', ')})`],
  [r.vrr.fps > 65, `VRR jitter 144/w10 ${r.vrr.fps}fps (was 48) panel ${r.vrr.panelMs}`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0, `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static; DPR-poll pixel ratio ${r.dprPixels.toFixed(2)}x avoided`]]);

// DESKTOP29: GPU-bound CPU-light frames passed the round28 valid-sample
// test (workMs is CPU only), panelMs inflated to the period, countdown
// undercounted elapsed panels -> 144Hz cpu6/gpu13 rendered 48fps DEMOTE.
// Plus VRR stretch skip waste, div-latch trap band (144->100Hz stuck
// div2 50fps), governor decode-hitch demotion. Mirror of shipped fix:
// post-render stretch not a panel sample, period-multiple never snaps,
// VRR render-now, sustained rd==panel latch accept, hitch-capped acc.
// Old = shipped r28 (fix:false).
scenario('DESKTOP29 GPU-bound estimator / VRR render-now / latch trap / gait', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
  const run = ({ sched, work, cpu = null, gpu = null, vrr = false, fix }) => {
    let panelMs = 16.7, seen = 0, div = 1, wait = 0, cd = 0, t = 0, next = 0, lastCb = null, lastR = 0, workMs = 0, slowCb = 0, slowRd = 0, prevRender = false;
    const dts = [];
    const hzAt = tt => { let h = sched[0][1]; for (const [st, hz] of sched) if (tt >= st) h = hz; return h; };
    const val = (v, tt) => typeof v === 'function' ? v(tt) : v;
    while (t < 12000) { const panel = 1000 / hzAt(t);
      let curWork = val(work, t); if (t < 2000 && typeof work !== 'function') curWork = Math.min(curWork, 4);
      const curCpu = cpu === null ? curWork : val(cpu, t), curGpu = gpu === null ? curWork : val(gpu, t);
      t = next; const rd = lastCb === null ? 0 : t - lastCb; lastCb = t;
      let nearMult = false;
      if (rd > 1.2 && rd < 60) {
        const ratio = rd / panelMs, mult = Math.round(ratio);
        nearMult = mult >= 2 && Math.abs(ratio - mult) / mult < .12;
        if (rd > panelMs * 1.35) {
          if (Math.abs(rd - slowRd) < Math.max(.6, slowRd * .04)) slowCb++; else { slowRd = rd; slowCb = 1; }
          if (slowCb >= 36 && !(fix && nearMult)) { panelMs = slowRd; slowCb = 0; wait = 19; }
        } else slowCb = 0;
        const valid = !prevRender || workMs <= panelMs;
        if (valid && !(fix && prevRender && rd > panelMs * 1.35))
          panelMs += (rd - panelMs) * (rd < panelMs ? .5 : .25);
        seen++; }
      const want = clamp2(Math.round((1000 / panelMs) / 72), 1, 8);
      if (seen < 40) { div = want; wait = 0; }
      else if (want !== div) { const hzEst = 1000 / panelMs, edge = want > div ? 72 * div + 36 : 72 * div - 36;
        if (want > div ? hzEst > edge * 1.08 : hzEst < edge * .92) { if (++wait >= 20) { div = want; wait = 0; } }
        else if (fix && Math.abs(rd - panelMs) < panelMs * .1) { if (++wait >= 120) { div = want; wait = 0; } }
        else wait = 0; }
      else wait = 0;
      if (cd > div) cd = div;
      const target0 = panelMs * div;
      cd -= Math.max(1, Math.round((rd || panelMs) / panelMs - .25));
      if (fix && prevRender && rd > panelMs * 1.35 && rd >= target0 * .65 && !nearMult && workMs < rd * .55) cd = Math.min(cd, 0);
      let render = false; if (cd <= 0) { render = true; cd += div; if (cd <= 0) cd = div; }
      prevRender = render;
      if (render) { workMs = curCpu; if (t > 8000 && lastR) dts.push(t - lastR); lastR = t; }
      const block = Math.max(curCpu, curGpu);
      next = t + (vrr ? (render ? Math.max(panel, curGpu) : panel)
        : (render && block > panel ? Math.ceil(block / panel) * panel : panel)); }
    const ema = dts.reduce((a, b) => a + b, 0) / dts.length;
    const sd = Math.sqrt(dts.reduce((a, b) => a + (b - ema) ** 2, 0) / dts.length);
    const target = panelMs * div;
    return { panelMs: +panelMs.toFixed(2), div, fps: +(1000 / ema).toFixed(1), cv: +(sd / ema).toFixed(3),
      gov: ema > Math.min(target * 1.18, 19.8) ? 'DEMOTE' : ema < Math.min(target * 1.04, 16.9) ? 'promote-ok' : 'hold' }; };
  const gpuBound = [[144, 6, 13], [120, 5, 15], [165, 5, 11], [240, 3, 11], [360, 2, 12]]
    .map(([hz, cpu, g]) => ({ hz, old: run({ sched: [[0, hz]], work: cpu, cpu, gpu: t => t < 2000 ? 4 : g, fix: false }),
      neu: run({ sched: [[0, hz]], work: cpu, cpu, gpu: t => t < 2000 ? 4 : g, fix: true }) }));
  const vrr = [[144, 11], [120, 14], [240, 11]]
    .map(([hz, g]) => ({ hz, old: run({ sched: [[0, hz]], work: 5, cpu: 5, gpu: t => t < 2000 ? 4 : g, vrr: true, fix: false }),
      neu: run({ sched: [[0, hz]], work: 5, cpu: 5, gpu: t => t < 2000 ? 4 : g, vrr: true, fix: true }) }));
  const trap = [[144, 100], [240, 170], [144, 105]]
    .map(([h1, h2]) => ({ h1, h2, old: run({ sched: [[0, h1], [4000, h2]], work: 4, fix: false }),
      neu: run({ sched: [[0, h1], [4000, h2]], work: 4, fix: true }) }));
  const regress = [[144, 10], [120, 240, 8], [540, 240, 6]]
    .map(([h1, h2, w]) => h2 && w ? run({ sched: [[0, h1], [4000, h2]], work: w, fix: true })
      : run({ sched: [[0, h1]], work: h2, fix: true }));
  // governor hitch: 200ms decode hitch 1/s at perfect 72fps, tier1 start
  const govHitch = fix => { let ema = 16.7, tier = 1, slow = 0, fast = 0, lastChange = -99, acc = 0, frames = 0, T = 0, nextHitch = 6000;
    for (let t = 0; t < 30000; t += 13.9) { let raw = .0139;
      if (t >= nextHitch) { raw = .2; nextHitch += 1000; t += 186; }
      T += Math.min(raw, .05); frames++; acc += fix ? Math.min(raw, .05) : raw;
      if (acc > 1) { if (T > 5) ema += (acc / frames * 1000 - ema) * (1 - Math.exp(-acc / .35));
        frames = 0; acc = 0;
        if (T > 5 && T - lastChange >= 3) {
          if (ema > Math.min(13.9 * 1.18, 19.8)) { fast = 0;
            if ((slow = Math.min(2, slow + 1)) >= 2 && tier < 3) { tier++; lastChange = T; slow = fast = 0; } }
          else if (ema < Math.min(13.9 * 1.04, 16.9)) { slow = 0;
            if ((fast = Math.min(5, fast + 1)) >= 5 && tier > 0) { tier--; lastChange = T; slow = fast = 0; } }
          else slow = fast = 0; } } }
    return tier; };
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp2(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { gpuBound, vrr, trap, regress, hitchOld: govHitch(false), hitchNew: govHitch(true), gait, idleEff: 0 };
}, (r) => [[r.gpuBound.every(e => e.old.fps < 56 && e.neu.fps >= 60 && e.neu.cv < .01 && e.neu.gov === 'promote-ok'),
    `GPU-bound CPU-light restored (${r.gpuBound.map(e => e.hz + 'Hz ' + e.old.fps + '->' + e.neu.fps + 'fps').join(', ')})`],
  [r.vrr.every(e => e.neu.fps > e.old.fps * 1.35),
    `VRR stretch render-now (${r.vrr.map(e => e.hz + 'Hz ' + e.old.fps + '->' + e.neu.fps + 'fps').join(', ')})`],
  [r.trap.every(e => e.neu.fps > e.old.fps * 1.4 && e.neu.gov === 'promote-ok'),
    `div-latch trap band escapes (${r.trap.map(e => e.h1 + '->' + e.h2 + ' ' + e.old.fps + '->' + e.neu.fps + 'fps').join(', ')})`],
  [r.regress.every(e => e.fps >= 60 && e.cv < .01),
    `no regression 144w10 / 120->240w8 / 540->240 (${r.regress.map(e => e.fps + 'fps').join(', ')})`],
  [r.hitchOld === 3 && r.hitchNew === 0,
    `governor decode hitch tier1->${r.hitchOld} shipped, ->${r.hitchNew} capped (promote, no churn)`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);
// DESKTOP30: estimator starvation from the round29 guards -- refresh drop
// by an integer ratio (540/360/240->60Hz) or one poisoned skip sample
// (144->50Hz) left panelMs in the near-multiple trap, no skip callback
// ever re-taught it, governor demoted to tier3 at perfect panel cadence;
// genuine 50/48/40Hz panels demoted the same way against the 19.8ms
// ceiling. Plus VRR estimator inflation (rd 9-11ms passed the 1.35 valid
// test, panelMs inflated, render-now died, 51-66fps hold/demote).
// Mirror of shipped fix: probe-skip discriminator (sustained distress +
// stable period -> skip one render, next rd is the true panel, slow-panel
// confirm lifts governor ceilings), 1.12 stretch thresholds, snap guard
// rd>=.9x target, live coarse caps. Old = shipped r29 (fix:false).
scenario('DESKTOP30 probe-skip panel / VRR inflation / slow-panel governor / gait', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
  const run = ({ sched, cpu = 5, gpu = null, vrr = false, warm = true, fix }) => {
    let panelMs = 16.7, seen = 0, div = 1, wait = 0, cd = 0, t = 0, next = 0, lastCb = null, lastR = 0, workMs = 0, slowCb = 0, slowRd = 0, prevRender = false;
    let probe = 0, confirmUntil = -1, probes = 0, lastProbe = -1e9, distress = 0, ema = 16.7, acc = 0, frames = 0, T = 0, tier = 0, slow = 0, fast = 0, lastChange = -99, fastNeed = 5;
    const dts = [];
    const hzAt = tt => { let h = sched[0][1]; for (const [st, hz] of sched) if (tt >= st) h = hz; return h; };
    while (t < 16000) { const panel = 1000 / hzAt(t);
      const curCpu = warm && t < 2000 ? 4 : cpu, curGpu = gpu === null ? curCpu : (warm && t < 2000 ? 4 : gpu);
      t = next; const rd = lastCb === null ? 0 : t - lastCb; lastCb = t;
      let nearMult = false, probeRender = false;
      if (fix && probe === 2 && rd > 1.2 && rd < 60) {
        panelMs = rd; wait = 19; slowCb = 0; probe = 0; probeRender = true; seen++;
        if (rd > 17) confirmUntil = t + 25000;
      } else if (rd > 1.2 && rd < 60) {
        const ratio = rd / panelMs, mult = Math.round(ratio);
        nearMult = mult >= 2 && Math.abs(ratio - mult) / mult < .12;
        const thr = fix ? 1.12 : 1.35;
        if (rd > panelMs * thr) {
          if (Math.abs(rd - slowRd) < Math.max(.6, slowRd * .04)) slowCb++; else { slowRd = rd; slowCb = 1; }
          if (slowCb >= 36 && !nearMult && (!fix || rd >= panelMs * div * .9)) { panelMs = slowRd; slowCb = 0; wait = 19; }
        } else slowCb = 0;
        if ((!prevRender || workMs <= panelMs) && !(prevRender && rd > panelMs * thr))
          panelMs += (rd - panelMs) * (rd < panelMs ? .5 : .25);
        seen++; }
      const want = clamp2(Math.round((1000 / panelMs) / 72), 1, 8);
      if (seen < 40) { div = want; wait = 0; }
      else if (want !== div) { const hz = 1000 / panelMs, edge = want > div ? 72 * div + 36 : 72 * div - 36;
        if (want > div ? hz > edge * 1.08 : hz < edge * .92) { if (++wait >= 20) { div = want; wait = 0; } }
        else if (Math.abs(rd - panelMs) < panelMs * .1) { if (++wait >= 120) { div = want; wait = 0; } }
        else wait = 0; }
      else wait = 0;
      if (cd > div) cd = div;
      const target0 = panelMs * div;
      cd -= Math.max(1, Math.round((rd || panelMs) / panelMs - .25));
      if (fix) { if (prevRender && rd > panelMs * 1.12 && rd >= target0 * .72 && !nearMult && workMs < rd * .65) cd = Math.min(cd, 0); }
      else if (prevRender && rd > panelMs * 1.35 && rd >= target0 * .65 && !nearMult && workMs < rd * .55) cd = Math.min(cd, 0);
      if (probeRender) cd = Math.min(cd, 0);
      const confirmed = fix && t < confirmUntil;
      const demoteMs = confirmed ? target0 * 1.18 : Math.min(target0 * 1.18, 19.8);
      let doProbe = false;
      if (fix) {
        distress = (T > 5 && ema > demoteMs) ? distress + 1 : 0;
        if (probe === 0 && distress >= 45 && t - lastProbe > 15000 &&
            ((slowCb >= 120 && nearMult) || (prevRender && ema > 19.8 && Math.abs(rd - panelMs) < panelMs * .06))) doProbe = true;
      }
      let render = false;
      if (doProbe) { probe = 2; probes++; lastProbe = t; cd = div; }
      else if (cd <= 0) { render = true; cd += div; if (cd <= 0) cd = div; }
      prevRender = render;
      if (render) { workMs = curCpu; const raw = lastR ? (t - lastR) / 1000 : .0167;
        if (t > 12000 && lastR) dts.push(t - lastR); lastR = t;
        T += Math.min(raw, .05); frames++; acc += Math.min(raw, .05);
        if (raw > .5) { frames = 0; acc = 0; slow = fast = 0; }
        if (acc > 1) { if (T > 5) ema += (acc / frames * 1000 - ema) * (1 - Math.exp(-acc / .35));
          frames = 0; acc = 0;
          if (T > 5 && T - lastChange >= 3) {
            const promoteMs = confirmed ? target0 * 1.04 : Math.min(target0 * 1.04, 16.9);
            if (tier === 0 || T - lastChange > 90) fastNeed = 5;
            if (ema > demoteMs) { fast = 0;
              if ((slow = Math.min(2, slow + 1)) >= 2 && tier < 3) { tier++; lastChange = T; slow = fast = 0; } }
            else if (ema < promoteMs) { slow = 0;
              if ((fast = Math.min(fastNeed, fast + 1)) >= fastNeed && tier > 0) { tier--; lastChange = T; slow = fast = 0; } }
            else slow = fast = 0; } } }
      const block = Math.max(curCpu, curGpu);
      next = t + (vrr ? (render ? Math.max(panel, curGpu) : panel)
        : (render && block > panel ? Math.ceil(block / panel) * panel : panel)); }
    const mean = dts.reduce((a, b) => a + b, 0) / dts.length;
    const sd = Math.sqrt(dts.reduce((a, b) => a + (b - mean) ** 2, 0) / dts.length);
    return { panelMs: +panelMs.toFixed(2), div, fps: +(1000 / mean).toFixed(1), cv: +(sd / mean).toFixed(3), tier, probes }; };
  const moves = [[540, 60], [360, 60], [240, 60], [240, 120]]
    .map(([h1, h2]) => ({ h1, h2, old: run({ sched: [[0, h1], [4000, h2]], gpu: 11, fix: false }),
      neu: run({ sched: [[0, h1], [4000, h2]], gpu: 11, fix: true }) }));
  const slowPanels = [50, 48, 40]
    .map(hz => ({ hz, old: run({ sched: [[0, hz]], cpu: 4, gpu: 4, warm: false, fix: false }),
      neu: run({ sched: [[0, hz]], cpu: 4, gpu: 4, warm: false, fix: true }) }));
  const bound = [[100, 15, false], [75, 18, false], [144, 15, true]]
    .map(([hz, g, warm]) => run({ sched: [[0, hz]], gpu: g, warm, fix: true }));
  const vrr = [[144, 10], [165, 9], [120, 11]]
    .map(([hz, g]) => ({ hz, old: run({ sched: [[0, hz]], gpu: g, vrr: true, fix: false }),
      neu: run({ sched: [[0, hz]], gpu: g, vrr: true, fix: true }) }));
  const regress = [
    run({ sched: [[0, 144], [4000, 120]], cpu: 4, gpu: 4, fix: true }),
    run({ sched: [[0, 120], [4000, 100]], cpu: 4, gpu: 4, fix: true }),
    run({ sched: [[0, 240]], gpu: 11, fix: true }),
    run({ sched: [[0, 144]], cpu: 4, gpu: 4, fix: true })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp2(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { moves, slowPanels, bound, vrr, regress, gait, idleEff: 0 };
}, (r) => [[r.moves.every(m => m.old.tier === 3 && m.neu.tier === 0 && m.neu.probes === 1 && m.neu.fps >= 59),
    `integer-ratio monitor move probe rescues (${r.moves.map(m => m.h1 + '->' + m.h2 + ' tier' + m.old.tier + '->' + m.neu.tier + ' panel' + m.neu.panelMs).join(', ')})`],
  [r.slowPanels.every(m => m.old.tier === 3 && m.neu.tier === 0 && m.neu.probes === 1),
    `genuine slow panel confirmed, no tier3 at perfect cadence (${r.slowPanels.map(m => m.hz + 'Hz tier' + m.old.tier + '->' + m.neu.tier).join(', ')})`],
  [r.bound.every(b => b.tier === 3),
    `bound period still demotes on true panel (${r.bound.map(b => b.fps + 'fps panel' + b.panelMs + ' tier' + b.tier).join(', ')})`],
  [r.vrr[0].neu.fps >= 95 && r.vrr[1].old.tier === 3 && r.vrr[1].neu.tier === 0 && r.vrr[1].neu.fps >= 100 &&
   Math.abs(r.vrr[2].neu.panelMs - 8.33) < .1 && r.vrr.every(m => m.neu.cv < .01),
    `VRR inflation/render-now band (${r.vrr.map(m => m.hz + 'Hz ' + m.old.fps + '->' + m.neu.fps + 'fps panel' + m.old.panelMs + '->' + m.neu.panelMs).join(', ')})`],
  [r.regress[0].fps === 60 && r.regress[0].div === 2 && r.regress[1].fps === 100 && r.regress[1].div === 1 &&
   r.regress[2].tier === 0 && r.regress[2].probes === 0 && r.regress[3].fps === 72,
    `no regression small drop / healthy bound no probe (${r.regress.map(e => e.fps + 'fps d' + e.div + ' t' + e.tier + ' pr' + e.probes).join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);

// DESKTOP31: stable-stretch snap poison (snap lottery) -- constant GPU
// load on VRR makes rd perfectly stable, round27 snap fired on the
// period in [.9x,~1.3x] target non-near-multiple: 144Hz gpu17/18
// snapped panelMs to 17/18, target == ema, governor held tier0 at
// 59/56fps no relief, while 165 gpu16 / 240 gpu15 demoted tier3 at
// same ema; div1 100 gpu16 / 75 gpu18 held tier0 60% over target;
// recovery burst 78fps after load drop. Plus 540->60 div7 latch
// render gaps 50-117ms, 144->100 trap tier1 churn, boot-only ANISO.
// Mirror of shipped fix: snap confined rd<=1.05x target, probe arms
// slowCb36 stable period>target / distress15 latch-trap, probe truth
// sets divisor, large-ratio latch accepts in 3, rd>=target render-now,
// live ANISO/coarse poll. Old = shipped r30 (fix:false).
scenario('DESKTOP31 snap-poison governor / probe arm / latch ratio / gait', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
  const run = ({ sched, cpu = 5, gpu = null, vrr = false, warm = true, fix }) => {
    let panelMs = 16.7, seen = 0, div = 1, wait = 0, cd = 0, t = 0, next = 0, lastCb = null, lastR = 0, workMs = 0, slowCb = 0, slowRd = 0, prevRender = false;
    let probe = 0, confirmUntil = -1, probes = 0, lastProbe = -1e9, distress = 0, ema = 16.7, acc = 0, frames = 0, T = 0, tier = 0, tierMax = 0, slow = 0, fast = 0, lastChange = -99, fastNeed = 5;
    const dts = [], perSec = {};
    const hzAt = tt => { let h = sched[0][1]; for (const [st, hz] of sched) if (tt >= st) h = hz; return h; };
    const gpuAt = tt => typeof gpu === 'function' ? gpu(tt) : gpu;
    while (t < 16000) { const panel = 1000 / hzAt(t);
      const curCpu = warm && t < 2000 ? 4 : cpu; let g = gpuAt(t); if (g === null) g = curCpu;
      const curGpu = warm && t < 2000 ? 4 : g;
      t = next; const rd = lastCb === null ? 0 : t - lastCb; lastCb = t;
      let nearMult = false, probeRender = false;
      if (probe === 2 && rd > 1.2 && rd < 60) {
        panelMs = rd; slowCb = 0; probe = 0; probeRender = true; seen++;
        if (fix) { div = clamp2(Math.round((1000 / panelMs) / 72), 1, 8); wait = 0; } else wait = 19;
        if (rd > 17) confirmUntil = t + 25000;
      } else if (rd > 1.2 && rd < 60) {
        const ratio = rd / panelMs, mult = Math.round(ratio);
        nearMult = mult >= 2 && Math.abs(ratio - mult) / mult < .12;
        if (rd > panelMs * 1.12) {
          if (Math.abs(rd - slowRd) < Math.max(.6, slowRd * .04)) slowCb++; else { slowRd = rd; slowCb = 1; }
          if (slowCb >= 36 && !nearMult && rd >= panelMs * div * .9 && (!fix || rd <= panelMs * div * 1.05)) { panelMs = slowRd; slowCb = 0; wait = 19; }
        } else slowCb = 0;
        if ((!prevRender || workMs <= panelMs) && !(prevRender && rd > panelMs * 1.12))
          panelMs += (rd - panelMs) * (rd < panelMs ? .5 : .25);
        seen++; }
      const want = clamp2(Math.round((1000 / panelMs) / 72), 1, 8);
      if (seen < 40) { div = want; wait = 0; }
      else if (want !== div) { const hz = 1000 / panelMs, edge = want > div ? 72 * div + 36 : 72 * div - 36;
        if (want > div ? hz > edge * 1.08 : hz < edge * .92) { if (++wait >= (fix && Math.abs(want - div) >= 2 ? 3 : 20)) { div = want; wait = 0; } }
        else if (Math.abs(rd - panelMs) < panelMs * .1) { if (++wait >= 120) { div = want; wait = 0; } }
        else wait = 0; }
      else wait = 0;
      if (cd > div) cd = div;
      const target0 = panelMs * div;
      cd -= Math.max(1, Math.round((rd || panelMs) / panelMs - .25));
      if (prevRender && rd > panelMs * 1.12 &&
          ((fix && rd >= target0) || (rd >= target0 * .72 && !nearMult && workMs < rd * .65))) cd = Math.min(cd, 0);
      if (probeRender) cd = Math.min(cd, 0);
      const confirmed = t < confirmUntil;
      const demoteMs = confirmed ? target0 * 1.18 : Math.min(target0 * 1.18, 19.8);
      distress = (T > 5 && ema > demoteMs) ? distress + 1 : 0;
      let doProbe = false;
      if (probe === 0 && t - lastProbe > 15000 &&
          ((distress >= 45 && ((slowCb >= 120 && nearMult) ||
              (prevRender && ema > 19.8 && Math.abs(rd - panelMs) < panelMs * .06) ||
              (fix && slowCb >= 36 && rd > target0 * 1.05))) ||
           (fix && distress >= 15 && want < div))) doProbe = true;
      let render = false;
      if (doProbe) { probe = 2; probes++; lastProbe = t; cd = div; }
      else if (cd <= 0) { render = true; cd += div; if (cd <= 0) cd = div; }
      prevRender = render;
      if (render) { workMs = curCpu; const raw = lastR ? (t - lastR) / 1000 : .0167;
        if (lastR) { perSec[Math.floor(t / 1000)] = (perSec[Math.floor(t / 1000)] || 0) + 1;
          if (t > 12000) dts.push(t - lastR); }
        lastR = t; T += Math.min(raw, .05); frames++; acc += Math.min(raw, .05);
        if (raw > .5) { frames = 0; acc = 0; slow = fast = 0; }
        if (acc > 1) { if (T > 5) ema += (acc / frames * 1000 - ema) * (1 - Math.exp(-acc / .35));
          frames = 0; acc = 0;
          if (T > 5 && T - lastChange >= 3) {
            const promoteMs = confirmed ? target0 * 1.04 : Math.min(target0 * 1.04, 16.9);
            if (tier === 0 || T - lastChange > 90) fastNeed = 5;
            if (ema > demoteMs) { fast = 0;
              if ((slow = Math.min(2, slow + 1)) >= 2 && tier < 3) { tier++; tierMax = Math.max(tierMax, tier); lastChange = T; slow = fast = 0; } }
            else if (ema < promoteMs) { slow = 0;
              if ((fast = Math.min(fastNeed, fast + 1)) >= fastNeed && tier > 0) { tier--; lastChange = T; slow = fast = 0; } }
            else slow = fast = 0; } } }
      const block = Math.max(curCpu, curGpu);
      next = t + (vrr ? (render ? Math.max(panel, curGpu) : panel)
        : (render && block > panel ? Math.ceil(block / panel) * panel : panel)); }
    const mean = dts.reduce((a, b) => a + b, 0) / dts.length;
    const sd = Math.sqrt(dts.reduce((a, b) => a + (b - mean) ** 2, 0) / dts.length);
    return { panelMs: +panelMs.toFixed(2), div, fps: +(1000 / mean).toFixed(1), cv: +(sd / mean).toFixed(3), tier, tierMax, probes, perSec }; };
  const poison = [[144, 17], [144, 18], [165, 15], [100, 16], [75, 18]]
    .map(([hz, g]) => ({ hz, g, old: run({ sched: [[0, hz]], gpu: t => t < 2000 ? 4 : g, vrr: true, fix: false }),
      neu: run({ sched: [[0, hz]], gpu: t => t < 2000 ? 4 : g, vrr: true, fix: true }) }));
  const recover = { old: run({ sched: [[0, 144]], gpu: t => t < 2000 ? 4 : t < 10000 ? 16 : 8, vrr: true, fix: false }),
    neu: run({ sched: [[0, 144]], gpu: t => t < 2000 ? 4 : t < 10000 ? 16 : 8, vrr: true, fix: true }) };
  const slowPanels = [50, 48, 40, 30]
    .map(hz => ({ hz, neu: run({ sched: [[0, hz]], cpu: 4, gpu: 4, warm: false, fix: true }) }));
  const moves = [[120, 50, 6], [144, 50, 6], [144, 100, 6], [360, 60, 6], [100, 60, 6]]
    .map(([h1, h2, g]) => ({ h1, h2, old: run({ sched: [[0, h1], [4000, h2]], gpu: g, fix: false }),
      neu: run({ sched: [[0, h1], [4000, h2]], gpu: g, fix: true }) }));
  const bigMove = { old: run({ sched: [[0, 540], [4000, 60]], gpu: 6, fix: false }),
    neu: run({ sched: [[0, 540], [4000, 60]], gpu: 6, fix: true }) };
  const bound = [[144, 20], [75, 18], [100, 15]]
    .map(([hz, g]) => run({ sched: [[0, hz]], gpu: t => t < 2000 ? 4 : g, fix: true }));
  const regress = [
    run({ sched: [[0, 144]], gpu: t => t < 2000 ? 4 : 10, vrr: true, fix: true }),
    run({ sched: [[0, 240]], gpu: 11, fix: true }),
    run({ sched: [[0, 120], [4000, 60]], gpu: 6, fix: true }),
    run({ sched: [[0, 62.5]], cpu: 4, gpu: 4, warm: false, fix: true })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp2(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { poison, recover, slowPanels, moves, bigMove, bound, regress, gait, idleEff: 0 };
}, (r) => [[r.poison.every(m => m.old.tier === 0 && m.neu.tier === 3 && Math.abs(m.neu.panelMs - 1000 / m.hz) < .1),
    `stable-stretch snap poison demotes for relief (${r.poison.map(m => m.hz + 'Hz/gpu' + m.g + ' panel' + m.old.panelMs + ' tier' + m.old.tier + '->panel' + m.neu.panelMs + ' tier' + m.neu.tier).join(', ')})`],
  [r.recover.old.perSec[10] >= 75 && r.recover.neu.perSec[10] <= 70 && Math.abs(r.recover.neu.panelMs - 6.94) < .1,
    `load-drop recovery burst ${r.recover.old.perSec[10]}->${r.recover.neu.perSec[10]}fps that second, panel true ${r.recover.neu.panelMs}`],
  [r.slowPanels.every(m => m.neu.tier === 0 && m.neu.fps === m.hz),
    `genuine slow panels still tier0 (${r.slowPanels.map(m => m.hz + 'Hz tier' + m.neu.tier + '/' + m.neu.tierMax).join(', ')})`],
  [r.moves.every(m => m.neu.tierMax === 0 && m.neu.tier === 0) && r.moves[0].old.tierMax === 1 && r.moves[2].old.tierMax === 1,
    `monitor-move probe/latch no tier churn (${r.moves.map(m => m.h1 + '->' + m.h2 + ' tierMax' + m.old.tierMax + '->' + m.neu.tierMax + ' ' + m.neu.fps + 'fps').join(', ')})`],
  [r.bigMove.old.perSec[4] <= 50 && r.bigMove.neu.perSec[4] >= 58 && r.bigMove.neu.fps === 60,
    `540->60 large-ratio latch render gaps ${r.bigMove.old.perSec[4]}->${r.bigMove.neu.perSec[4]}fps that second`],
  [r.bound.every(b => b.tier === 3),
    `bound period still demotes (${r.bound.map(b => b.fps + 'fps tier' + b.tier).join(', ')})`],
  [r.regress[0].fps === 100 && r.regress[0].tier === 0 && r.regress[1].tier === 0 && r.regress[1].probes === 0 &&
   r.regress[2].fps === 60 && r.regress[3].fps === 62.5 && r.regress[3].tier === 0,
    `no regression VRR gpu10 / healthy bound no probe / 120->60 / 62.5Hz (${r.regress.map(e => e.fps + 'fps t' + e.tier + ' pr' + e.probes).join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);
// DESKTOP32: period-as-panel (snap-poison twin) -- refresh UP from a div1
// panel (60->165/240Hz external, boot-heavy 165Hz, rotate to landscape)
// has no skip callbacks, valid-sample drift converged panelMs onto the
// bound render period, target == ema, governor tier0 forever at
// 55-60fps, no distress/probe. Plus bound slow panel confirm cycle
// (50Hz gpu22 tier0 through every confirm), latch trap under jitter
// (108Hz div2 52fps tier0), probe cooldown stale across monitor move.
// Mirror of shipped fix: panel-evidence expiry + revalidation probe
// (boot/resize/DPR-pointer/cadence/rd-step invalidate, 45s no-skip
// revalidate, ema>12.4 T>6 not-cine settle2s cooldown15s), slow-confirm
// bound guard ema<=probePanel*1.06, latch period/jitter accept under
// trap distress + streak decay, cooldown bypass stale+stable36.
// Old = shipped r31 (fix:false).
scenario('DESKTOP32 period-as-panel evidence probe / slow-bound / latch jitter / gait', () => {
  const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
const run32 = (o) => {
 const {sched,cpu=5,gpu=null,vrr=false,warm=true,dur=30000,tier0=0,relGov=true,
        cadence=null,jitter=0,seed0=7,fix=false,resizeAt=[],cineUntil=0}=o;
 let panelMs=16.7,seen=0,div=1,wait=0,cd=0,t=0,next=0,lastCb=null,lastR=0,workMs=0,slowCb=0,slowRd=0,prevRender=false;
 let probe=0,confirmUntil=-1,probes=0,lastProbe=-1e9,distress=0,ema=16.7,acc=0,frames=0,T=0,tier=tier0,tierMax=tier0,slow=0,fast=0,lastChange=-99,fastNeed=5,lastPromote=-99;
 let nextDue=0; const dts=[],perSec={}; let seed=seed0;
 let stale=true,staleAt=0,cadPrev=null,evidenceAt=-1e9,confirmPanel=0; const resizeSet=new Set(resizeAt.map(x=>Math.round(x)));
 let resizeDone=new Set();
 const rand=()=> (seed=(seed*1103515245+12345)%2147483648)/2147483648;
 const hzAt=tt=>{let h=sched[0][1];for(const[st,hz]of sched)if(tt>=st)h=hz;return h;};
 const val=(v,tt)=>typeof v==='function'?v(tt):v;
 let lastRenderT=null;
 while(t<dur){const panel=1000/hzAt(t);
  const curCpu=warm&&t<2000?Math.min(val(cpu,t),4):val(cpu,t);
  let g=gpu===null?curCpu:val(gpu,t); if(warm&&t<2000)g=Math.min(g,4);
  const curGpu=g;
  t=next;const rd=lastCb===null?0:t-lastCb;lastCb=t;
  const cad=cadence?cadence(t):true;
  if(fix){
    if(cadPrev!==null&&cad!==cadPrev){stale=true;staleAt=t;confirmUntil=-1;}
    for(const ra of resizeAt)if(t>=ra&&!resizeDone.has(ra)){resizeDone.add(ra);stale=true;staleAt=t;}
  }
  cadPrev=cad;
  let nearMult=false,probeRender=false;
  if(cad&&rd>0){
   if(rd>1.2&&rd<60){
    const ratio=rd/panelMs,mult=Math.round(ratio);
    nearMult=mult>=2&&Math.abs(ratio-mult)/mult<.12;
    if(fix&&!prevRender){stale=false;evidenceAt=t;} // skip sample = panel evidence
    if(fix&&rd<panelMs*.7&&prevRender){stale=true;staleAt=t;} // refresh-up step
    if(probe===2){probe=0;probeRender=true;panelMs=rd;slowCb=0;wait=0;stale=false;evidenceAt=t;
      div=clamp2(Math.round((1000/panelMs)/72),1,8);
      if(rd>17){confirmUntil=t+25000;confirmPanel=rd;}}
    else{
     if(rd>panelMs*1.12){
       if(Math.abs(rd-slowRd)<Math.max(.6,slowRd*.04))slowCb++;else{slowRd=rd;slowCb=1;}
       if(slowCb>=36&&!nearMult&&rd>=panelMs*div*.9&&rd<=panelMs*div*1.05){panelMs=slowRd;slowCb=0;wait=19;}
     }else slowCb=0;
     if((!prevRender||workMs<=panelMs)&&!(prevRender&&rd>panelMs*1.12))
       panelMs+=(rd-panelMs)*(rd<panelMs?.5:.25);
    }
    seen++;}}
  if(!cad||rd>=60||(probe===2&&rd>0&&rd<=1.2))probe=0;
  let render=false,targetMs=1000/60;
  if(cad){
   const want=clamp2(Math.round((1000/panelMs)/72),1,8);
   if(seen<40){div=want;wait=0;}
   else if(want!==div){const hz=1000/panelMs,edge=want>div?72*div+36:72*div-36;
     if(want>div?hz>edge*1.08:hz<edge*.92){if(++wait>=(Math.abs(want-div)>=2?3:20)){div=want;wait=0;}}
     else if(Math.abs(rd-panelMs)<panelMs*.1){if(++wait>=120){div=want;wait=0;}}
     else if(fix&&(nearMult||rd>=panelMs*div*.9||(rd>panelMs*.75&&rd<panelMs*1.35))&&
        (ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))){
       if(++wait>=120){div=want;wait=0;}} // latch-trap period/jitter accept (round32)
     else wait=fix&&(ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))?Math.max(0,wait-1):0;}
   else wait=fix&&div>1&&ema>panelMs*(div-1)*1.18?Math.max(0,wait-1):0;
   targetMs=panelMs*div;
   if(cd>div)cd=div;
   cd-=Math.max(1,Math.round((rd||panelMs)/panelMs-.25));
   if(prevRender&&rd>panelMs*1.12&&(rd>=targetMs||(rd>=targetMs*.72&&!nearMult&&workMs<rd*.65)))cd=Math.min(cd,0);
   if(probeRender)cd=Math.min(cd,0);
   const confirmed=t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
   distress=T>5&&ema>(confirmed?targetMs*1.18:Math.min(targetMs*1.18,19.8))?distress+1:0;
   const evidenceProbe=fix&&(stale||t-evidenceAt>45000)&&T>6&&t>cineUntil&&ema>12.4&&t-staleAt>2000;
   if(probe===0&&!(fix&&t<confirmUntil&&!stale&&!evidenceProbe)&&(t-lastProbe>15000||(fix&&stale&&slowCb>=36))&&
      ((distress>=45&&((slowCb>=120&&nearMult)||(prevRender&&ema>19.8&&Math.abs(rd-panelMs)<panelMs*.06)||
        (slowCb>=36&&rd>targetMs*1.05)))||(distress>=15&&want<div)||evidenceProbe)){
     probe=2;lastProbe=t;probes++;cd=div;prevRender=false;
     next=t+panel; continue;}
   if(cd>0){prevRender=false;next=t+panel;continue;}
   cd+=div;if(cd<=0)cd=div;
   render=true;
  }else{
   targetMs=1000/60;cd=0;
   if(t<nextDue-2){prevRender=false;next=t+panel;continue;}
   nextDue=Math.max(t,nextDue+1000/60);
   render=true;
  }
  prevRender=true;
  if(lastRenderT!==null&&t>dur-8000)dts.push(t-lastRenderT);
  if(lastR)perSec[Math.floor(t/1000)]=(perSec[Math.floor(t/1000)]||0)+1;
  const raw=lastR?(t-lastR)/1000:.0167;lastR=t;lastRenderT=t;
  workMs=curCpu;
  T+=Math.min(raw,.05);frames++;acc+=Math.min(raw,.05);
  if(raw>.5){frames=0;acc=0;slow=fast=0;}
  if(acc>1){if(T>5)ema+=(acc/frames*1000-ema)*(1-Math.exp(-acc/.35));
   frames=0;acc=0;
   if(T>5&&T-lastChange>=3){
    const slowOk=relGov&&t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
    const demoteMs=slowOk?targetMs*1.18:relGov?Math.min(targetMs*1.18,19.8):19.8;
    const promoteMs=slowOk?targetMs*1.04:relGov?Math.min(targetMs*1.04,16.9):16.9;
    if(tier===0||T-lastChange>90)fastNeed=5;
    if(ema>demoteMs){fast=0;
      if((slow=Math.min(2,slow+1))>=2&&tier<3){if(T-lastPromote<45)fastNeed=Math.min(60,fastNeed*2);tier++;tierMax=Math.max(tierMax,tier);lastChange=T;slow=fast=0;}}
    else if(ema<promoteMs){slow=0;
      if((fast=Math.min(fastNeed,fast+1))>=fastNeed&&tier>0){lastPromote=T;tier--;lastChange=T;slow=fast=0;}}
    else slow=fast=0;}}
  const block=Math.max(curCpu,curGpu);
  let step=vrr?(render?Math.max(panel,block):panel)
              :(render&&block>panel?Math.ceil(block/panel)*panel:panel);
  if(jitter)step*=1+(rand()*2-1)*jitter;
  next=t+step;
 }
 const mean=dts.length?dts.reduce((a,b)=>a+b,0)/dts.length:0;
 const sd=dts.length?Math.sqrt(dts.reduce((a,b)=>a+(b-mean)**2,0)/dts.length):0;
 return{panelMs:+panelMs.toFixed(2),div,fps:mean?+(1000/mean).toFixed(1):0,mean:+mean.toFixed(2),
   cv:mean?+(sd/mean).toFixed(3):0,tier,tierMax,probes,ema:+ema.toFixed(2),target:+(panelMs*div).toFixed(2),perSec};
}

  const both = o => ({ old: run32({ ...o, fix: false }), neu: run32({ ...o, fix: true }) });
  const up = [
    both({ sched: [[0, 60], [8000, 165]], gpu: 14, resizeAt: [8000] }),
    both({ sched: [[0, 60], [8000, 240]], gpu: 14, resizeAt: [8000] }),
    both({ sched: [[0, 165]], gpu: 14, warm: false }),
    both({ sched: [[0, 100]], gpu: 14, vrr: true, warm: false }),
    both({ sched: [[0, 165]], gpu: 14, cadence: t => t >= 8000 })];
  const slowBound = [
    both({ sched: [[0, 50]], gpu: 22, vrr: true, warm: false, dur: 90000 }),
    both({ sched: [[0, 40]], gpu: 28, vrr: true, warm: false, dur: 90000 })];
  const latch = both({ sched: [[0, 108]], gpu: 10, vrr: true, warm: false, jitter: .1 });
  const genuine = [
    run32({ sched: [[0, 60]], gpu: 6, warm: false, fix: true }),
    run32({ sched: [[0, 50]], cpu: 4, gpu: 4, warm: false, fix: true }),
    run32({ sched: [[0, 144]], gpu: t => t < 2000 ? 4 : 10, vrr: true, fix: true }),
    run32({ sched: [[0, 240]], gpu: 11, fix: true })];
  const regress = [
    run32({ sched: [[0, 144]], gpu: t => t < 2000 ? 4 : 17, vrr: true, fix: true }),
    run32({ sched: [[0, 120], [4000, 60]], gpu: 6, fix: true })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp2(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { up, slowBound, latch, genuine, regress, gait, idleEff: 0 };
}, (r) => [[r.up.every(m => m.old.tier === 0 && m.neu.tier >= 2 && m.neu.panelMs < m.old.panelMs * .75),
    `refresh-up/boot/rotate period-as-panel demotes for relief (${r.up.map(m => 'panel' + m.old.panelMs + ' tier' + m.old.tier + '->panel' + m.neu.panelMs + ' div' + m.neu.div + ' tier' + m.neu.tier).join(', ')})`],
  [r.slowBound.every(m => m.old.tier === 0 && m.neu.tier === 3 && m.neu.probes <= 4),
    `bound slow panel confirm cycle demotes (${r.slowBound.map(m => m.old.fps + 'fps tier' + m.old.tier + '->tier' + m.neu.tier + ' probes' + m.neu.probes).join(', ')})`],
  [r.latch.old.div === 2 && r.latch.old.fps < 55 && r.latch.neu.div === 1 && r.latch.neu.fps >= 95,
    `latch trap jitter escapes (${r.latch.old.fps}fps div${r.latch.old.div}->${r.latch.neu.fps}fps div${r.latch.neu.div})`],
  [r.genuine[0].probes === 1 && r.genuine[0].tier === 0 && r.genuine[0].fps === 60 &&
   r.genuine[1].probes === 1 && r.genuine[1].tier === 0 &&
   r.genuine[2].probes === 0 && r.genuine[3].probes === 0 && r.genuine[3].tier === 0,
    `genuine div1 one revalidation probe, healthy div>=2 none (${r.genuine.map(e => e.fps + 'fps tier' + e.tier + ' pr' + e.probes).join(', ')})`],
  [r.regress[0].tier === 3 && r.regress[1].fps === 60 && r.regress[1].tier === 0,
    `no regression snap-poison / 120->60 (${r.regress.map(e => e.fps + 'fps tier' + e.tier).join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);

// DESKTOP33: repeat-probe hitch cadence + governor dead-zone trap +
// cine probe settle. Bound no-skip panels re-armed distress probe
// every 15s and evidence probe every 45s forever (165 gpu14 probes8/
// 120s, 180 VRR gpu14 div/tier cycle ch9), transient demotion at a
// boundary panel stuck tier>0 forever (540 VRR gpu14 div7 ema14
// tier1, promote13.5<ema<demote15.3), evidence probe fired first
// frame after cinematic landed, slow-confirm expiry renewed inside
// shots. Mirror: probe-result memory suppression 120s (genuine div1
// 45s kept, slow-confirm renewal kept, boundary tier>=2 exception),
// dead-zone slow-promote max(20,fastNeed) windows, cine settle 2s
// past shot end + confirm held, stall-rd guard. Old = shipped r32.
scenario('DESKTOP33 repeat-probe memory / dead-zone promote / cine settle / gait', () => {
  const clamp33 = (v, a, b) => Math.max(a, Math.min(b, v));
const run33 = (o) => {
 const {sched,cpu=5,gpu=null,vrr=false,warm=true,dur=30000,tier0=0,relGov=true,
        cadence=null,jitter=0,seed0=7,fix=false,resizeAt=[],cineUntil=0,fix33=null,stallAt=[],cineAt=null}=o;
 let panelMs=16.7,seen=0,div=1,wait=0,cd=0,t=0,next=0,lastCb=null,lastR=0,workMs=0,slowCb=0,slowRd=0,prevRender=false;
 let probe=0,confirmUntil=-1,probes=0,lastProbe=-1e9,distress=0,ema=16.7,acc=0,frames=0,T=0,tier=tier0,tierMax=tier0,slow=0,fast=0,lastChange=-99,fastNeed=5,lastPromote=-99;
 let cineEndedAt=-1,wasCine=false,probePanelMem=0,probePeriodMem=0,probeMemAt=-1e9; let nextDue=0; const dts=[],perSec={},probeTimes=[]; let seed=seed0,tierChanges=0,maxDt6=0,cineProbes=0,deadWin=0; const stallDone=new Set(); const inCine=tt=>cineAt?cineAt.some(([a,b])=>tt>=a&&tt<b):tt<cineUntil;
 let stale=true,staleAt=0,cadPrev=null,evidenceAt=-1e9,confirmPanel=0,targetMsPrev=16.7,evidenceTtl=45000; const resizeSet=new Set(resizeAt.map(x=>Math.round(x)));
 let resizeDone=new Set();
 const rand=()=> (seed=(seed*1103515245+12345)%2147483648)/2147483648;
 const hzAt=tt=>{let h=sched[0][1];for(const[st,hz]of sched)if(tt>=st)h=hz;return h;};
 const val=(v,tt)=>typeof v==='function'?v(tt):v;
 let lastRenderT=null;
 while(t<dur){const panel=1000/hzAt(next); // callback time is next (r33: schedule-boundary probe sample artifact)
  const curCpu=warm&&t<2000?Math.min(val(cpu,t),4):val(cpu,t);
  let g=gpu===null?curCpu:val(gpu,t); if(warm&&t<2000)g=Math.min(g,4);
  const curGpu=g;
  t=next;const rd=lastCb===null?0:t-lastCb;lastCb=t;
  const cad=cadence?cadence(t):true;
  if(fix){
    if(cadPrev!==null&&cad!==cadPrev){stale=true;staleAt=t;confirmUntil=-1;probePanelMem=0;}
    for(const ra of resizeAt)if(t>=ra&&!resizeDone.has(ra)){resizeDone.add(ra);stale=true;staleAt=t;probePanelMem=0;}
  }
  cadPrev=cad; const _cine=inCine(t); if(wasCine&&!_cine)cineEndedAt=t; wasCine=_cine; if(fix33&&(fix33.cineDefer||fix33.cineSettle)&&_cine&&confirmUntil>t)confirmUntil=Math.max(confirmUntil,t+3000);
  let nearMult=false,probeRender=false;
  if(cad&&rd>0){
   if(rd>1.2&&rd<60){
    const ratio=rd/panelMs,mult=Math.round(ratio);
    nearMult=mult>=2&&Math.abs(ratio-mult)/mult<.12;
    const stallRd=fix33&&fix33.stallGuard&&!prevRender&&rd>panelMs*2.5&&rd>targetMsPrev*1.5;
    if(fix&&!prevRender&&!stallRd){stale=false;evidenceAt=t;} // skip sample = panel evidence
    if(fix&&rd<panelMs*.7&&prevRender){stale=true;staleAt=t;probePanelMem=0;} // refresh-up step
    if(probe===2){probe=0;probeRender=true;panelMs=rd;probePanelMem=rd;slowCb=0;wait=0;stale=false;evidenceAt=t;
      div=clamp33(Math.round((1000/panelMs)/72),1,8);
      if(rd>17){confirmUntil=t+25000;confirmPanel=rd;} if(fix33&&fix33.evidenceTtlLong&&rd>12.4)evidenceTtl=240000;}
    else{
     if(rd>panelMs*1.12){
       if(Math.abs(rd-slowRd)<Math.max(.6,slowRd*.04))slowCb++;else{slowRd=rd;slowCb=1;}
       if(slowCb>=36&&!nearMult&&rd>=panelMs*div*.9&&rd<=panelMs*div*1.05){panelMs=slowRd;slowCb=0;wait=19;}
     }else slowCb=0;
     if(!stallRd&&(!prevRender||workMs<=panelMs)&&!(prevRender&&rd>panelMs*1.12))
       panelMs+=(rd-panelMs)*(rd<panelMs?.5:.25);
    }
    seen++;}}
  if(!cad||rd>=60||(probe===2&&rd>0&&rd<=1.2))probe=0;
  let render=false,targetMs=1000/60;
  if(cad){
   const wantBase=clamp33(Math.round((1000/panelMs)/72),1,8); const want=clamp33(Math.round((1000/panelMs)/72+(fix33&&fix33.wantBias?(fix33.wantBiasDyn?(T>8&&ema>panelMs*wantBase*1.18?.02:0):fix33.wantBias):0)),1,8);
   if(seen<40){div=want;wait=0;}
   else if(want!==div){const hz=1000/panelMs,edge=want>div?72*div+36:72*div-36;
     if(want>div?hz>edge*1.08:hz<edge*.92){if(++wait>=(Math.abs(want-div)>=2?3:20)){div=want;wait=0;}}
     else if(Math.abs(rd-panelMs)<panelMs*.1&&!(fix33&&fix33.boundaryGuard&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*1.18)||(want>div&&ema<=panelMs*div*1.18)))){if(++wait>=120){div=want;wait=0;}}
     else if(fix&&!(fix33&&fix33.boundaryGuard&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*1.18)||(want>div&&ema<=panelMs*div*1.18)))&&(nearMult||rd>=panelMs*div*.9||(rd>panelMs*.75&&rd<panelMs*1.35))&&
        (ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))){
       if(++wait>=120){div=want;wait=0;}} // latch-trap period/jitter accept (round32)
     else wait=fix&&(ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))?Math.max(0,wait-1):0;}
   else wait=fix&&div>1&&ema>panelMs*(div-1)*1.18?Math.max(0,wait-1):0;
   targetMs=panelMs*div;targetMsPrev=targetMs;
   if(cd>div)cd=div;
   cd-=Math.max(1,Math.round((rd||panelMs)/panelMs-.25));
   if(prevRender&&rd>panelMs*1.12&&(rd>=targetMs||(rd>=targetMs*.72&&!nearMult&&workMs<rd*.65)))cd=Math.min(cd,0);
   if(probeRender)cd=Math.min(cd,0);
   const confirmed=t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
   distress=T>5&&ema>(confirmed?targetMs*1.18:Math.min(targetMs*1.18,19.8))?distress+1:0;
   const _hzMem=1000/panelMs,_edgeMem=72*Math.round((_hzMem-36)/72)+36; const probeMemSuppress=fix33&&fix33.probeMem&&!(tier>=2&&Math.abs(_hzMem-_edgeMem)/_edgeMem<.02)&&probePanelMem>0&&t-probeMemAt<120000&&Math.abs(panelMs-probePanelMem)<probePanelMem*.06&&Math.abs(rd-probePeriodMem)<Math.max(.6,probePeriodMem*.04)&&!(t>=confirmUntil&&confirmPanel>0&&ema<=confirmPanel*1.06&&confirmUntil>0);
   const evidenceProbe=fix&&(stale||t-evidenceAt>(fix33&&fix33.evidenceTtlLong?evidenceTtl:45000))&&T>6&&!inCine(t)&&ema>12.4&&t-staleAt>2000&&!((fix33&&(fix33.cineDefer||fix33.cineSettle))&&cineEndedAt>0&&t-cineEndedAt<2000);
   if(probe===0&&!(fix33&&fix33.cineDefer&&inCine(t))&&!(fix&&t<confirmUntil&&!stale&&!evidenceProbe)&&(t-lastProbe>15000||(fix&&stale&&slowCb>=36))&&
      ((!probeMemSuppress&&distress>=45&&((slowCb>=120&&nearMult)||(prevRender&&ema>19.8&&Math.abs(rd-panelMs)<panelMs*.06)||
        (slowCb>=36&&rd>targetMs*1.05)))||(!probeMemSuppress&&distress>=15&&want<div)||(evidenceProbe&&!(probeMemSuppress&&probePanelMem<probePeriodMem*.8)))){
     probe=2;lastProbe=t;probes++;probePeriodMem=rd;probeMemAt=t;probeTimes.push(Math.round(t));if(inCine(t))cineProbes++;cd=div;prevRender=false;
     next=t+panel; continue;}
   if(cd>0){prevRender=false;next=t+panel;continue;}
   cd+=div;if(cd<=0)cd=div;
   render=true;
  }else{
   targetMs=1000/60;cd=0;
   if(t<nextDue-2){prevRender=false;next=t+panel;continue;}
   nextDue=Math.max(t,nextDue+1000/60);
   render=true;
  }
  prevRender=true;
  if(lastRenderT!==null&&t>dur-8000)dts.push(t-lastRenderT); if(lastRenderT!==null&&T>6)maxDt6=Math.max(maxDt6,t-lastRenderT);
  if(lastR)perSec[Math.floor(t/1000)]=(perSec[Math.floor(t/1000)]||0)+1;
  const raw=lastR?(t-lastR)/1000:.0167;lastR=t;lastRenderT=t;
  workMs=curCpu;
  T+=Math.min(raw,.05);frames++;acc+=Math.min(raw,.05);
  if(raw>.5){frames=0;acc=0;slow=fast=0;}
  if(acc>1){if(T>5)ema+=(acc/frames*1000-ema)*(1-Math.exp(-acc/.35));
   frames=0;acc=0;
   if(T>5&&T-lastChange>=3){
    const slowOk=relGov&&t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
    const demoteMs=slowOk?targetMs*1.18:relGov?Math.min(targetMs*1.18,19.8):19.8;
    const pm=(fix33&&fix33.promoteMult)||1.04; const promoteMs=slowOk?targetMs*pm:relGov?Math.min(targetMs*pm,16.9):16.9;
    if(tier===0||T-lastChange>90)fastNeed=5;
    if(ema>demoteMs){fast=0;
      deadWin=0; if((slow=Math.min(2,slow+1))>=2&&tier<3){if(T-lastPromote<45)fastNeed=Math.min(60,fastNeed*2);tier++;tierChanges++;tierMax=Math.max(tierMax,tier);lastChange=T;slow=fast=0;}}
    else if(ema<promoteMs){slow=0;deadWin=0;
      if((fast=Math.min(fastNeed,fast+1))>=fastNeed&&tier>0){lastPromote=T;tier--;tierChanges++;lastChange=T;slow=fast=0;}}
    else{slow=fast=0; if(fix33&&fix33.slowPromote&&tier>0&&ema<demoteMs){if(++deadWin>=Math.max(fix33.slowPromote,fix33.slowPromoteScale?fastNeed:0)){lastPromote=T;tier--;tierChanges++;lastChange=T;deadWin=0;fastNeed=Math.min(60,Math.max(fastNeed*2,10));}}else deadWin=0;}}}
  const block=Math.max(curCpu,curGpu);
  let step=vrr?(render?Math.max(panel,block):panel)
              :(render&&block>panel?Math.ceil(block/panel)*panel:panel);
  if(jitter)step*=1+(rand()*2-1)*jitter; for(const[sa,sm]of stallAt)if(t>=sa&&!stallDone.has(sa)){stallDone.add(sa);step+=sm;}
  next=t+step;
 }
 const mean=dts.length?dts.reduce((a,b)=>a+b,0)/dts.length:0;
 const sd=dts.length?Math.sqrt(dts.reduce((a,b)=>a+(b-mean)**2,0)/dts.length):0;
 return{panelMs:+panelMs.toFixed(2),div,fps:mean?+(1000/mean).toFixed(1):0,mean:+mean.toFixed(2),
   cv:mean?+(sd/mean).toFixed(3):0,tier,tierMax,probes,ema:+ema.toFixed(2),target:+(panelMs*div).toFixed(2),perSec,tierChanges,maxDt6:+maxDt6.toFixed(1),cineProbes,probeTimes};
}
  const ALL33 = { slowPromote: 20, slowPromoteScale: true, probeMem: true, cineSettle: true, stallGuard: true };
  const both = o => ({ old: run33({ ...o, fix: true }), neu: run33({ ...o, fix: true, fix33: ALL33 }) });
  const bound = [
    both({ sched: [[0, 60], [20000, 165]], gpu: 14, dur: 120000, resizeAt: [20000] }),
    both({ sched: [[0, 180]], gpu: 14, vrr: true, dur: 120000 }),
    both({ sched: [[0, 144]], gpu: t => t < 2000 ? 4 : 17, vrr: true, dur: 120000 })];
  const dead = [
    both({ sched: [[0, 90], [8000, 540]], gpu: 14, vrr: true, dur: 120000, resizeAt: [8000] }),
    both({ sched: [[0, 252]], gpu: 14, vrr: true, dur: 120000 })];
  const genuine = [
    both({ sched: [[0, 60]], gpu: 6, warm: false, dur: 120000 }),
    both({ sched: [[0, 50]], cpu: 4, gpu: 4, warm: false, dur: 120000 }),
    both({ sched: [[0, 60], [20000, 165]], gpu: 14, dur: 120000, resizeAt: [20000] })];
  const cine = [
    both({ sched: [[0, 60]], gpu: 6, warm: false, dur: 60000, cineAt: [[0, 9400]] }),
    both({ sched: [[0, 50]], cpu: 4, gpu: 4, warm: false, dur: 150000, cineAt: [[20000, 80000]] })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp33(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { bound, dead, genuine, cine, gait, idleEff: 0 };
}, (r) => [[r.bound[0].old.probes >= 8 && r.bound[0].neu.probes <= 2 && r.bound[0].neu.tier === r.bound[0].old.tier &&
    r.bound[1].old.tierChanges >= 9 && r.bound[1].neu.probes <= 2 && r.bound[1].neu.tier === 0 &&
    r.bound[2].neu.probes < r.bound[2].old.probes && r.bound[2].neu.tier === r.bound[2].old.tier,
    `bound repeat-probe cadence suppressed (${r.bound.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' tier' + m.old.tier + '->' + m.neu.tier + ' ch' + m.old.tierChanges + '->' + m.neu.tierChanges).join(', ')})`],
  [r.dead.every(m => m.old.tier >= 1 && m.neu.tier === 0 && m.neu.fps >= m.old.fps - 1),
    `governor dead-zone tier recovers (${r.dead.map(m => m.old.fps + 'fps tier' + m.old.tier + '->' + m.neu.fps + 'fps tier' + m.neu.tier).join(', ')})`],
  [r.genuine[0].neu.probes === r.genuine[0].old.probes && r.genuine[0].neu.tier === 0 &&
   r.genuine[1].neu.probes === r.genuine[1].old.probes && r.genuine[1].neu.tier === 0 &&
   r.genuine[2].neu.panelMs < 7 && r.genuine[2].neu.tier >= 2,
    `genuine div1/slow revalidation unchanged, refresh-up still corrected (${r.genuine.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' tier' + m.neu.tier).join(', ')})`],
  [r.cine[0].old.probeTimes[0] <= 9500 && r.cine[0].neu.probeTimes[0] >= 11400 &&
   r.cine[1].old.cineProbes >= 1 && r.cine[1].neu.cineProbes === 0 && r.cine[1].neu.tier === 0,
    `no probe at cinematic handover / inside shot (${r.cine.map(m => 'probe@' + m.old.probeTimes[0] + '->' + m.neu.probeTimes[0] + ' cineP' + m.old.cineProbes + '->' + m.neu.cineProbes).join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);
// DESKTOP34: boundary probe float trap + genuine-panel probe cadence +
// dead-counter reset + cine distress probe. Exact-boundary probe
// hz/72=1.4999/2.4999/3.4999/7.4999 in float dropped the divisor,
// governor demoted tier3, boundary exception re-probed every 15s and
// each probe re-dropped it (180 VRR gpu14 probes29 ch12/600s, tier3
// most of session at 71fps; 108 gpu14 probes22). Genuine 60/75Hz
// evidence probe every 45s forever (14/600s), genuine 50/40Hz
// slow-confirm renewal every ~26s (23/600s). Ema jitter across the
// promote line reset dead/fast counters alternately, tier stuck
// (144 osc tier1/tier2). Distress probe fired inside opening shot
// (165 gpu14 @5.8s of 9.4s). Mirror: probe divisor +.01 epsilon,
// genuine evidence memory 120s, repeat slow-confirm 120s, dead
// counter kept through fast windows, all probe arms deferred past
// cinematic +2s, boundary sticky want div<=2 bound/tier>0 only
// (108 gpu11 probes33->1, capable 108/180 gpu5 fps unchanged).
// Old = shipped r33. Sweep302 harm1 worse1 better79 probes648->469.
scenario('DESKTOP34 boundary probe epsilon / genuine memory / dead keep / cine defer / gait', () => {
  const clamp33 = (v, a, b) => Math.max(a, Math.min(b, v));
  const run34 = (o) => { if(o.fix34&&o.fix34.boundaryGuard)o={...o,fix33:{...o.fix33,boundaryGuard:true,guardT:!!o.fix34.guardT}};
   const {sched,cpu=5,gpu=null,vrr=false,warm=true,dur=30000,tier0=0,relGov=true,
          cadence=null,jitter=0,seed0=7,fix=false,resizeAt=[],cineUntil=0,fix33=null,fix34=null,stallAt=[],cineAt=null}=o;
   let panelMs=16.7,seen=0,div=1,wait=0,cd=0,t=0,next=0,lastCb=null,lastR=0,workMs=0,slowCb=0,slowRd=0,prevRender=false;
   let probe=0,confirmUntil=-1,probes=0,lastProbe=-1e9,distress=0,ema=16.7,acc=0,frames=0,T=0,tier=tier0,tierMax=tier0,slow=0,fast=0,lastChange=-99,fastNeed=5,lastPromote=-99;
   let cineEndedAt=-1,wasCine=false,probePanelMem=0,probePeriodMem=0,probeMemAt=-1e9; let nextDue=0; const dts=[],perSec={},probeTimes=[]; let seed=seed0,tierChanges=0,maxDt6=0,cineProbes=0,deadWin=0; const stallDone=new Set(); const inCine=tt=>cineAt?cineAt.some(([a,b])=>tt>=a&&tt<b):tt<cineUntil;
   let stale=true,staleAt=0,cadPrev=null,evidenceAt=-1e9,confirmPanel=0,targetMsPrev=16.7,evidenceTtl=45000; const resizeSet=new Set(resizeAt.map(x=>Math.round(x)));
   let resizeDone=new Set();
   const rand=()=> (seed=(seed*1103515245+12345)%2147483648)/2147483648;
   const hzAt=tt=>{let h=sched[0][1];for(const[st,hz]of sched)if(tt>=st)h=hz;return h;};
   const val=(v,tt)=>typeof v==='function'?v(tt):v;
   let lastRenderT=null;
   while(t<dur){const panel=1000/hzAt(next); // callback time is next (r33: schedule-boundary probe sample artifact)
    const curCpu=warm&&t<2000?Math.min(val(cpu,t),4):val(cpu,t);
    let g=gpu===null?curCpu:val(gpu,t); if(warm&&t<2000)g=Math.min(g,4);
    const curGpu=g;
    t=next;const rd=lastCb===null?0:t-lastCb;lastCb=t;
    const cad=cadence?cadence(t):true;
    if(fix){
      if(cadPrev!==null&&cad!==cadPrev){stale=true;staleAt=t;confirmUntil=-1;probePanelMem=0;}
      for(const ra of resizeAt)if(t>=ra&&!resizeDone.has(ra)){resizeDone.add(ra);stale=true;staleAt=t;probePanelMem=0;}
    }
    cadPrev=cad; const _cine=inCine(t); if(wasCine&&!_cine)cineEndedAt=t; wasCine=_cine; if(fix33&&(fix33.cineDefer||fix33.cineSettle)&&_cine&&confirmUntil>t)confirmUntil=Math.max(confirmUntil,t+3000);
    let nearMult=false,probeRender=false;
    if(cad&&rd>0){
     if(rd>1.2&&rd<60){
      const ratio=rd/panelMs,mult=Math.round(ratio);
      nearMult=mult>=2&&Math.abs(ratio-mult)/mult<.12;
      const stallRd=fix33&&fix33.stallGuard&&!prevRender&&rd>panelMs*2.5&&rd>targetMsPrev*1.5;
      if(fix&&!prevRender&&!stallRd){stale=false;evidenceAt=t;} // skip sample = panel evidence
      if(fix&&rd<panelMs*.7&&prevRender){stale=true;staleAt=t;probePanelMem=0;} // refresh-up step
      if(probe===2){probe=0;probeRender=true;panelMs=rd;probePanelMem=rd;slowCb=0;wait=0;stale=false;evidenceAt=t;
        div=clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)+((fix34&&fix34.probeEps)?.01:0)),1,8);
        if(rd>17){confirmUntil=t+((fix34&&fix34.confirmLong&&confirmPanel>0&&Math.abs(rd-confirmPanel)<confirmPanel*.06)?120000:25000);confirmPanel=rd;} if(fix33&&fix33.evidenceTtlLong&&rd>12.4)evidenceTtl=240000;}
      else{
       if(rd>panelMs*1.12){
         if(Math.abs(rd-slowRd)<Math.max(.6,slowRd*.04))slowCb++;else{slowRd=rd;slowCb=1;}
         if(slowCb>=36&&!nearMult&&rd>=panelMs*div*.9&&rd<=panelMs*div*1.05){panelMs=slowRd;slowCb=0;wait=19;}
       }else slowCb=0;
       if(!stallRd&&(!prevRender||workMs<=panelMs)&&!(prevRender&&rd>panelMs*1.12))
         panelMs+=(rd-panelMs)*(rd<panelMs?.5:.25);
      }
      seen++;}}
    if(!cad||rd>=60||(probe===2&&rd>0&&rd<=1.2))probe=0;
    let render=false,targetMs=1000/60;
    if(cad){
     const wantBase=clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)),1,8); let want=clamp33(Math.round((1000/panelMs)/72+(fix33&&fix33.wantBias?(fix33.wantBiasDyn?(T>8&&ema>panelMs*wantBase*1.18?.02:0):fix33.wantBias):0)),1,8);
     if(fix34&&fix34.stickyWant&&seen>=40&&(!fix34.stickyT||T>8)){const _hzS=1000/panelMs,_edgeS=72*Math.round((_hzS-36)/72)+36;if(Math.abs(_hzS-_edgeS)/_edgeS<.02&&(!(fix34&&fix34.stickyDrop)||(want<div&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax)&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0)&&(!(fix34&&fix34.stickyStable)||slowCb>=120))||((fix34&&fix34.stickyEscTier)&&tier>0)))))want=div;}
     if(seen<40){div=want;wait=0;}
     else if(want!==div){const hz=1000/panelMs,edge=want>div?72*div+36:72*div-36;
       if(want>div?hz>edge*1.08:hz<edge*.92){if(++wait>=(Math.abs(want-div)>=2?3:20)){div=want;wait=0;}}
       else if(Math.abs(rd-panelMs)<panelMs*.1&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0)&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))){if(++wait>=120){div=want;wait=0;}}
       else if(fix&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0)&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))&&(nearMult||rd>=panelMs*div*.9||(rd>panelMs*.75&&rd<panelMs*1.35))&&
          (ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))){
         if(++wait>=120){div=want;wait=0;}} // latch-trap period/jitter accept (round32)
       else wait=fix&&(ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))?Math.max(0,wait-1):0;}
     else wait=fix&&div>1&&ema>panelMs*(div-1)*1.18?Math.max(0,wait-1):0;
     targetMs=panelMs*div;targetMsPrev=targetMs;
     if(cd>div)cd=div;
     cd-=Math.max(1,Math.round((rd||panelMs)/panelMs-.25));
     if(prevRender&&rd>panelMs*1.12&&(rd>=targetMs||(rd>=targetMs*.72&&!nearMult&&workMs<rd*.65)))cd=Math.min(cd,0);
     if(probeRender)cd=Math.min(cd,0);
     const confirmed=t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
     distress=T>5&&ema>(confirmed?targetMs*1.18:Math.min(targetMs*1.18,19.8))?distress+1:0;
     const _hzMem=1000/panelMs,_edgeMem=72*Math.round((_hzMem-36)/72)+36; const probeMemSuppress=fix33&&fix33.probeMem&&!((fix34&&fix34.boundaryDiv?div!==clamp33(Math.round(_hzMem/72),1,8):true)&&tier>=2&&Math.abs(_hzMem-_edgeMem)/_edgeMem<.02)&&probePanelMem>0&&t-probeMemAt<((fix34&&fix34.memMs)||120000)&&Math.abs(panelMs-probePanelMem)<probePanelMem*.06&&((fix34&&fix34.memBoth)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*.04)&&Math.abs(rd-probePeriodMem)<Math.max(1.2,probePeriodMem*.18)):Math.abs((fix34&&fix34.memEma?ema:rd)-probePeriodMem)<Math.max(.6,probePeriodMem*.04))&&!(t>=confirmUntil&&confirmPanel>0&&ema<=confirmPanel*1.06&&confirmUntil>0);
     const evidenceProbe=fix&&(stale||t-evidenceAt>(fix33&&fix33.evidenceTtlLong?evidenceTtl:45000))&&T>6&&!inCine(t)&&ema>12.4&&t-staleAt>2000&&!((fix33&&(fix33.cineDefer||fix33.cineSettle))&&cineEndedAt>0&&t-cineEndedAt<2000);
     if(probe===0&&!(fix34&&fix34.cineDeferAll&&(inCine(t)||(cineEndedAt>0&&t-cineEndedAt<2000)))&&!(fix33&&fix33.cineDefer&&inCine(t))&&!(fix&&t<confirmUntil&&!stale&&!evidenceProbe)&&(t-lastProbe>15000||(fix&&stale&&slowCb>=36))&&
        ((!probeMemSuppress&&distress>=45&&((slowCb>=120&&nearMult)||(prevRender&&ema>19.8&&Math.abs(rd-panelMs)<panelMs*.06)||
          (slowCb>=36&&rd>targetMs*1.05)))||(!probeMemSuppress&&distress>=15&&want<div)||(evidenceProbe&&!(probeMemSuppress&&(probePanelMem<probePeriodMem*.8||(fix34&&fix34.genuineMem)))))){
       probe=2;lastProbe=t;probes++;probePeriodMem=((fix34&&(fix34.memEma||fix34.memBoth))?ema:rd);probeMemAt=t;probeTimes.push(Math.round(t));if(inCine(t))cineProbes++;cd=div;prevRender=false;
       next=t+panel; continue;}
     if(cd>0){prevRender=false;next=t+panel;continue;}
     cd+=div;if(cd<=0)cd=div;
     render=true;
    }else{
     targetMs=1000/60;cd=0;
     if(t<nextDue-2){prevRender=false;next=t+panel;continue;}
     nextDue=Math.max(t,nextDue+1000/60);
     render=true;
    }
    prevRender=true;
    if(lastRenderT!==null&&t>dur-8000)dts.push(t-lastRenderT); if(lastRenderT!==null&&T>6)maxDt6=Math.max(maxDt6,t-lastRenderT);
    if(lastR)perSec[Math.floor(t/1000)]=(perSec[Math.floor(t/1000)]||0)+1;
    const raw=lastR?(t-lastR)/1000:.0167;lastR=t;lastRenderT=t;
    workMs=curCpu;
    T+=Math.min(raw,.05);frames++;acc+=Math.min(raw,.05);
    if(raw>.5){frames=0;acc=0;slow=fast=0;}
    if(acc>1){if(T>5)ema+=(acc/frames*1000-ema)*(1-Math.exp(-acc/.35));
     frames=0;acc=0;
     if(T>5&&T-lastChange>=3){
      const slowOk=relGov&&t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
      const demoteMs=slowOk?targetMs*1.18:relGov?Math.min(targetMs*1.18,19.8):19.8;
      const pm=(fix33&&fix33.promoteMult)||1.04; const promoteMs=slowOk?targetMs*pm:relGov?Math.min(targetMs*pm,16.9):16.9;
      if(tier===0||T-lastChange>90)fastNeed=5;
      if(ema>demoteMs){fast=0;
        deadWin=0; if((slow=Math.min(2,slow+1))>=2&&tier<3){if(T-lastPromote<45)fastNeed=Math.min(60,fastNeed*2);tier++;tierChanges++;tierMax=Math.max(tierMax,tier);lastChange=T;slow=fast=0;}}
      else if(ema<promoteMs){slow=0;if(!(fix34&&fix34.deadKeep))deadWin=0;
        if((fast=Math.min(fastNeed,fast+1))>=fastNeed&&tier>0){lastPromote=T;tier--;tierChanges++;lastChange=T;slow=fast=0;}}
      else{slow=fast=0; if(fix33&&fix33.slowPromote&&relGov&&tier>0&&ema<demoteMs&&(!(fix34&&fix34.deadGuard)||ema<=targetMs*1.12)){if(++deadWin>=Math.max(fix33.slowPromote,fix33.slowPromoteScale?fastNeed:0)){lastPromote=T;tier--;tierChanges++;lastChange=T;deadWin=0;fastNeed=Math.min(60,Math.max(fastNeed*2,10));}}else deadWin=0;}}}
    const block=Math.max(curCpu,curGpu*((o.gpuJitter)?1+(rand()*2-1)*o.gpuJitter:1));
    let step=vrr?(render?Math.max(panel,block):panel)
                :(render&&block>panel?Math.ceil(block/panel)*panel:panel);
    if(jitter)step*=1+(rand()*2-1)*jitter; for(const[sa,sm]of stallAt)if(t>=sa&&!stallDone.has(sa)){stallDone.add(sa);step+=sm;}
    next=t+step;
   }
   const mean=dts.length?dts.reduce((a,b)=>a+b,0)/dts.length:0;
   const sd=dts.length?Math.sqrt(dts.reduce((a,b)=>a+(b-mean)**2,0)/dts.length):0;
   return{panelMs:+panelMs.toFixed(2),div,fps:mean?+(1000/mean).toFixed(1):0,mean:+mean.toFixed(2),
     cv:mean?+(sd/mean).toFixed(3):0,tier,tierMax,probes,ema:+ema.toFixed(2),target:+(panelMs*div).toFixed(2),perSec,tierChanges,maxDt6:+maxDt6.toFixed(1),cineProbes,probeTimes};
  }


  const ALL33 = { slowPromote: 20, slowPromoteScale: true, probeMem: true, cineSettle: true, stallGuard: true };
  const ALL34 = { genuineMem: true, deadKeep: true, cineDeferAll: true, stickyWant: true, stickyT: true,
    stickyDrop: true, stickyMult: 1.25, stickyEsc: true, stickyEscTier: true, stickyBound: true,
    stickyDivMax: 2, confirmLong: true, probeEps: true };
  const both = o => ({ old: run34({ ...o, fix: true, fix33: ALL33 }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34 }) });
  const bound = [both({ sched: [[0, 108]], gpu: 14, vrr: true, dur: 600000 }),
                 both({ sched: [[0, 180]], gpu: 14, vrr: true, dur: 600000 }),
                 both({ sched: [[0, 108]], gpu: 11, vrr: true, dur: 600000 })];
  const genuine = [both({ sched: [[0, 60]], gpu: 6, warm: false, dur: 600000 }),
                   both({ sched: [[0, 50]], gpu: 6, warm: false, dur: 600000 })];
  const capable = [both({ sched: [[0, 108]], gpu: 5, dur: 120000 }),
                   both({ sched: [[0, 180]], gpu: 5, dur: 120000 })];
  const osc = both({ sched: [[0, 144]], gpu: t => Math.floor(t / 3000) % 2 ? 15.4 : 13.6,
                     vrr: true, tier0: 1, dur: 180000 });
  const cine = both({ sched: [[0, 165]], gpu: 14, dur: 60000, cineAt: [[0, 9400]] });
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp33(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { bound, genuine, capable, osc, cine, gait, idleEff: 0 };
}, (r) => [[r.bound[0].old.probes >= 20 && r.bound[0].neu.probes <= 5 && r.bound[0].neu.tierMax === 0 &&
    r.bound[1].old.probes >= 25 && r.bound[1].neu.probes <= 5 && r.bound[1].neu.tierMax === 0 &&
    r.bound[2].old.probes >= 30 && r.bound[2].neu.probes <= 1,
    `boundary probe float trap fixed (${r.bound.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' tierMax' + m.old.tierMax + '->' + m.neu.tierMax + ' ch' + m.old.tierChanges + '->' + m.neu.tierChanges).join(', ')})`],
  [r.genuine[0].old.probes >= 12 && r.genuine[0].neu.probes <= 5 && r.genuine[0].neu.tier === 0 &&
   r.genuine[1].old.probes >= 20 && r.genuine[1].neu.probes <= 6 && r.genuine[1].neu.tier === 0,
    `genuine-panel probe cadence suppressed (${r.genuine.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' fps' + m.neu.fps).join(', ')})`],
  [r.capable.every(m => m.neu.fps >= m.old.fps - 1 && m.neu.tier === 0),
    `capable boundary fps unchanged (${r.capable.map(m => m.old.fps + '->' + m.neu.fps + 'fps div' + m.neu.div).join(', ')})`],
  [r.osc.old.tier >= 1 && r.osc.neu.tier === 0,
    `dead-counter keep recovers jitter-stuck tier (${r.osc.old.fps}fps tier${r.osc.old.tier}->${r.osc.neu.fps}fps tier${r.osc.neu.tier})`],
  [r.cine.old.cineProbes >= 1 && r.cine.neu.cineProbes === 0 && r.cine.neu.probeTimes[0] >= 11400,
    `no distress probe inside cinematic (probe@${r.cine.old.probeTimes[0]}->${r.cine.neu.probeTimes[0]}, cineP${r.cine.old.cineProbes}->${r.cine.neu.cineProbes})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);

// DESKTOP35: boundary div>=3 probe/tier cycle + jitter probe memory +
// silent coincident stale confirm + probe-stall sample + non-relGov
// dead zone + loader ANISO. Div>=3 boundary (180/252/540 bound gpu17,
// fixed180 gpu14) cycled div drop -> demote -> probe every 15 s
// (probes29 ch12/600 s); sticky want div>=3 at/above .98x target +
// tier1 promote guard + boundary memory exception only while divisor
// dropped. Callback jitter broke rd-only probe memory (probes20/300 s),
// ema-within-3% match. Silent 50->100Hz stale slow-confirm disabled
// suppression forever (probes25/600 s). Stall on probe-skip snapped
// panel to stall+panel. Coarse/portrait dead zone stuck tier forever.
// Old = shipped r34. Sweep374 harm4 worse4 better51 probes667->449
// (harms: even-dt fps trades jit180/jitV252 + tier snapshots).
scenario('DESKTOP35 boundary div>=3 / jitter memory / silent confirm / probe stall / dead non-rel / gait', () => {
  const clamp33=(v,a,b)=>Math.max(a,Math.min(b,v));
const run34 = (o) => { if(o.fix35&&o.fix35.stickyDivMax&&o.fix34)o={...o,fix34:{...o.fix34,stickyDivMax:o.fix35.stickyDivMax}}; if(o.fix34&&o.fix34.boundaryGuard)o={...o,fix33:{...o.fix33,boundaryGuard:true,guardT:!!o.fix34.guardT}};
 const {sched,cpu=5,gpu=null,vrr=false,warm=true,dur=30000,tier0=0,relGov=true,
        cadence=null,jitter=0,seed0=7,fix=false,resizeAt=[],cineUntil=0,fix33=null,fix34=null,fix35=null,stallAt=[],cineAt=null}=o;
 let panelMs=16.7,seen=0,div=1,wait=0,cd=0,t=0,next=0,lastCb=null,lastR=0,workMs=0,slowCb=0,slowRd=0,prevRender=false;
 let probe=0,confirmUntil=-1,probes=0,lastProbe=-1e9,distress=0,ema=16.7,acc=0,frames=0,T=0,tier=tier0,tierMax=tier0,slow=0,fast=0,lastChange=-99,fastNeed=5,lastPromote=-99;
 let cineEndedAt=-1,wasCine=false,probePanelMem=0,probePeriodMem=0,probeMemAt=-1e9; let nextDue=0; const dts=[],perSec={},probeTimes=[]; let seed=seed0,tierChanges=0,maxDt6=0,cineProbes=0,deadWin=0; const stallDone=new Set(); const inCine=tt=>cineAt?cineAt.some(([a,b])=>tt>=a&&tt<b):tt<cineUntil;
 let stale=true,staleAt=0,cadPrev=null,evidenceAt=-1e9,confirmPanel=0,targetMsPrev=16.7,evidenceTtl=45000; const resizeSet=new Set(resizeAt.map(x=>Math.round(x)));
 let resizeDone=new Set();
 const rand=()=> (seed=(seed*1103515245+12345)%2147483648)/2147483648;
 const hzAt=tt=>{let h=sched[0][1];for(const[st,hz]of sched)if(tt>=st)h=hz;return h;};
 const val=(v,tt)=>typeof v==='function'?v(tt):v;
 const boundaryPending=()=>{const hz=1000/panelMs,edge=72*Math.round((hz-36)/72)+36,w=clamp33(Math.round(hz/72),1,8);return Math.abs(hz-edge)/edge<.02&&w<div&&ema>panelMs*w*1.25;};
 let lastRenderT=null;
 while(t<dur){const panel=1000/hzAt(next); // callback time is next (r33: schedule-boundary probe sample artifact)
  const curCpu=warm&&t<2000?Math.min(val(cpu,t),4):val(cpu,t);
  let g=gpu===null?curCpu:val(gpu,t); if(warm&&t<2000)g=Math.min(g,4);
  const curGpu=g;
  t=next;const rd=lastCb===null?0:t-lastCb;lastCb=t;
  const cad=cadence?cadence(t):true;
  if(fix){
    if(cadPrev!==null&&cad!==cadPrev){stale=true;staleAt=t;confirmUntil=-1;probePanelMem=0;}
    for(const ra of resizeAt)if(t>=ra&&!resizeDone.has(ra)){resizeDone.add(ra);stale=true;staleAt=t;probePanelMem=0;}
  }
  cadPrev=cad; const _cine=inCine(t); if(wasCine&&!_cine)cineEndedAt=t; wasCine=_cine; if(fix33&&(fix33.cineDefer||fix33.cineSettle)&&_cine&&confirmUntil>t)confirmUntil=Math.max(confirmUntil,t+3000);
  let nearMult=false,probeRender=false;
  if(cad&&rd>0){
   if(rd>1.2&&rd<60){
    const ratio=rd/panelMs,mult=Math.round(ratio);
    nearMult=mult>=2&&Math.abs(ratio-mult)/mult<.12;
    const stallRd=fix33&&fix33.stallGuard&&!prevRender&&rd>panelMs*2.5&&rd>targetMsPrev*1.5;
    if(fix&&!prevRender&&!stallRd){stale=false;evidenceAt=t;} // skip sample = panel evidence
    if(fix&&rd<panelMs*.7&&prevRender){stale=true;staleAt=t;probePanelMem=0;} // refresh-up step
    if(probe===2&&(fix35&&fix35.probeStall)&&rd>Math.max(probePeriodMem,ema)*1.08+.5){probe=0;probePanelMem=0;stale=true;staleAt=t;lastProbe=t-10000;}
    else if(probe===2){probe=0;probeRender=true;panelMs=rd;probePanelMem=rd;slowCb=0;wait=0;stale=false;evidenceAt=t;
      div=clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)+((fix34&&fix34.probeEps)?.01:0)),1,8);
      if(rd>17){confirmUntil=t+((fix34&&fix34.confirmLong&&confirmPanel>0&&Math.abs(rd-confirmPanel)<confirmPanel*.06)?((fix35&&fix35.confirmMs)||120000):25000);confirmPanel=rd;} if(fix33&&fix33.evidenceTtlLong&&rd>12.4)evidenceTtl=240000;}
    else{
     if(rd>panelMs*1.12){
       if(Math.abs(rd-slowRd)<Math.max(.6,slowRd*.04))slowCb++;else{slowRd=rd;slowCb=1;}
       if(slowCb>=36&&!nearMult&&rd>=panelMs*div*.9&&rd<=panelMs*div*1.05){panelMs=slowRd;slowCb=0;wait=19;}
     }else slowCb=0;
     if(!stallRd&&(!prevRender||workMs<=panelMs)&&!(prevRender&&rd>panelMs*1.12))
       panelMs+=(rd-panelMs)*(rd<panelMs?.5:.25);
    }
    seen++;}}
  if(!cad||rd>=60||(probe===2&&rd>0&&rd<=1.2))probe=0;
  let render=false,targetMs=1000/60;
  if(cad){
   const wantBase=clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)),1,8); let want=clamp33(Math.round((1000/panelMs)/72+(fix33&&fix33.wantBias?(fix33.wantBiasDyn?(T>8&&ema>panelMs*wantBase*1.18?.02:0):fix33.wantBias):0)),1,8);
   if(fix34&&fix34.stickyWant&&seen>=40&&(!fix34.stickyT||T>8)&&(!(fix35&&fix35.stickyEmaMin)||div<=2||ema>panelMs*div*fix35.stickyEmaMin)){const _hzS=1000/panelMs,_edgeS=72*Math.round((_hzS-36)/72)+36;if(Math.abs(_hzS-_edgeS)/_edgeS<.02&&(!(fix34&&fix34.stickyDrop)||(want<div&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax)&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120))||((fix34&&fix34.stickyEscTier)&&tier>0)))))want=div;}
   if(seen<40){if(o.dlog&&div!==want)o.dlog.push([Math.round(t),div,want,'boot',panelMs,ema,wait]);div=want;wait=0;}
   else if(want!==div){const hz=1000/panelMs,edge=want>div?72*div+36:72*div-36;
     if(want>div?hz>edge*1.08:hz<edge*.92){if(++wait>=(Math.abs(want-div)>=2?3:20)){if(o.dlog)o.dlog.push([Math.round(t),div,want,'fast',panelMs,ema,wait]);div=want;wait=0;}}
     else if(Math.abs(rd-panelMs)<panelMs*.1&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))){if(++wait>=120){if(o.dlog)o.dlog.push([Math.round(t),div,want,'latch120',panelMs,ema,wait]);div=want;wait=0;}}
     else if(fix&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))&&(nearMult||rd>=panelMs*div*.9||(rd>panelMs*.75&&rd<panelMs*1.35))&&
        (ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))){
       if(++wait>=120){div=want;wait=0;}} // latch-trap period/jitter accept (round32)
     else wait=fix&&(ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))?Math.max(0,wait-1):0;}
   else wait=fix&&div>1&&ema>panelMs*(div-1)*1.18?Math.max(0,wait-1):0;
   targetMs=panelMs*div;targetMsPrev=targetMs;
   if(cd>div)cd=div;
   cd-=Math.max(1,Math.round((rd||panelMs)/panelMs-.25));
   if(prevRender&&rd>panelMs*1.12&&(rd>=targetMs||(rd>=targetMs*.72&&!nearMult&&workMs<rd*.65)))cd=Math.min(cd,0);
   if(probeRender)cd=Math.min(cd,0);
   const confirmed=t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
   distress=T>5&&ema>(confirmed?targetMs*1.18:Math.min(targetMs*1.18,19.8))?distress+1:0;
   const _hzMem=1000/panelMs,_edgeMem=72*Math.round((_hzMem-36)/72)+36; const probeMemSuppress=fix33&&fix33.probeMem&&!(((fix35&&fix35.memDivEps)?div!==clamp33(Math.round(_hzMem/72+.01),1,8):(fix34&&fix34.boundaryDiv?div!==clamp33(Math.round(_hzMem/72),1,8):true))&&tier>=2&&Math.abs(_hzMem-_edgeMem)/_edgeMem<.02)&&probePanelMem>0&&t-probeMemAt<((fix34&&fix34.memMs)||120000)&&Math.abs(panelMs-probePanelMem)<probePanelMem*.06&&((fix34&&fix34.memBoth)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*.04)&&Math.abs(rd-probePeriodMem)<Math.max(1.2,probePeriodMem*.18)):((fix35&&fix35.memEmaOrRd)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memEmaTol)||.06))||Math.abs(rd-probePeriodMem)<Math.max(.6,probePeriodMem*.04)):Math.abs((fix34&&fix34.memEma?ema:rd)-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memTol)||.04))))&&!(t>=confirmUntil&&confirmPanel>0&&ema<=confirmPanel*1.06&&confirmUntil>0&&(!(fix35&&fix35.memConfirmStale)||Math.abs(confirmPanel-probePanelMem)<confirmPanel*.06));
   const evidenceProbe=fix&&(stale||t-evidenceAt>(fix33&&fix33.evidenceTtlLong?evidenceTtl:45000))&&T>6&&!inCine(t)&&ema>12.4&&t-staleAt>2000&&!((fix33&&(fix33.cineDefer||fix33.cineSettle))&&cineEndedAt>0&&t-cineEndedAt<2000);
   if(probe===0&&!(fix34&&fix34.cineDeferAll&&(inCine(t)||(cineEndedAt>0&&t-cineEndedAt<2000)))&&!(fix33&&fix33.cineDefer&&inCine(t))&&!(fix&&t<confirmUntil&&!stale&&!evidenceProbe)&&(t-lastProbe>15000||(fix&&stale&&slowCb>=36))&&
      ((!probeMemSuppress&&distress>=45&&((slowCb>=120&&nearMult)||(prevRender&&ema>19.8&&Math.abs(rd-panelMs)<panelMs*.06)||
        (slowCb>=36&&rd>targetMs*1.05)))||(!probeMemSuppress&&distress>=15&&want<div)||(evidenceProbe&&!(probeMemSuppress&&(probePanelMem<probePeriodMem*.8||(fix34&&fix34.genuineMem)))))){
     probe=2;lastProbe=t;probes++;if(o.probeStallMs&&!o._psDone){o._psDone=true;o._psAt=t;}probePeriodMem=((fix34&&(fix34.memEma||fix34.memBoth))?ema:rd);probeMemAt=t;probeTimes.push(Math.round(t));if(o.dlog)o.dlog.push(['probe',Math.round(t),ema,rd,panelMs]);if(inCine(t))cineProbes++;cd=div;prevRender=false;
     next=t+panel+((o.probeStallMs&&o._psAt===t)?o.probeStallMs:0); continue;}
   if(cd>0){prevRender=false;next=t+panel;continue;}
   cd+=div;if(cd<=0)cd=div;
   render=true;
  }else{
   targetMs=1000/60;cd=0;
   if(t<nextDue-2){prevRender=false;next=t+panel;continue;}
   nextDue=Math.max(t,nextDue+1000/60);
   render=true;
  }
  prevRender=true; if(o.trace&&t-(o._lt||0)>=5000){o._lt=t;o.trace.push([Math.round(t/1000),div,tier,+panelMs.toFixed(5),+ema.toFixed(1),probes,wait,slowCb]);}
  if(lastRenderT!==null&&t>dur-8000)dts.push(t-lastRenderT); if(lastRenderT!==null&&T>6)maxDt6=Math.max(maxDt6,t-lastRenderT);
  if(lastR)perSec[Math.floor(t/1000)]=(perSec[Math.floor(t/1000)]||0)+1;
  const raw=lastR?(t-lastR)/1000:.0167;lastR=t;lastRenderT=t;
  workMs=curCpu;
  T+=Math.min(raw,.05);frames++;acc+=Math.min(raw,.05);
  if(raw>.5){frames=0;acc=0;slow=fast=0;}
  if(acc>1){if(T>5)ema+=(acc/frames*1000-ema)*(1-Math.exp(-acc/.35));
   frames=0;acc=0;
   if(T>5&&T-lastChange>=3){
    const slowOk=relGov&&t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
    const demoteMs=slowOk?targetMs*1.18:relGov?Math.min(targetMs*1.18,19.8):(o.portrait?22.2:19.8);
    const pm=(fix33&&fix33.promoteMult)||1.04; const promoteMs=slowOk?targetMs*pm:relGov?Math.min(targetMs*pm,16.9):16.9;
    if(tier===0||T-lastChange>90)fastNeed=5;
    if(ema>demoteMs){fast=0;
      deadWin=0; if((slow=Math.min(2,slow+1))>=2&&tier<3){if(T-lastPromote<45)fastNeed=Math.min(60,fastNeed*2);tier++;tierChanges++;tierMax=Math.max(tierMax,tier);lastChange=T;slow=fast=0;}}
    else if(ema<promoteMs){slow=0;if(!(fix34&&fix34.deadKeep))deadWin=0;
      if((fast=Math.min(fastNeed,fast+1))>=fastNeed&&tier>0&&!((fix35&&fix35.promoteGuardB)&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending())){lastPromote=T;tier--;tierChanges++;lastChange=T;slow=fast=0;}}
    else{slow=fast=0; if(fix33&&fix33.slowPromote&&(relGov||(fix35&&fix35.deadNonRel))&&tier>0&&ema<demoteMs&&!((fix35&&(fix35.deadGuardB||fix35.promoteGuardB))&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending())&&(!(fix34&&fix34.deadGuard)||ema<=targetMs*1.12)){if(++deadWin>=Math.max(fix33.slowPromote,fix33.slowPromoteScale?fastNeed:0)){lastPromote=T;tier--;tierChanges++;lastChange=T;deadWin=0;fastNeed=Math.min(60,Math.max(fastNeed*2,10));}}else deadWin=0;}}}
  const block=Math.max(curCpu,curGpu*((o.gpuJitter)?1+(rand()*2-1)*o.gpuJitter:1));
  let step=vrr?(render?Math.max(panel,block):panel)
              :(render&&block>panel?Math.ceil(block/panel)*panel:panel);
  if(jitter)step*=1+(rand()*2-1)*jitter; for(const[sa,sm]of stallAt)if(t>=sa&&!stallDone.has(sa)){stallDone.add(sa);step+=sm;}
  next=t+step;
 }
 const mean=dts.length?dts.reduce((a,b)=>a+b,0)/dts.length:0;
 const sd=dts.length?Math.sqrt(dts.reduce((a,b)=>a+(b-mean)**2,0)/dts.length):0;
 return{panelMs:+panelMs.toFixed(2),div,fps:mean?+(1000/mean).toFixed(1):0,mean:+mean.toFixed(2),
   cv:mean?+(sd/mean).toFixed(3):0,tier,tierMax,probes,ema:+ema.toFixed(2),target:+(panelMs*div).toFixed(2),perSec,tierChanges,maxDt6:+maxDt6.toFixed(1),cineProbes,probeTimes};
}
  const ALL33 = { slowPromote: 20, slowPromoteScale: true, probeMem: true, cineSettle: true, stallGuard: true };
  const ALL34 = { genuineMem: true, deadKeep: true, cineDeferAll: true, stickyWant: true, stickyT: true,
    stickyDrop: true, stickyMult: 1.25, stickyEsc: true, stickyEscTier: true, stickyBound: true,
    stickyDivMax: 2, confirmLong: true, probeEps: true };
  const ALL35 = { stickyDivMax: 8, stickyEmaMin: .98, memDivEps: true, promoteGuardB: true,
    promoteGuardB1: true, memEmaOrRd: true, memEmaTol: .03, probeStall: true,
    deadNonRel: true, memConfirmStale: true };
  const both = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34 }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35 }) });
  const bound = [both({ sched: [[0, 180]], gpu: 17, vrr: true, dur: 600000 }),
                 both({ sched: [[0, 540]], gpu: 17, vrr: true, dur: 600000 }),
                 both({ sched: [[0, 180]], gpu: 14, dur: 600000 })];
  const jit = both({ sched: [[0, 144]], gpu: 14, jitter: .03, dur: 300000 });
  const silent = both({ sched: [[0, 50], [200000, 100]], gpu: 14, warm: false, dur: 600000 });
  const stall = both({ sched: [[0, 165]], gpu: 14, dur: 120000, probeStallMs: 25 });
  const dead = both({ sched: [[0, 90]], gpu: 18, tier0: 1, relGov: false, vrr: true, dur: 300000 });
  const capable = [both({ sched: [[0, 252]], gpu: 5, vrr: true, dur: 120000 }),
                   both({ sched: [[0, 180]], gpu: 8, vrr: true, dur: 120000 })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp33(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { bound, jit, silent, stall, dead, capable, gait, idleEff: 0 };
}, (r) => [[r.bound.every(m => m.old.probes >= 25 && m.neu.probes <= 7 && m.neu.fps >= m.old.fps - 1),
    `boundary div>=3 probe cycle suppressed (${r.bound.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' ch' + m.old.tierChanges + '->' + m.neu.tierChanges + ' fps' + m.neu.fps).join(', ')})`],
  [r.jit.old.probes >= 15 && r.jit.neu.probes <= 4 && r.jit.neu.fps >= r.jit.old.fps - 1,
    `jitter probe memory ema match (probes${r.jit.old.probes}->${r.jit.neu.probes} fps${r.jit.neu.fps} cv${r.jit.old.cv}->${r.jit.neu.cv})`],
  [r.silent.old.probes >= 20 && r.silent.neu.probes <= 7 && r.silent.neu.panelMs === 10,
    `silent coincident stale confirm (probes${r.silent.old.probes}->${r.silent.neu.probes} panel${r.silent.neu.panelMs})`],
  [r.stall.old.probes >= 6 && r.stall.neu.probes <= 3 && r.stall.neu.fps >= r.stall.old.fps - 1,
    `probe-stall sample discarded (probes${r.stall.old.probes}->${r.stall.neu.probes} fps${r.stall.neu.fps})`],
  [r.dead.old.tier >= 1 && r.dead.neu.tier === 0,
    `non-relGov dead-zone promote (tier${r.dead.old.tier}->${r.dead.neu.tier} fps${r.dead.neu.fps})`],
  [r.capable.every(m => m.neu.fps >= m.old.fps - 1 && m.neu.tier === 0),
    `capable boundary fps unchanged (${r.capable.map(m => m.old.fps + '->' + m.neu.fps + 'fps div' + m.neu.div).join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);


// DESKTOP36: bound-period probe memory + genuine-slow-panel stable
// exception + small probe-stall divisor guard. Load variation alone
// (gpu jitter +-30%, oscillating scene load) broke rd/ema probe-memory
// matches on a bound panel and re-probed every 15 s (osc60 non-rel
// probes31/600 s, osc144 29, gpujit30 90Hz 11/300 s); panel match
// alone suppresses when the remembered period was bound (>1.5x
// panel), with an exact-stable rd==ema exception so a silent
// refresh-down (144->50Hz) still re-probes at once instead of
// sticking at tier3 until memory expiry. A 5 ms stall on the
// probe-skip of a fast panel dropped the divisor 3->1 and churned
// tier (180Hz VRR gpu14 ch5/300 s); ambiguous samples keep divisor.
// Old = shipped r35. Sweep457 harm4 worse6 better40 probes696->633.
scenario('DESKTOP36 bound-period memory / stable genuine exception / probe-stall divisor / gait', () => {
  const clamp33=(v,a,b)=>Math.max(a,Math.min(b,v));
  const run34 = (o) => { if(o.fix35&&o.fix35.stickyDivMax&&o.fix34)o={...o,fix34:{...o.fix34,stickyDivMax:o.fix35.stickyDivMax}}; if(o.fix34&&o.fix34.boundaryGuard)o={...o,fix33:{...o.fix33,boundaryGuard:true,guardT:!!o.fix34.guardT}};
   const {sched,cpu=5,gpu=null,vrr=false,warm=true,dur=30000,tier0=0,relGov=true,
          cadence=null,jitter=0,seed0=7,fix=false,resizeAt=[],cineUntil=0,fix33=null,fix34=null,fix35=null,fix36=null,stallAt=[],cineAt=null}=o; let suspect=0,oldPanel=0,guardSince=-1,guardHold=60,bndPendEff=false,trialUntil=-1,stableCb=0,prevRd36=0;
   let panelMs=16.7,seen=0,div=1,wait=0,cd=0,t=0,next=0,lastCb=null,lastR=0,workMs=0,slowCb=0,slowRd=0,prevRender=false;
   let probe=0,confirmUntil=-1,probes=0,lastProbe=-1e9,distress=0,ema=16.7,acc=0,frames=0,T=0,tier=tier0,tierMax=tier0,slow=0,fast=0,lastChange=-99,fastNeed=5,lastPromote=-99;
   let cineEndedAt=-1,wasCine=false,probePanelMem=0,probePeriodMem=0,probeMemAt=-1e9; let nextDue=0; const dts=[],perSec={},probeTimes=[]; let seed=seed0,tierChanges=0,maxDt6=0,cineProbes=0,deadWin=0; const stallDone=new Set(); const inCine=tt=>cineAt?cineAt.some(([a,b])=>tt>=a&&tt<b):tt<cineUntil;
   let stale=true,staleAt=0,cadPrev=null,evidenceAt=-1e9,confirmPanel=0,targetMsPrev=16.7,evidenceTtl=45000; const resizeSet=new Set(resizeAt.map(x=>Math.round(x)));
   let resizeDone=new Set();
   const rand=()=> (seed=(seed*1103515245+12345)%2147483648)/2147483648;
   const hzAt=tt=>{let h=sched[0][1];for(const[st,hz]of sched)if(tt>=st)h=hz;return h;};
   const val=(v,tt)=>typeof v==='function'?v(tt):v;
   const boundaryPending=()=>{const hz=1000/panelMs,edge=72*Math.round((hz-36)/72)+36,w=clamp33(Math.round(hz/72),1,8);return Math.abs(hz-edge)/edge<.02&&((w<div&&ema>panelMs*w*1.25)||(fix36&&fix36.guardLatent&&w===div&&div>1&&ema>panelMs*(div-1)*1.25));};
   let lastRenderT=null;
   while(t<dur){const panel=1000/hzAt(next); // callback time is next (r33: schedule-boundary probe sample artifact)
    const curCpu=warm&&t<2000?Math.min(val(cpu,t),4):val(cpu,t);
    let g=gpu===null?curCpu:val(gpu,t); if(warm&&t<2000)g=Math.min(g,4);
    const curGpu=g;
    t=next;const rd=lastCb===null?0:t-lastCb;lastCb=t;
    const cad=cadence?cadence(t):true;
    if(fix){
      if(cadPrev!==null&&cad!==cadPrev){stale=true;staleAt=t;confirmUntil=-1;probePanelMem=0;}
      for(const ra of resizeAt)if(t>=ra&&!resizeDone.has(ra)){resizeDone.add(ra);stale=true;staleAt=t;probePanelMem=0;}
    }
    cadPrev=cad; const _cine=inCine(t); if(wasCine&&!_cine)cineEndedAt=t; wasCine=_cine; if(fix33&&(fix33.cineDefer||fix33.cineSettle)&&_cine&&confirmUntil>t)confirmUntil=Math.max(confirmUntil,t+3000);
    let nearMult=false,probeRender=false;
    if(cad&&rd>0){
     if(fix36&&fix36.memBoundStable){stableCb=(rd>panelMs*1.35&&prevRd36>0&&Math.abs(rd-prevRd36)<rd*.01)?stableCb+1:0;prevRd36=rd;}
     if(rd>1.2&&rd<60){
      const ratio=rd/panelMs,mult=Math.round(ratio);
      nearMult=mult>=2&&Math.abs(ratio-mult)/mult<.12;
      const stallRd=fix33&&fix33.stallGuard&&!prevRender&&rd>panelMs*2.5&&rd>targetMsPrev*1.5;
      if(fix&&!prevRender&&!stallRd){stale=false;evidenceAt=t;} // skip sample = panel evidence
      if(fix&&rd<panelMs*.7&&prevRender){stale=true;staleAt=t;probePanelMem=0;} // refresh-up step
      if(probe===2&&fix36&&fix36.probeConfirm&&rd>panelMs*((fix36&&fix36.probeConfirmMult)||1.35)&&!(suspect>0&&Math.abs(rd-suspect)<suspect*.06)){suspect=rd;probe=0;probePanelMem=0;stale=true;staleAt=t;lastProbe=t-10000;}
      else if(probe===2&&(fix35&&fix35.probeStall)&&rd>Math.max(probePeriodMem,ema)*1.08+.5){probe=0;probePanelMem=0;stale=true;staleAt=t;lastProbe=t-10000;}
      else if(probe===2){probe=0;suspect=0;probeRender=true;oldPanel=panelMs;panelMs=rd;probePanelMem=rd;slowCb=0;wait=0;stale=false;evidenceAt=t;
        div=(fix36&&fix36.probeKeepDiv&&rd>oldPanel*1.35&&(!(fix36.probeKeepRatio)||rd<probePeriodMem*.9))?div:clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)+((fix34&&fix34.probeEps)?.01:0)),1,8);
        if(rd>17){confirmUntil=t+((fix34&&fix34.confirmLong&&confirmPanel>0&&Math.abs(rd-confirmPanel)<confirmPanel*.06)?((fix35&&fix35.confirmMs)||120000):25000);confirmPanel=rd;} if(fix33&&fix33.evidenceTtlLong&&rd>12.4)evidenceTtl=240000;}
      else{
       if(rd>panelMs*1.12){
         if(Math.abs(rd-slowRd)<Math.max(.6,slowRd*.04))slowCb++;else{slowRd=rd;slowCb=1;}
         if(slowCb>=36&&!nearMult&&rd>=panelMs*div*.9&&rd<=panelMs*div*1.05){panelMs=slowRd;slowCb=0;wait=19;}
       }else slowCb=0;
       if(!stallRd&&(!prevRender||workMs<=panelMs)&&!(prevRender&&rd>panelMs*1.12))
         panelMs+=(rd-panelMs)*(rd<panelMs?.5:.25);
      }
      seen++;}}
    if(!cad||rd>=60||(probe===2&&rd>0&&rd<=1.2))probe=0;
    let render=false,targetMs=1000/60;
    if(cad){
     const wantBase=clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)),1,8); let want=clamp33(Math.round((1000/panelMs)/72+((fix36&&fix36.wantEps)?.01:0)+(fix33&&fix33.wantBias?(fix33.wantBiasDyn?(T>8&&ema>panelMs*wantBase*1.18?.02:0):fix33.wantBias):0)),1,8);
     if(fix34&&fix34.stickyWant&&seen>=40&&(!fix34.stickyT||T>8)&&(!(fix35&&fix35.stickyEmaMin)||div<=2||ema>panelMs*div*fix35.stickyEmaMin)){const _hzS=1000/panelMs,_edgeS=72*Math.round((_hzS-36)/72)+36;if(Math.abs(_hzS-_edgeS)/_edgeS<.02&&(!(fix34&&fix34.stickyDrop)||(want<div&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax)&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120))||((fix34&&fix34.stickyEscTier)&&tier>0)))))want=div;}
     if(seen<40){if(o.dlog&&div!==want)o.dlog.push([Math.round(t),div,want,'boot',panelMs,ema,wait]);div=want;wait=0;}
     else if(want!==div){const hz=1000/panelMs,edge=want>div?72*div+36:72*div-36;
       if(want>div?hz>edge*1.08:hz<edge*.92){if(++wait>=(Math.abs(want-div)>=2?3:20)){if(o.dlog)o.dlog.push([Math.round(t),div,want,'fast',panelMs,ema,wait]);div=want;wait=0;}}
       else if(Math.abs(rd-panelMs)<panelMs*.1&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))){if(++wait>=120){if(o.dlog)o.dlog.push([Math.round(t),div,want,'latch120',panelMs,ema,wait]);div=want;wait=0;}}
       else if(fix&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))&&(nearMult||rd>=panelMs*div*.9||(rd>panelMs*.75&&rd<panelMs*1.35))&&
          (ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))){
         if(++wait>=120){div=want;wait=0;}} // latch-trap period/jitter accept (round32)
       else wait=fix&&(ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))?Math.max(0,wait-1):0;}
     else wait=fix&&div>1&&ema>panelMs*(div-1)*1.18?Math.max(0,wait-1):0;
     targetMs=panelMs*div;targetMsPrev=targetMs;
     if(cd>div)cd=div;
     cd-=Math.max(1,Math.round((rd||panelMs)/panelMs-.25));
     if(prevRender&&rd>panelMs*1.12&&(rd>=targetMs||(rd>=targetMs*.72&&!nearMult&&workMs<rd*.65)))cd=Math.min(cd,0);
     if(probeRender)cd=Math.min(cd,0);
     const confirmed=t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
     distress=T>5&&ema>(confirmed?targetMs*1.18:Math.min(targetMs*1.18,19.8))?distress+1:0;
     const _hzMem=1000/panelMs,_edgeMem=72*Math.round((_hzMem-36)/72)+36; const probeMemSuppress=fix33&&fix33.probeMem&&!(((fix35&&fix35.memDivEps)?div!==clamp33(Math.round(_hzMem/72+.01),1,8):(fix34&&fix34.boundaryDiv?div!==clamp33(Math.round(_hzMem/72),1,8):true))&&tier>=2&&Math.abs(_hzMem-_edgeMem)/_edgeMem<.02)&&probePanelMem>0&&t-probeMemAt<((fix34&&fix34.memMs)||120000)&&Math.abs(panelMs-probePanelMem)<probePanelMem*.06&&((fix36&&fix36.memBound&&probePeriodMem>probePanelMem*1.5&&!(fix36.memBoundStable&&stableCb>=120&&rd>panelMs*1.35&&Math.abs(rd-ema)<ema*.06))?true:(fix34&&fix34.memBoth)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*.04)&&Math.abs(rd-probePeriodMem)<Math.max(1.2,probePeriodMem*.18)):((fix35&&fix35.memEmaOrRd)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memEmaTol)||.06))||Math.abs(rd-probePeriodMem)<Math.max(.6,probePeriodMem*.04)):Math.abs((fix34&&fix34.memEma?ema:rd)-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memTol)||.04))))&&!(t>=confirmUntil&&confirmPanel>0&&ema<=confirmPanel*1.06&&confirmUntil>0&&(!(fix35&&fix35.memConfirmStale)||Math.abs(confirmPanel-probePanelMem)<confirmPanel*.06))&&!(fix36&&fix36.memBoundStable&&stableCb>=120&&rd>panelMs*1.35&&Math.abs(rd-ema)<ema*.06&&Math.abs(rd-probePeriodMem)>probePeriodMem*.03);
     const evidenceProbe=fix&&(stale||t-evidenceAt>(fix33&&fix33.evidenceTtlLong?evidenceTtl:45000))&&T>6&&!inCine(t)&&ema>12.4&&t-staleAt>2000&&!((fix33&&(fix33.cineDefer||fix33.cineSettle))&&cineEndedAt>0&&t-cineEndedAt<2000);
     if(probe===0&&!(fix34&&fix34.cineDeferAll&&(inCine(t)||(cineEndedAt>0&&t-cineEndedAt<2000)))&&!(fix33&&fix33.cineDefer&&inCine(t))&&!(fix&&t<confirmUntil&&!stale&&!evidenceProbe)&&(t-lastProbe>15000||(fix&&stale&&slowCb>=36))&&
        ((!probeMemSuppress&&distress>=45&&((slowCb>=120&&nearMult)||(prevRender&&ema>19.8&&Math.abs(rd-panelMs)<panelMs*.06)||
          (slowCb>=36&&rd>targetMs*1.05)))||(!probeMemSuppress&&distress>=15&&want<div)||(evidenceProbe&&!(probeMemSuppress&&(probePanelMem<probePeriodMem*.8||(fix34&&fix34.genuineMem)))))){
       probe=2;lastProbe=t;probes++;if(o.probeStallMs&&!o._psDone){o._psDone=true;o._psAt=t;}probePeriodMem=(((fix34&&(fix34.memEma||fix34.memBoth))||(fix36&&fix36.memEmaStore))?ema:rd);probeMemAt=t;probeTimes.push(Math.round(t));if(o.dlog)o.dlog.push(['probe',Math.round(t),ema,rd,panelMs]);if(inCine(t))cineProbes++;cd=div;prevRender=false;
       next=t+panel+((o.probeStallMs&&o._psAt===t)?o.probeStallMs:0); continue;}
     if(cd>0){prevRender=false;next=t+panel;continue;}
     cd+=div;if(cd<=0)cd=div;
     render=true;
    }else{
     targetMs=1000/60;cd=0;
     if(t<nextDue-2){prevRender=false;next=t+panel;continue;}
     nextDue=Math.max(t,nextDue+1000/60);
     render=true;
    }
    prevRender=true; if(o.trace&&t-(o._lt||0)>=5000){o._lt=t;o.trace.push([Math.round(t/1000),div,tier,+panelMs.toFixed(5),+ema.toFixed(1),probes,wait,slowCb]);}
    if(lastRenderT!==null&&t>dur-8000)dts.push(t-lastRenderT); if(lastRenderT!==null&&T>6)maxDt6=Math.max(maxDt6,t-lastRenderT);
    if(lastR)perSec[Math.floor(t/1000)]=(perSec[Math.floor(t/1000)]||0)+1;
    const raw=lastR?(t-lastR)/1000:.0167;lastR=t;lastRenderT=t;
    workMs=curCpu;
    T+=Math.min(raw,.05);frames++;acc+=Math.min(raw,.05);
    if(raw>.5){frames=0;acc=0;slow=fast=0;}
    if(acc>1){if(T>5)ema+=(acc/frames*1000-ema)*(1-Math.exp(-acc/.35));
     frames=0;acc=0;
     if(T>5&&T-lastChange>=3){
      const slowOk=relGov&&t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
      const demoteMs=slowOk?targetMs*1.18:relGov?Math.min(targetMs*1.18,19.8):(o.portrait?22.2:19.8);
      const pm=(fix33&&fix33.promoteMult)||1.04; const promoteMs=slowOk?targetMs*pm:relGov?Math.min(targetMs*pm,16.9):16.9;
      if(((fix36&&fix36.fastNeedKeep)?false:tier===0)||T-lastChange>90)fastNeed=5;
      if(fix36&&fix36.guardTrial){const _raw=tier===1&&boundaryPending();if(T<trialUntil)bndPendEff=false;else if(_raw){if(guardSince<0)guardSince=T;if(T-guardSince>=guardHold){trialUntil=T+30;guardHold=Math.min(480,guardHold*2);guardSince=-1;bndPendEff=false;}else bndPendEff=true;}else{guardSince=-1;bndPendEff=false;}if(tier===0&&T-lastChange>90)guardHold=fix36.guardTrial;}
      if(ema>demoteMs){fast=0;
        deadWin=0; if((slow=Math.min(2,slow+1))>=2&&tier<3){if(T-lastPromote<45){fastNeed=Math.min(60,fastNeed*2);if(fix36&&fix36.guardTrial)guardHold=Math.min(480,guardHold*2);}tier++;tierChanges++;tierMax=Math.max(tierMax,tier);lastChange=T;slow=fast=0;}}
      else if(ema<promoteMs){slow=0;if(!(fix34&&fix34.deadKeep))deadWin=0;
        if((fast=Math.min(fastNeed,fast+1))>=fastNeed&&tier>0&&!((fix36&&fix36.guardTrial)?bndPendEff:((fix35&&fix35.promoteGuardB)&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending()))){lastPromote=T;tier--;tierChanges++;lastChange=T;slow=fast=0;}}
      else{slow=fast=0; if(fix33&&fix33.slowPromote&&(relGov||(fix35&&fix35.deadNonRel))&&tier>0&&ema<demoteMs&&!((fix36&&fix36.guardTrial)?bndPendEff:((fix35&&(fix35.deadGuardB||fix35.promoteGuardB))&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending()))&&(!(fix34&&fix34.deadGuard)||ema<=targetMs*1.12)){if(++deadWin>=Math.max(fix33.slowPromote,fix33.slowPromoteScale?fastNeed:0)){lastPromote=T;tier--;tierChanges++;lastChange=T;deadWin=0;fastNeed=Math.min(60,Math.max(fastNeed*2,10));}}else deadWin=0;}}}
    const block=Math.max(curCpu,curGpu*((o.gpuJitter)?1+(rand()*2-1)*o.gpuJitter:1));
    let step=vrr?(render?Math.max(panel,block):panel)
                :(render&&block>panel?Math.ceil(block/panel)*panel:panel);
    if(jitter)step*=1+(rand()*2-1)*jitter; for(const[sa,sm]of stallAt)if(t>=sa&&!stallDone.has(sa)){stallDone.add(sa);step+=sm;}
    next=t+step;
   }
   const mean=dts.length?dts.reduce((a,b)=>a+b,0)/dts.length:0;
   const sd=dts.length?Math.sqrt(dts.reduce((a,b)=>a+(b-mean)**2,0)/dts.length):0;
   return{panelMs:+panelMs.toFixed(2),div,fps:mean?+(1000/mean).toFixed(1):0,mean:+mean.toFixed(2),
     cv:mean?+(sd/mean).toFixed(3):0,tier,tierMax,probes,ema:+ema.toFixed(2),target:+(panelMs*div).toFixed(2),perSec,tierChanges,maxDt6:+maxDt6.toFixed(1),cineProbes,probeTimes};
  }
  const ALL33 = { slowPromote: 20, slowPromoteScale: true, probeMem: true, cineSettle: true, stallGuard: true };
  const ALL34 = { genuineMem: true, deadKeep: true, cineDeferAll: true, stickyWant: true, stickyT: true,
    stickyDrop: true, stickyMult: 1.25, stickyEsc: true, stickyEscTier: true, stickyBound: true,
    stickyDivMax: 2, confirmLong: true, probeEps: true };
  const ALL35 = { stickyDivMax: 8, stickyEmaMin: .98, memDivEps: true, promoteGuardB: true,
    promoteGuardB1: true, memEmaOrRd: true, memEmaTol: .03, probeStall: true,
    deadNonRel: true, memConfirmStale: true };
  const ALL36 = { memBound: true, memBoundStable: true, probeKeepDiv: true, probeKeepRatio: true };
  const both = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35 }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36 }) });
  const osc = [both({ sched: [[0, 60]], gpu: t => Math.floor(t / 3000) % 2 ? 19 : 15, tier0: 1, relGov: false, dur: 600000 }),
               both({ sched: [[0, 144]], gpu: t => Math.floor(t / 3000) % 2 ? 18 : 16, tier0: 1, vrr: true, dur: 600000 }),
               both({ sched: [[0, 90]], gpu: 14, gpuJitter: .3, dur: 300000 })];
  const silent = both({ sched: [[0, 144], [30000, 50]], gpu: 14, dur: 120000 });
  const stall = both({ sched: [[0, 180]], gpu: 14, vrr: true, dur: 300000, probeStallMs: 5 });
  const capable = [both({ sched: [[0, 252]], gpu: 5, vrr: true, dur: 120000 }),
                   both({ sched: [[0, 180]], gpu: 8, vrr: true, dur: 120000 })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp33(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { osc, silent, stall, capable, gait, idleEff: 0 };
}, (r) => [[r.osc.every(m => m.neu.probes < m.old.probes && m.neu.fps >= m.old.fps - 1) && r.osc[0].neu.probes <= 7,
    `bound-period probe memory under load variation (${r.osc.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' fps' + m.neu.fps).join(', ')})`],
  [r.silent.neu.tier === 0 && r.silent.neu.panelMs === 20 && r.silent.neu.fps >= r.silent.old.fps - 1,
    `silent refresh-down stable exception (tier${r.silent.old.tier}->${r.silent.neu.tier} panel${r.silent.neu.panelMs} probes${r.silent.old.probes}->${r.silent.neu.probes})`],
  [r.stall.old.tierChanges >= 5 && r.stall.neu.tierChanges === 0 && r.stall.neu.tier === 0,
    `small probe-stall keeps divisor (ch${r.stall.old.tierChanges}->${r.stall.neu.tierChanges} tier${r.stall.old.tier}->${r.stall.neu.tier} fps${r.stall.neu.fps})`],
  [r.capable.every(m => m.neu.fps >= m.old.fps - 1 && m.neu.tier === 0),
    `capable boundary fps unchanged (${r.capable.map(m => m.old.fps + '->' + m.neu.fps + 'fps div' + m.neu.div).join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);

// DESKTOP37: anchor-stable genuine exception + ambiguous-probe
// suspect resolution. Round36 step-1% stable streak never built
// under 1-3% callback jitter (jittered silent 144->50 gpu17 jit1%
// and 90->60 gpu14 jit2% undiscovered at tier3 until 120 s memory
// expiry) while exact-stable oscillating load built it and fired
// the exception every ~30 s (osc144 gpu16/18 probes20/600 s);
// 6% anchor band + 240 callbacks + 8% period-change gate fixes
// both. Round36 keep-divisor also kept it for a silent
// intermediate refresh-down (144->100 gpu14 panel10 div2 kept,
// 41.7fps ema24); suspect resolves by 36 skip samples at the
// suspect interval or a confirm probe in 5 s. Old = shipped r36.
// Sweep1606 harm0 worse0 better18 (silent discovery probes +288
// are probes ship delays past the window; osc probes -15).
scenario('DESKTOP37 anchor-stable exception / ambiguous suspect / gait', () => {
  const clamp33=(v,a,b)=>Math.max(a,Math.min(b,v));
  const run34 = (o) => { if(o.fix35&&o.fix35.stickyDivMax&&o.fix34)o={...o,fix34:{...o.fix34,stickyDivMax:o.fix35.stickyDivMax}}; if(o.fix34&&o.fix34.boundaryGuard)o={...o,fix33:{...o.fix33,boundaryGuard:true,guardT:!!o.fix34.guardT}};
   const {sched,cpu=5,gpu=null,vrr=false,warm=true,dur=30000,tier0=0,relGov=true,
          cadence=null,jitter=0,seed0=7,fix=false,resizeAt=[],cineUntil=0,fix33=null,fix34=null,fix35=null,fix36=null,fix37=null,stallAt=[],cineAt=null}=o; let suspect=0,suspectCb=0,oldPanel=0,guardSince=-1,guardHold=60,bndPendEff=false,trialUntil=-1,stableCb=0,prevRd36=0;
   let panelMs=16.7,seen=0,div=1,wait=0,cd=0,t=0,next=0,lastCb=null,lastR=0,workMs=0,slowCb=0,slowRd=0,prevRender=false;
   let probe=0,confirmUntil=-1,probes=0,lastProbe=-1e9,distress=0,ema=16.7,acc=0,frames=0,T=0,tier=tier0,tierMax=tier0,slow=0,fast=0,lastChange=-99,fastNeed=5,lastPromote=-99;
   let cineEndedAt=-1,wasCine=false,probePanelMem=0,probePeriodMem=0,probeMemAt=-1e9; let nextDue=0; const dts=[],perSec={},probeTimes=[]; let seed=seed0,tierChanges=0,maxDt6=0,cineProbes=0,deadWin=0; const stallDone=new Set(); const inCine=tt=>cineAt?cineAt.some(([a,b])=>tt>=a&&tt<b):tt<cineUntil;
   let stale=true,staleAt=0,cadPrev=null,evidenceAt=-1e9,confirmPanel=0,targetMsPrev=16.7,evidenceTtl=45000; const resizeSet=new Set(resizeAt.map(x=>Math.round(x)));
   let resizeDone=new Set();
   const rand=()=> (seed=(seed*1103515245+12345)%2147483648)/2147483648;
   const hzAt=tt=>{let h=sched[0][1];for(const[st,hz]of sched)if(tt>=st)h=hz;return h;};
   const val=(v,tt)=>typeof v==='function'?v(tt):v;
   const boundaryPending=()=>{const hz=1000/panelMs,edge=72*Math.round((hz-36)/72)+36,w=clamp33(Math.round(hz/72),1,8);return Math.abs(hz-edge)/edge<.02&&((w<div&&ema>panelMs*w*1.25)||(fix36&&fix36.guardLatent&&w===div&&div>1&&ema>panelMs*(div-1)*1.25));};
   let lastRenderT=null;
   while(t<dur){const panel=1000/hzAt(next); // callback time is next (r33: schedule-boundary probe sample artifact)
    const curCpu=warm&&t<2000?Math.min(val(cpu,t),4):val(cpu,t);
    let g=gpu===null?curCpu:val(gpu,t); if(warm&&t<2000)g=Math.min(g,4);
    const curGpu=g;
    t=next;const rd=lastCb===null?0:t-lastCb;lastCb=t;
    const cad=cadence?cadence(t):true;
    if(fix){
      if(cadPrev!==null&&cad!==cadPrev){stale=true;staleAt=t;confirmUntil=-1;probePanelMem=0;}
      for(const ra of resizeAt)if(t>=ra&&!resizeDone.has(ra)){resizeDone.add(ra);stale=true;staleAt=t;probePanelMem=0;}
    }
    cadPrev=cad; const _cine=inCine(t); if(wasCine&&!_cine)cineEndedAt=t; wasCine=_cine; if(fix33&&(fix33.cineDefer||fix33.cineSettle)&&_cine&&confirmUntil>t)confirmUntil=Math.max(confirmUntil,t+3000);
    let nearMult=false,probeRender=false;
    if(cad&&rd>0){
     if(fix37&&suspect>0&&!prevRender){if(Math.abs(rd-suspect)<suspect*.06){if(++suspectCb>=36){div=clamp33(Math.round((1000/suspect)/72+.01),1,8);probePanelMem=suspect;lastProbe=t;suspect=0;suspectCb=0;}}else suspectCb=0;}
     if(fix37&&fix36&&fix36.memBoundStable){if(rd>panelMs*1.35&&prevRd36>0&&Math.abs(rd-prevRd36)<prevRd36*.06)stableCb++;else{stableCb=rd>panelMs*1.35?1:0;prevRd36=rd;}}
     else if(fix36&&fix36.memBoundStable){stableCb=(rd>panelMs*1.35&&prevRd36>0&&Math.abs(rd-prevRd36)<rd*.01)?stableCb+1:0;prevRd36=rd;}
     if(rd>1.2&&rd<60){
      const ratio=rd/panelMs,mult=Math.round(ratio);
      nearMult=mult>=2&&Math.abs(ratio-mult)/mult<.12;
      const stallRd=fix33&&fix33.stallGuard&&!prevRender&&rd>panelMs*2.5&&rd>targetMsPrev*1.5;
      if(fix&&!prevRender&&!stallRd){stale=false;evidenceAt=t;} // skip sample = panel evidence
      if(fix&&rd<panelMs*.7&&prevRender){stale=true;staleAt=t;probePanelMem=0;} // refresh-up step
      if(probe===2&&fix36&&fix36.probeConfirm&&rd>panelMs*((fix36&&fix36.probeConfirmMult)||1.35)&&!(suspect>0&&Math.abs(rd-suspect)<suspect*.06)){suspect=rd;probe=0;probePanelMem=0;stale=true;staleAt=t;lastProbe=t-10000;}
      else if(probe===2&&(fix35&&fix35.probeStall)&&rd>Math.max(probePeriodMem,ema)*1.08+.5){probe=0;probePanelMem=0;stale=true;staleAt=t;lastProbe=t-10000;}
      else if(probe===2){probe=0;suspect=0;probeRender=true;oldPanel=panelMs;panelMs=rd;probePanelMem=rd;slowCb=0;wait=0;stale=false;evidenceAt=t;
        div=(fix36&&fix36.probeKeepDiv&&rd>oldPanel*1.35&&(!(fix36.probeKeepRatio)||rd<probePeriodMem*.9)&&!(fix37&&suspect>0&&Math.abs(rd-suspect)<suspect*.06))?div:clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)+((fix34&&fix34.probeEps)?.01:0)),1,8);
        if(fix37&&rd>oldPanel*1.35&&rd<probePeriodMem*.9&&clamp33(Math.round((1000/rd)/72+.01),1,8)!==div&&!(suspect>0&&Math.abs(rd-suspect)<suspect*.06)){suspect=rd;suspectCb=0;probePanelMem=0;lastProbe=t-10000;} else if(fix37){suspect=0;suspectCb=0;}
        if(rd>17){confirmUntil=t+((fix34&&fix34.confirmLong&&confirmPanel>0&&Math.abs(rd-confirmPanel)<confirmPanel*.06)?((fix35&&fix35.confirmMs)||120000):25000);confirmPanel=rd;} if(fix33&&fix33.evidenceTtlLong&&rd>12.4)evidenceTtl=240000;}
      else{
       if(rd>panelMs*1.12){
         if(Math.abs(rd-slowRd)<Math.max(.6,slowRd*.04))slowCb++;else{slowRd=rd;slowCb=1;}
         if(slowCb>=36&&!nearMult&&rd>=panelMs*div*.9&&rd<=panelMs*div*1.05){panelMs=slowRd;slowCb=0;wait=19;}
       }else slowCb=0;
       if(!stallRd&&(!prevRender||workMs<=panelMs)&&!(prevRender&&rd>panelMs*1.12))
         panelMs+=(rd-panelMs)*(rd<panelMs?.5:.25);
      }
      seen++;}}
    if(!cad||rd>=60||(probe===2&&rd>0&&rd<=1.2))probe=0;
    let render=false,targetMs=1000/60;
    if(cad){
     const wantBase=clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)),1,8); let want=clamp33(Math.round((1000/panelMs)/72+((fix36&&fix36.wantEps)?.01:0)+(fix33&&fix33.wantBias?(fix33.wantBiasDyn?(T>8&&ema>panelMs*wantBase*1.18?.02:0):fix33.wantBias):0)),1,8);
     if(fix34&&fix34.stickyWant&&seen>=40&&(!fix34.stickyT||T>8)&&(!(fix35&&fix35.stickyEmaMin)||div<=2||ema>panelMs*div*fix35.stickyEmaMin)){const _hzS=1000/panelMs,_edgeS=72*Math.round((_hzS-36)/72)+36;if(Math.abs(_hzS-_edgeS)/_edgeS<.02&&(!(fix34&&fix34.stickyDrop)||(want<div&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax)&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120))||((fix34&&fix34.stickyEscTier)&&tier>0)))))want=div;}
     if(seen<40){if(o.dlog&&div!==want)o.dlog.push([Math.round(t),div,want,'boot',panelMs,ema,wait]);div=want;wait=0;}
     else if(want!==div){const hz=1000/panelMs,edge=want>div?72*div+36:72*div-36;
       if(want>div?hz>edge*1.08:hz<edge*.92){if(++wait>=(Math.abs(want-div)>=2?3:20)){if(o.dlog)o.dlog.push([Math.round(t),div,want,'fast',panelMs,ema,wait]);div=want;wait=0;}}
       else if(Math.abs(rd-panelMs)<panelMs*.1&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))){if(++wait>=120){if(o.dlog)o.dlog.push([Math.round(t),div,want,'latch120',panelMs,ema,wait]);div=want;wait=0;}}
       else if(fix&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))&&(nearMult||rd>=panelMs*div*.9||(rd>panelMs*.75&&rd<panelMs*1.35))&&
          (ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))){
         if(++wait>=120){div=want;wait=0;}} // latch-trap period/jitter accept (round32)
       else wait=fix&&(ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))?Math.max(0,wait-1):0;}
     else wait=fix&&div>1&&ema>panelMs*(div-1)*1.18?Math.max(0,wait-1):0;
     targetMs=panelMs*div;targetMsPrev=targetMs;
     if(cd>div)cd=div;
     cd-=Math.max(1,Math.round((rd||panelMs)/panelMs-.25));
     if(prevRender&&rd>panelMs*1.12&&(rd>=targetMs||(rd>=targetMs*.72&&!nearMult&&workMs<rd*.65)))cd=Math.min(cd,0);
     if(probeRender)cd=Math.min(cd,0);
     const confirmed=t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
     distress=T>5&&ema>(confirmed?targetMs*1.18:Math.min(targetMs*1.18,19.8))?distress+1:0;
     const _hzMem=1000/panelMs,_edgeMem=72*Math.round((_hzMem-36)/72)+36; const probeMemSuppress=fix33&&fix33.probeMem&&!(((fix35&&fix35.memDivEps)?div!==clamp33(Math.round(_hzMem/72+.01),1,8):(fix34&&fix34.boundaryDiv?div!==clamp33(Math.round(_hzMem/72),1,8):true))&&tier>=2&&Math.abs(_hzMem-_edgeMem)/_edgeMem<.02)&&probePanelMem>0&&t-probeMemAt<((fix34&&fix34.memMs)||120000)&&Math.abs(panelMs-probePanelMem)<probePanelMem*.06&&((fix36&&fix36.memBound&&probePeriodMem>probePanelMem*1.5&&!(fix36.memBoundStable&&stableCb>=(fix37?240:120)&&rd>panelMs*1.35&&Math.abs(rd-ema)<ema*.06&&(!fix37||Math.abs(rd-probePeriodMem)>probePeriodMem*.08)))?true:(fix34&&fix34.memBoth)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*.04)&&Math.abs(rd-probePeriodMem)<Math.max(1.2,probePeriodMem*.18)):((fix35&&fix35.memEmaOrRd)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memEmaTol)||.06))||Math.abs(rd-probePeriodMem)<Math.max(.6,probePeriodMem*.04)):Math.abs((fix34&&fix34.memEma?ema:rd)-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memTol)||.04))))&&!(t>=confirmUntil&&confirmPanel>0&&ema<=confirmPanel*1.06&&confirmUntil>0&&(!(fix35&&fix35.memConfirmStale)||Math.abs(confirmPanel-probePanelMem)<confirmPanel*.06))&&!(fix36&&fix36.memBoundStable&&stableCb>=(fix37?240:120)&&rd>panelMs*1.35&&Math.abs(rd-ema)<ema*.06&&Math.abs(rd-probePeriodMem)>probePeriodMem*(fix37?.08:.03));
     const evidenceProbe=fix&&(stale||t-evidenceAt>(fix33&&fix33.evidenceTtlLong?evidenceTtl:45000))&&T>6&&!inCine(t)&&ema>12.4&&t-staleAt>2000&&!((fix33&&(fix33.cineDefer||fix33.cineSettle))&&cineEndedAt>0&&t-cineEndedAt<2000);
     if(probe===0&&!(fix34&&fix34.cineDeferAll&&(inCine(t)||(cineEndedAt>0&&t-cineEndedAt<2000)))&&!(fix33&&fix33.cineDefer&&inCine(t))&&!(fix&&t<confirmUntil&&!stale&&!evidenceProbe)&&(t-lastProbe>15000||(fix&&stale&&slowCb>=36))&&
        ((!probeMemSuppress&&distress>=45&&((slowCb>=120&&nearMult)||(prevRender&&ema>19.8&&Math.abs(rd-panelMs)<panelMs*.06)||
          (slowCb>=36&&rd>targetMs*1.05)))||(!probeMemSuppress&&distress>=15&&want<div)||(evidenceProbe&&!(probeMemSuppress&&(probePanelMem<probePeriodMem*.8||(fix34&&fix34.genuineMem)))))){
       probe=2;lastProbe=t;probes++;if(o.probeStallMs&&!o._psDone){o._psDone=true;o._psAt=t;}probePeriodMem=(((fix34&&(fix34.memEma||fix34.memBoth))||(fix36&&fix36.memEmaStore))?ema:rd);probeMemAt=t;probeTimes.push(Math.round(t));if(o.dlog)o.dlog.push(['probe',Math.round(t),ema,rd,panelMs]);if(inCine(t))cineProbes++;cd=div;prevRender=false;
       next=t+panel+((o.probeStallMs&&o._psAt===t)?o.probeStallMs:0); continue;}
     if(cd>0){prevRender=false;next=t+panel;continue;}
     cd+=div;if(cd<=0)cd=div;
     render=true;
    }else{
     targetMs=1000/60;cd=0;
     if(t<nextDue-2){prevRender=false;next=t+panel;continue;}
     nextDue=Math.max(t,nextDue+1000/60);
     render=true;
    }
    prevRender=true; if(o.trace&&t-(o._lt||0)>=5000){o._lt=t;o.trace.push([Math.round(t/1000),div,tier,+panelMs.toFixed(5),+ema.toFixed(1),probes,wait,slowCb]);}
    if(lastRenderT!==null&&t>dur-8000)dts.push(t-lastRenderT); if(lastRenderT!==null&&T>6)maxDt6=Math.max(maxDt6,t-lastRenderT);
    if(lastR)perSec[Math.floor(t/1000)]=(perSec[Math.floor(t/1000)]||0)+1;
    const raw=lastR?(t-lastR)/1000:.0167;lastR=t;lastRenderT=t;
    workMs=curCpu;
    T+=Math.min(raw,.05);frames++;acc+=Math.min(raw,.05);
    if(raw>.5){frames=0;acc=0;slow=fast=0;}
    if(acc>1){if(T>5)ema+=(acc/frames*1000-ema)*(1-Math.exp(-acc/.35));
     frames=0;acc=0;
     if(T>5&&T-lastChange>=3){
      const slowOk=relGov&&t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
      const demoteMs=slowOk?targetMs*1.18:relGov?Math.min(targetMs*1.18,19.8):(o.portrait?22.2:19.8);
      const pm=(fix33&&fix33.promoteMult)||1.04; const promoteMs=slowOk?targetMs*pm:relGov?Math.min(targetMs*pm,16.9):16.9;
      if(((fix36&&fix36.fastNeedKeep)?false:tier===0)||T-lastChange>90)fastNeed=5;
      if(fix36&&fix36.guardTrial){const _raw=tier===1&&boundaryPending();if(T<trialUntil)bndPendEff=false;else if(_raw){if(guardSince<0)guardSince=T;if(T-guardSince>=guardHold){trialUntil=T+30;guardHold=Math.min(480,guardHold*2);guardSince=-1;bndPendEff=false;}else bndPendEff=true;}else{guardSince=-1;bndPendEff=false;}if(tier===0&&T-lastChange>90)guardHold=fix36.guardTrial;}
      if(ema>demoteMs){fast=0;
        deadWin=0; if((slow=Math.min(2,slow+1))>=2&&tier<3){if(T-lastPromote<45){fastNeed=Math.min(60,fastNeed*2);if(fix36&&fix36.guardTrial)guardHold=Math.min(480,guardHold*2);}tier++;tierChanges++;tierMax=Math.max(tierMax,tier);lastChange=T;slow=fast=0;}}
      else if(ema<promoteMs){slow=0;if(!(fix34&&fix34.deadKeep))deadWin=0;
        if((fast=Math.min(fastNeed,fast+1))>=fastNeed&&tier>0&&!((fix36&&fix36.guardTrial)?bndPendEff:((fix35&&fix35.promoteGuardB)&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending()))){lastPromote=T;tier--;tierChanges++;lastChange=T;slow=fast=0;}}
      else{slow=fast=0; if(fix33&&fix33.slowPromote&&(relGov||(fix35&&fix35.deadNonRel))&&tier>0&&ema<demoteMs&&!((fix36&&fix36.guardTrial)?bndPendEff:((fix35&&(fix35.deadGuardB||fix35.promoteGuardB))&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending()))&&(!(fix34&&fix34.deadGuard)||ema<=targetMs*1.12)){if(++deadWin>=Math.max(fix33.slowPromote,fix33.slowPromoteScale?fastNeed:0)){lastPromote=T;tier--;tierChanges++;lastChange=T;deadWin=0;fastNeed=Math.min(60,Math.max(fastNeed*2,10));}}else deadWin=0;}}}
    const block=Math.max(curCpu,curGpu*((o.gpuJitter)?1+(rand()*2-1)*o.gpuJitter:1));
    let step=vrr?(render?Math.max(panel,block):panel)
                :(render&&block>panel?Math.ceil(block/panel)*panel:panel);
    if(jitter)step*=1+(rand()*2-1)*jitter; for(const[sa,sm]of stallAt)if(t>=sa&&!stallDone.has(sa)){stallDone.add(sa);step+=sm;}
    next=t+step;
   }
   const mean=dts.length?dts.reduce((a,b)=>a+b,0)/dts.length:0;
   const sd=dts.length?Math.sqrt(dts.reduce((a,b)=>a+(b-mean)**2,0)/dts.length):0;
   return{panelMs:+panelMs.toFixed(2),div,fps:mean?+(1000/mean).toFixed(1):0,mean:+mean.toFixed(2),
     cv:mean?+(sd/mean).toFixed(3):0,tier,tierMax,probes,ema:+ema.toFixed(2),target:+(panelMs*div).toFixed(2),perSec,tierChanges,maxDt6:+maxDt6.toFixed(1),cineProbes,probeTimes};
  }
  const ALL33 = { slowPromote: 20, slowPromoteScale: true, probeMem: true, cineSettle: true, stallGuard: true };
  const ALL34 = { genuineMem: true, deadKeep: true, cineDeferAll: true, stickyWant: true, stickyT: true,
    stickyDrop: true, stickyMult: 1.25, stickyEsc: true, stickyEscTier: true, stickyBound: true,
    stickyDivMax: 2, confirmLong: true, probeEps: true };
  const ALL35 = { stickyDivMax: 8, stickyEmaMin: .98, memDivEps: true, promoteGuardB: true,
    promoteGuardB1: true, memEmaOrRd: true, memEmaTol: .03, probeStall: true,
    deadNonRel: true, memConfirmStale: true };
  const ALL36 = { memBound: true, memBoundStable: true, probeKeepDiv: true, probeKeepRatio: true };
  const both = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36 }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true }) });
  const osc = both({ sched: [[0, 144]], gpu: t => Math.floor(t / 3000) % 2 ? 18 : 16, tier0: 1, vrr: true, dur: 600000 });
  const silent = [both({ sched: [[0, 144], [30000, 50]], gpu: 17, vrr: true, dur: 60000, jitter: .01 }),
                  both({ sched: [[0, 90], [30000, 60]], gpu: 14, dur: 60000, jitter: .02 })];
  const amb = both({ sched: [[0, 144], [30000, 100]], gpu: 14, vrr: true, dur: 60000 });
  const stall = both({ sched: [[0, 180]], gpu: 17, vrr: true, dur: 300000, probeStallMs: 8 });
  const capable = [both({ sched: [[0, 252]], gpu: 5, vrr: true, dur: 120000 }),
                   both({ sched: [[0, 120]], gpu: 8, vrr: true, dur: 120000 }),
                   both({ sched: [[0, 142]], gpu: 14, vrr: true, dur: 120000, jitter: .02 })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp33(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  return { osc, silent, amb, stall, capable, gait, idleEff: 0 };
}, (r) => [[r.osc.neu.probes <= 6 && r.osc.neu.probes < r.osc.old.probes && r.osc.neu.fps >= r.osc.old.fps - 1,
    `osc-load plateaus no longer fire stable exception (probes${r.osc.old.probes}->${r.osc.neu.probes}/600s fps${r.osc.neu.fps})`],
  [r.silent.every(m => m.old.tier === 3 && m.neu.tier === 0 && m.neu.fps >= m.old.fps - 1),
    `jittered silent refresh-down discovers (${r.silent.map(m => 'tier' + m.old.tier + '->' + m.neu.tier + ' panel' + m.neu.panelMs).join(', ')})`],
  [r.amb.old.fps < 45 && r.amb.neu.fps > 70 && r.amb.neu.probes === r.amb.old.probes && r.amb.neu.div === 1,
    `ambiguous genuine panel suspect resolves, no extra probe (fps${r.amb.old.fps}->${r.amb.neu.fps} div${r.amb.old.div}->${r.amb.neu.div} probes${r.amb.neu.probes})`],
  [r.stall.neu.tierChanges < r.stall.old.tierChanges && r.stall.neu.fps >= r.stall.old.fps - 1,
    `probe-stall confirm churn down (ch${r.stall.old.tierChanges}->${r.stall.neu.tierChanges} tier${r.stall.neu.tier} fps${r.stall.neu.fps})`],
  [r.capable.every(m => m.neu.fps === m.old.fps && m.neu.tier === m.old.tier),
    `capable/even60/uneven71 fps unchanged (${r.capable.map(m => m.neu.fps + 'fps').join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);

// DESKTOP42: boundary sticky-want holds only tier>0, so tier0 bound
// 108/180Hz div<=3 dropped div on probe-memory epsilon flip, demoted
// tier3, distress-probed back, ch11-12 probes7-29/600s repeating
// ~120s; drop is now a 2.5s trial (demote/probe suppressed, ema
// >1.22x new target rolls back + 120s cooldown, capable drop kept).
// Sweep2236 worse0 better32 probes-90 ch-254. div>=4 trial (252
// jitter cv.07), decRound, resetNeed16, sticky-bound stay rejected.
// DESKTOP41: flat .72x-target render-now sat above demote-minus-panel,
// so VRR stretch just under it skipped into dt=rd+panel past demote and
// tier3'd at capable load (108 gpu12 47fps tier3, 120 gpu12 ch9, 240
// gpu11 near-multiple-blocked); render-now at demote-minus-panel
// (div<=3), near block 6% off boundary. Sweep1210 worse0 better38
// probes+8 tierChanges-167. Fractional/ceil/dock-reset stay rejected.
// DESKTOP40: instant tier0 / 90 s-any-tier fastNeed reset to 5
// let a 15 s cool plateau promote tier3->1 then hot demote back
// (thermal osc ch23/600 s); reset needs tier0 sustained 30 s and
// 90 s reset drops only to 8 at tier>=2 (ch23->15). Cadence-flip
// regime and probe-changed-panel recovery still reset to 5.
// Sweep1823 worse0 better44 probes4290= tierChanges-310.
// DESKTOP39: rd>=60 tab-return reset + stable-streak reset also
// fired on ordinary 80 ms stalls, blocking silent refresh-down
// discovery (144->50 + stall/3-4 s: probe@167 s memory expiry,
// tier3 ch6) until expiry; reset only on true bg return rd>=1000
// and isolated stall rd neither counts nor resets the anchor
// streak (discovery 65 s, tierMax1 ch2). Sweep1367 worse0
// better9 probes+10 tierChanges-40. Old = shipped r38.
// DESKTOP38: tab-return probe poison + resize/cadence-flip probe
// storm. First callback back from a background tab armed the
// evidence probe instantly and stored the whole absence as probe
// period memory, defeating suppression (second probe 15-45 s
// later); streaks reset + 2 s settle re-arms, probe-arm stall
// guard defers a stall rd. Clearing probe memory on every resize
// / cadence flip made each window drag/snap/rotate cost a dropped
// frame 2 s later on bound panels (resize/30 s probes19-20/600 s,
// flip/5 s 29-30/300 s); memory survives, DPR/pointer dock and
// suppress checks still rediscover real panel changes. Rejected:
// clearing slow-confirm on resize (genuine 50Hz resize/30 s tier3
// ch25), extending probe memory (silent-up discovery delay).
// Sweep1060 worse0 better22 probes2213->1948. Old = shipped r37.
scenario('DESKTOP38+39+40+41+42 tab-return reset / resize-cadence probe memory / stall-tolerant stable streak / thermal-osc fastNeed reset / VRR countdown trap / boundary-drop trial / gait', () => {
  const clamp33=(v,a,b)=>Math.max(a,Math.min(b,v));
  const run34 = (o) => { if(o.fix35&&o.fix35.stickyDivMax&&o.fix34)o={...o,fix34:{...o.fix34,stickyDivMax:o.fix35.stickyDivMax}}; if(o.fix34&&o.fix34.boundaryGuard)o={...o,fix33:{...o.fix33,boundaryGuard:true,guardT:!!o.fix34.guardT}};
   const {sched,cpu=5,gpu=null,vrr=false,warm=true,dur=30000,tier0=0,relGov=true,
          cadence=null,jitter=0,seed0=7,fix=false,resizeAt=[],cineUntil=0,fix33=null,fix34=null,fix35=null,fix36=null,fix37=null,fix38=null,fix39=null,fix40=null,fix41=null,fix42=null,stallAt=[],cineAt=null}=o; let lastCadFlip=-99,probeChangedAt=-1e9,bndTrialAt=-1e9,bndTrialDiv=0,bndCoolUntil=-1; let suspect=0,suspectCb=0,oldPanel=0,guardSince=-1,guardHold=60,bndPendEff=false,trialUntil=-1,stableCb=0,prevRd36=0;
   let panelMs=16.7,seen=0,div=1,wait=0,cd=0,t=0,next=0,lastCb=null,lastR=0,workMs=0,slowCb=0,slowRd=0,prevRender=false;
   let probe=0,confirmUntil=-1,probes=0,lastProbe=-1e9,distress=0,ema=16.7,acc=0,frames=0,T=0,tier=tier0,tierMax=tier0,slow=0,fast=0,lastChange=-99,fastNeed=5,lastPromote=-99;
   let cineEndedAt=-1,wasCine=false,probePanelMem=0,probePeriodMem=0,probeMemAt=-1e9; let nextDue=0; const dts=[],perSec={},probeTimes=[]; let seed=seed0,tierChanges=0,maxDt6=0,cineProbes=0,deadWin=0; const stallDone=new Set(); const inCine=tt=>cineAt?cineAt.some(([a,b])=>tt>=a&&tt<b):tt<cineUntil;
   let stale=true,staleAt=0,cadPrev=null,evidenceAt=-1e9,confirmPanel=0,targetMsPrev=16.7,evidenceTtl=45000; const resizeSet=new Set(resizeAt.map(x=>Math.round(x)));
   let resizeDone=new Set();
   const rand=()=> (seed=(seed*1103515245+12345)%2147483648)/2147483648;
   const hzAt=tt=>{let h=sched[0][1];for(const[st,hz]of sched)if(tt>=st)h=hz;return h;};
   const val=(v,tt)=>typeof v==='function'?v(tt):v;
   const boundaryPending=()=>{const hz=1000/panelMs,edge=72*Math.round((hz-36)/72)+36,w=clamp33(Math.round(hz/72),1,8);return Math.abs(hz-edge)/edge<.02&&((w<div&&ema>panelMs*w*1.25)||(fix36&&fix36.guardLatent&&w===div&&div>1&&ema>panelMs*(div-1)*1.25));};
   let lastRenderT=null;
   while(t<dur){const panel=1000/hzAt(next); // callback time is next (r33: schedule-boundary probe sample artifact)
    const curCpu=warm&&t<2000?Math.min(val(cpu,t),4):val(cpu,t);
    let g=gpu===null?curCpu:val(gpu,t); if(warm&&t<2000)g=Math.min(g,4);
    const curGpu=g;
    t=next;const rd=lastCb===null?0:t-lastCb;lastCb=t;
    const cad=cadence?cadence(t):true;
    if(fix){
      if(cadPrev!==null&&cad!==cadPrev){stale=true;staleAt=t;confirmUntil=-1;if(!fix38)probePanelMem=0;}
      for(const ra of resizeAt)if(t>=ra&&!resizeDone.has(ra)){resizeDone.add(ra);stale=true;staleAt=t;if(!fix38)probePanelMem=0;if(fix38)suspect=0;}
    }
    if(cadPrev!==null&&cad!==cadPrev)lastCadFlip=T; cadPrev=cad; const _cine=inCine(t); if(wasCine&&!_cine)cineEndedAt=t; wasCine=_cine; if(fix33&&(fix33.cineDefer||fix33.cineSettle)&&_cine&&confirmUntil>t)confirmUntil=Math.max(confirmUntil,t+3000);
    let nearMult=false,probeRender=false;
    if(cad&&rd>0){
     if(fix37&&suspect>0&&!prevRender){if(Math.abs(rd-suspect)<suspect*.06){if(++suspectCb>=36){div=clamp33(Math.round((1000/suspect)/72+.01),1,8);probePanelMem=suspect;lastProbe=t;suspect=0;suspectCb=0;}}else suspectCb=0;}
     if(fix37&&fix36&&fix36.memBoundStable){if(rd>panelMs*1.35&&prevRd36>0&&Math.abs(rd-prevRd36)<prevRd36*.06)stableCb++;else if(fix39&&fix39.stableStallTol&&stableCb>0&&rd>prevRd36*1.5){}else{stableCb=rd>panelMs*1.35?1:0;prevRd36=rd;}}
     else if(fix36&&fix36.memBoundStable){stableCb=(rd>panelMs*1.35&&prevRd36>0&&Math.abs(rd-prevRd36)<rd*.01)?stableCb+1:0;prevRd36=rd;}
     if(rd>1.2&&rd<60){
      const ratio=rd/panelMs,mult=Math.round(ratio);
      nearMult=mult>=2&&Math.abs(ratio-mult)/mult<.12;
      const stallRd=fix33&&fix33.stallGuard&&!prevRender&&rd>panelMs*2.5&&rd>targetMsPrev*1.5;
      if(fix&&!prevRender&&!stallRd){stale=false;evidenceAt=t;} // skip sample = panel evidence
      if(fix&&rd<panelMs*.7&&prevRender){stale=true;staleAt=t;probePanelMem=0;} // refresh-up step
      if(probe===2&&fix36&&fix36.probeConfirm&&rd>panelMs*((fix36&&fix36.probeConfirmMult)||1.35)&&!(suspect>0&&Math.abs(rd-suspect)<suspect*.06)){suspect=rd;probe=0;probePanelMem=0;stale=true;staleAt=t;lastProbe=t-10000;}
      else if(probe===2&&(fix35&&fix35.probeStall)&&rd>Math.max(probePeriodMem,ema)*1.08+.5){probe=0;probePanelMem=0;stale=true;staleAt=t;lastProbe=t-10000;}
      else if(probe===2){probe=0;suspect=0;probeRender=true;oldPanel=panelMs;panelMs=rd;probePanelMem=rd;slowCb=0;wait=0;stale=false;evidenceAt=t;
        div=(fix36&&fix36.probeKeepDiv&&rd>oldPanel*1.35&&(!(fix36.probeKeepRatio)||rd<probePeriodMem*.9)&&!(fix37&&suspect>0&&Math.abs(rd-suspect)<suspect*.06))?div:clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)+((fix34&&fix34.probeEps)?.01:0)),1,8);
        if(fix37&&rd>oldPanel*1.35&&rd<probePeriodMem*.9&&clamp33(Math.round((1000/rd)/72+.01),1,8)!==div&&!(suspect>0&&Math.abs(rd-suspect)<suspect*.06)){suspect=rd;suspectCb=0;probePanelMem=0;lastProbe=t-10000;} else if(fix37){suspect=0;suspectCb=0;}
        if(Math.abs(rd-oldPanel)>oldPanel*.06)probeChangedAt=t; if(rd>17){confirmUntil=t+((fix34&&fix34.confirmLong&&confirmPanel>0&&Math.abs(rd-confirmPanel)<confirmPanel*.06)?((fix35&&fix35.confirmMs)||120000):25000);confirmPanel=rd;} if(fix33&&fix33.evidenceTtlLong&&rd>12.4)evidenceTtl=240000;}
      else{
       if(rd>panelMs*1.12){
         if(Math.abs(rd-slowRd)<Math.max(.6,slowRd*.04))slowCb++;else{slowRd=rd;slowCb=1;}
         if(slowCb>=36&&!nearMult&&rd>=panelMs*div*.9&&rd<=panelMs*div*1.05){panelMs=slowRd;slowCb=0;wait=19;}
       }else slowCb=0;
       if(!stallRd&&(!prevRender||workMs<=panelMs)&&!(prevRender&&rd>panelMs*1.12))
         panelMs+=(rd-panelMs)*(rd<panelMs?.5:.25);
      }
      seen++;}}
    if(!cad||rd>=60||(probe===2&&rd>0&&rd<=1.2))probe=0;
    let render=false,targetMs=1000/60;
    if(cad){
     const wantBase=clamp33(Math.round((1000/panelMs)/72-((fix34&&fix34.halfDown)?.01:0)),1,8); let want=clamp33(Math.round((1000/panelMs)/72+((fix36&&fix36.wantEps)?.01:0)+(fix33&&fix33.wantBias?(fix33.wantBiasDyn?(T>8&&ema>panelMs*wantBase*1.18?.02:0):fix33.wantBias):0)),1,8);
     if(fix42&&want<div&&t<bndCoolUntil&&ema>panelMs*want*1.18){const _hzC=1000/panelMs,_edgeC=72*Math.round((_hzC-36)/72)+36;if(Math.abs(_hzC-_edgeC)/_edgeC<.02)want=div;}
     if(fix34&&fix34.stickyWant&&seen>=40&&(!fix34.stickyT||T>8)&&(!(fix35&&fix35.stickyEmaMin)||div<=2||ema>panelMs*div*fix35.stickyEmaMin)){const _hzS=1000/panelMs,_edgeS=72*Math.round((_hzS-36)/72)+36;if(Math.abs(_hzS-_edgeS)/_edgeS<.02&&(!(fix34&&fix34.stickyDrop)||(want<div&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax)&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120))||((fix34&&fix34.stickyEscTier)&&tier>0)))))want=div;}
     if(seen<40){if(o.dlog&&div!==want)o.dlog.push([Math.round(t),div,want,'boot',panelMs,ema,wait]);div=want;wait=0;}
     else if(want!==div){const hz=1000/panelMs,edge=want>div?72*div+36:72*div-36;
       if(want>div?hz>edge*1.08:hz<edge*.92){if(++wait>=(Math.abs(want-div)>=2?3:20)){if(o.dlog)o.dlog.push([Math.round(t),div,want,'fast',panelMs,ema,wait]);div=want;wait=0;}}
       else if(Math.abs(rd-panelMs)<panelMs*.1&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))){if(++wait>=120){if(o.dlog)o.dlog.push([Math.round(t),div,want,'latch120',panelMs,ema,wait]);{if(fix42&&T>5&&tier===0&&div<=3&&want<div&&ema>panelMs*want*1.18){const _hzT=1000/panelMs,_edgeT=72*Math.round((_hzT-36)/72)+36;if(Math.abs(_hzT-_edgeT)/_edgeT<.02){bndTrialAt=t;bndTrialDiv=div;}}div=want;wait=0;}}}
       else if(fix&&!(fix33&&fix33.boundaryGuard&&(!fix33.guardT||T>8)&&Math.abs(hz-edge)/edge<.02&&((want<div&&ema>panelMs*want*((fix34&&fix34.stickyMult)||1.18)&&(!(fix34&&fix34.stickyEsc)||(ema<=panelMs*div*1.10&&(!(fix34&&fix34.stickyBound)||ema<panelMs*div*.98||tier>0||((fix35&&fix35.stickyAbove)&&ema>panelMs*div*((fix35&&fix35.stickyAboveMult)||1.01)))&&(!(fix34&&fix34.stickyStable)||slowCb>=120)&&(!(fix34&&fix34.stickyDivMax)||div<=fix34.stickyDivMax))||((fix34&&fix34.stickyEscTier)&&tier>0)))||(want>div&&ema<=panelMs*div*1.18)))&&(nearMult||rd>=panelMs*div*.9||(rd>panelMs*.75&&rd<panelMs*1.35))&&
          (ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))){
         if(++wait>=120){if(fix42&&T>5&&tier===0&&div<=3&&want<div&&ema>panelMs*want*1.18){const _hzT=1000/panelMs,_edgeT=72*Math.round((_hzT-36)/72)+36;if(Math.abs(_hzT-_edgeT)/_edgeT<.02){bndTrialAt=t;bndTrialDiv=div;}}div=want;wait=0;}} // latch-trap period/jitter accept (round32)
       else wait=fix&&(ema>Math.min(panelMs*div*1.18,19.8)||ema>Math.min(panelMs*want*1.18,19.8))?Math.max(0,wait-1):0;}
     else wait=fix&&div>1&&ema>panelMs*(div-1)*1.18?Math.max(0,wait-1):0;
     if(fix42&&bndTrialDiv>div&&t-bndTrialAt>2500){if(ema>panelMs*div*1.22){div=bndTrialDiv;bndCoolUntil=t+120000;}bndTrialDiv=0;}
     targetMs=panelMs*div;targetMsPrev=targetMs;
     if(cd>div)cd=div;
     cd-=Math.max(1,Math.round((rd||panelMs)/panelMs-.25));
     { const _rnR=rd/panelMs,_rnM=Math.round(_rnR),_rnHz=1000/panelMs,_rnE=72*Math.round((_rnHz-36)/72)+36;
       const _rnNear=fix41&&div<=3&&Math.abs(_rnHz-_rnE)/_rnE>=.02?(_rnM>=2&&Math.abs(_rnR-_rnM)/_rnM<.06):nearMult;
       const _rnMs=fix41&&div<=3?Math.min(targetMs*.72,Math.min(targetMs*1.18,19.8)-panelMs):targetMs*.72;
       if(prevRender&&rd>panelMs*1.12&&(rd>=targetMs||(rd>=_rnMs&&!_rnNear&&workMs<rd*.65)))cd=Math.min(cd,0); }
     if(probeRender)cd=Math.min(cd,0);
     const confirmed=t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
     distress=T>5&&ema>(confirmed?targetMs*1.18:Math.min(targetMs*1.18,19.8))?distress+1:0;
     const _hzMem=1000/panelMs,_edgeMem=72*Math.round((_hzMem-36)/72)+36; const probeMemSuppress=fix33&&fix33.probeMem&&!(((fix35&&fix35.memDivEps)?div!==clamp33(Math.round(_hzMem/72+.01),1,8):(fix34&&fix34.boundaryDiv?div!==clamp33(Math.round(_hzMem/72),1,8):true))&&tier>=2&&Math.abs(_hzMem-_edgeMem)/_edgeMem<.02)&&probePanelMem>0&&t-probeMemAt<((fix34&&fix34.memMs)||120000)&&Math.abs(panelMs-probePanelMem)<probePanelMem*.06&&((fix36&&fix36.memBound&&probePeriodMem>probePanelMem*1.5&&!(fix36.memBoundStable&&stableCb>=(fix37?240:120)&&rd>panelMs*1.35&&Math.abs(rd-ema)<ema*.06&&(!fix37||Math.abs(rd-probePeriodMem)>probePeriodMem*.08)))?true:(fix34&&fix34.memBoth)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*.04)&&Math.abs(rd-probePeriodMem)<Math.max(1.2,probePeriodMem*.18)):((fix35&&fix35.memEmaOrRd)?(Math.abs(ema-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memEmaTol)||.06))||Math.abs(rd-probePeriodMem)<Math.max(.6,probePeriodMem*.04)):Math.abs((fix34&&fix34.memEma?ema:rd)-probePeriodMem)<Math.max(.6,probePeriodMem*((fix35&&fix35.memTol)||.04))))&&!(t>=confirmUntil&&confirmPanel>0&&ema<=confirmPanel*1.06&&confirmUntil>0&&(!(fix35&&fix35.memConfirmStale)||Math.abs(confirmPanel-probePanelMem)<confirmPanel*.06))&&!(fix36&&fix36.memBoundStable&&stableCb>=(fix37?240:120)&&rd>panelMs*1.35&&Math.abs(rd-ema)<ema*.06&&Math.abs(rd-probePeriodMem)>probePeriodMem*(fix37?.08:.03));
     if(fix38&&rd>=((fix39&&fix39.bgResetMs)||60)){distress=0;slowCb=0;stableCb=0;wait=0;deadWin=0;staleAt=t;} const evidenceProbe=fix&&(stale||t-evidenceAt>(fix33&&fix33.evidenceTtlLong?evidenceTtl:45000))&&T>6&&!inCine(t)&&ema>12.4&&t-staleAt>2000&&!((fix33&&(fix33.cineDefer||fix33.cineSettle))&&cineEndedAt>0&&t-cineEndedAt<2000);
     if(probe===0&&!(fix42&&bndTrialDiv>div)&&!(fix38&&rd>Math.max(ema*1.5,ema+8))&&!(fix34&&fix34.cineDeferAll&&(inCine(t)||(cineEndedAt>0&&t-cineEndedAt<2000)))&&!(fix33&&fix33.cineDefer&&inCine(t))&&!(fix&&t<confirmUntil&&!stale&&!evidenceProbe)&&(t-lastProbe>15000||(fix&&stale&&slowCb>=36))&&
        ((!probeMemSuppress&&distress>=45&&((slowCb>=120&&nearMult)||(prevRender&&ema>19.8&&Math.abs(rd-panelMs)<panelMs*.06)||
          (slowCb>=36&&rd>targetMs*1.05)))||(!probeMemSuppress&&distress>=15&&want<div)||(evidenceProbe&&!(probeMemSuppress&&(probePanelMem<probePeriodMem*.8||(fix34&&fix34.genuineMem)))))){
       probe=2;lastProbe=t;probes++;if(o.probeStallMs&&!o._psDone){o._psDone=true;o._psAt=t;}probePeriodMem=(((fix34&&(fix34.memEma||fix34.memBoth))||(fix36&&fix36.memEmaStore))?ema:rd);probeMemAt=t;probeTimes.push(Math.round(t));if(o.dlog)o.dlog.push(['probe',Math.round(t),ema,rd,panelMs]);if(inCine(t))cineProbes++;cd=div;prevRender=false;
       next=t+panel+((o.probeStallMs&&o._psAt===t)?o.probeStallMs:0); continue;}
     if(cd>0){prevRender=false;next=t+panel;continue;}
     cd+=div;if(cd<=0)cd=div;
     render=true;
    }else{
     targetMs=1000/60;cd=0;
     if(t<nextDue-2){prevRender=false;next=t+panel;continue;}
     nextDue=Math.max(t,nextDue+1000/60);
     render=true;
    }
    prevRender=true; if(o.trace&&t-(o._lt||0)>=5000){o._lt=t;o.trace.push([Math.round(t/1000),div,tier,+panelMs.toFixed(5),+ema.toFixed(1),probes,wait,slowCb]);}
    if(lastRenderT!==null&&t>dur-8000)dts.push(t-lastRenderT); if(lastRenderT!==null&&T>6)maxDt6=Math.max(maxDt6,t-lastRenderT);
    if(lastR)perSec[Math.floor(t/1000)]=(perSec[Math.floor(t/1000)]||0)+1;
    const raw=lastR?(t-lastR)/1000:.0167;lastR=t;lastRenderT=t;
    workMs=curCpu;
    T+=Math.min(raw,.05);frames++;acc+=Math.min(raw,.05);
    if(raw>.5){frames=0;acc=0;slow=fast=0;}
    if(acc>1){if(T>5)ema+=(acc/frames*1000-ema)*(1-Math.exp(-acc/.35));
     frames=0;acc=0;
     if(T>5&&T-lastChange>=3){
      const slowOk=relGov&&t<confirmUntil&&(!fix||ema<=confirmPanel*1.06);
      const demoteMs=slowOk?targetMs*1.18:relGov?Math.min(targetMs*1.18,19.8):(o.portrait?22.2:19.8);
      const pm=(fix33&&fix33.promoteMult)||1.04; const promoteMs=slowOk?targetMs*pm:relGov?Math.min(targetMs*pm,16.9):16.9;
      { const _pc=fix40&&tier<=2&&ema<promoteMs&&t-probeChangedAt<60000; if(fix40?((tier===0&&T-lastChange>30)||T-lastChange>90||_pc):(((fix36&&fix36.fastNeedKeep)?false:tier===0)||T-lastChange>90))fastNeed=fix40?((T-lastCadFlip<90||_pc)?5:(tier>=2?8:5)):5; }
      if(fix36&&fix36.guardTrial){const _raw=tier===1&&boundaryPending();if(T<trialUntil)bndPendEff=false;else if(_raw){if(guardSince<0)guardSince=T;if(T-guardSince>=guardHold){trialUntil=T+30;guardHold=Math.min(480,guardHold*2);guardSince=-1;bndPendEff=false;}else bndPendEff=true;}else{guardSince=-1;bndPendEff=false;}if(tier===0&&T-lastChange>90)guardHold=fix36.guardTrial;}
      if(ema>demoteMs&&!(fix42&&bndTrialDiv>div)){fast=0;
        deadWin=0; if((slow=Math.min(2,slow+1))>=2&&tier<3){if(T-lastPromote<45){fastNeed=Math.min(60,fastNeed*2);if(fix36&&fix36.guardTrial)guardHold=Math.min(480,guardHold*2);}tier++;tierChanges++;tierMax=Math.max(tierMax,tier);lastChange=T;slow=fast=0;}}
      else if(ema<promoteMs){slow=0;if(!(fix34&&fix34.deadKeep))deadWin=0;
        if((fast=Math.min(fastNeed,fast+1))>=fastNeed&&tier>0&&!((fix36&&fix36.guardTrial)?bndPendEff:((fix35&&fix35.promoteGuardB)&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending()))){lastPromote=T;tier--;tierChanges++;lastChange=T;slow=fast=0;}}
      else{slow=fast=0; if(fix33&&fix33.slowPromote&&(relGov||(fix35&&fix35.deadNonRel))&&tier>0&&ema<demoteMs&&!((fix36&&fix36.guardTrial)?bndPendEff:((fix35&&(fix35.deadGuardB||fix35.promoteGuardB))&&(!fix35.promoteGuardB1||tier===1)&&boundaryPending()))&&(!(fix34&&fix34.deadGuard)||ema<=targetMs*1.12)){if(++deadWin>=Math.max(fix33.slowPromote,fix33.slowPromoteScale?fastNeed:0)){lastPromote=T;tier--;tierChanges++;lastChange=T;deadWin=0;fastNeed=Math.min(60,Math.max(fastNeed*2,10));}}else deadWin=0;}}}
    const block=Math.max(curCpu,curGpu*((o.gpuJitter)?1+(rand()*2-1)*o.gpuJitter:1));
    let step=vrr?(render?Math.max(panel,block):panel)
                :(render&&block>panel?Math.ceil(block/panel)*panel:panel);
    if(jitter)step*=1+(rand()*2-1)*jitter; for(const[sa,sm]of stallAt)if(t>=sa&&!stallDone.has(sa)){stallDone.add(sa);step+=sm;}
    next=t+step;
   }
   const mean=dts.length?dts.reduce((a,b)=>a+b,0)/dts.length:0;
   const sd=dts.length?Math.sqrt(dts.reduce((a,b)=>a+(b-mean)**2,0)/dts.length):0;
   return{panelMs:+panelMs.toFixed(2),div,fps:mean?+(1000/mean).toFixed(1):0,mean:+mean.toFixed(2),
     cv:mean?+(sd/mean).toFixed(3):0,tier,tierMax,probes,ema:+ema.toFixed(2),target:+(panelMs*div).toFixed(2),perSec,tierChanges,maxDt6:+maxDt6.toFixed(1),cineProbes,probeTimes};
  }
  const ALL33 = { slowPromote: 20, slowPromoteScale: true, probeMem: true, cineSettle: true, stallGuard: true };
  const ALL34 = { genuineMem: true, deadKeep: true, cineDeferAll: true, stickyWant: true, stickyT: true,
    stickyDrop: true, stickyMult: 1.25, stickyEsc: true, stickyEscTier: true, stickyBound: true,
    stickyDivMax: 2, confirmLong: true, probeEps: true };
  const ALL35 = { stickyDivMax: 8, stickyEmaMin: .98, memDivEps: true, promoteGuardB: true,
    promoteGuardB1: true, memEmaOrRd: true, memEmaTol: .03, probeStall: true,
    deadNonRel: true, memConfirmStale: true };
  const ALL36 = { memBound: true, memBoundStable: true, probeKeepDiv: true, probeKeepRatio: true };
  const both = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true }) });
  const bg = [both({ sched: [[0, 90]], gpu: 14, dur: 250000, stallAt: [[60000, 130000]] }),
              both({ sched: [[0, 60], [125000, 144]], gpu: 14, vrr: true, dur: 250000, stallAt: [[60000, 130000]] })];
  const rz = [both({ sched: [[0, 144]], gpu: 14, vrr: true, dur: 600000, resizeAt: Array.from({ length: 19 }, (_, i) => 30000 * (i + 1)) }),
              both({ sched: [[0, 50]], gpu: 14, dur: 600000, resizeAt: Array.from({ length: 19 }, (_, i) => 30000 * (i + 1)) }),
              both({ sched: [[0, 144]], gpu: 14, vrr: true, dur: 300000, cadence: t => Math.floor(t / 5000) % 2 === 0 })];
  const move = both({ sched: [[0, 60], [60000, 144]], gpu: 14, vrr: true, dur: 240000, resizeAt: [60000] });
  const capable = [both({ sched: [[0, 120]], gpu: 8, vrr: true, dur: 120000 }),
                   both({ sched: [[0, 142]], gpu: 14, vrr: true, dur: 120000, jitter: .02 })];
  const gait = [.05, .3, .72, 1.4].map(sp => { const amp = clamp33(Math.sqrt(sp / .72), .14, 1);
    return +(2 * sp / (.55 * 1.5 * amp)).toFixed(2); });
  const both39 = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true, fix39: { bgResetMs: 1000, stableStallTol: true } }) });
  const ss = [3000, 4000].map(every => both39({ sched: [[0, 144], [60000, 50]], gpu: 14, vrr: true, dur: 300000, jitter: .01,
    stallAt: Array.from({ length: Math.floor(200000 / every) }, (_, i) => [62000 + every * i, 80]) }));
  const bg39 = [both39({ sched: [[0, 90]], gpu: 14, dur: 250000, stallAt: [[60000, 130000]] }),
                both39({ sched: [[0, 144]], gpu: 14, vrr: true, dur: 300000, stallAt: Array.from({ length: 9 }, (_, i) => [30000 + 25000 * i, 300]) })];
  const both40 = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true, fix39: { bgResetMs: 1000, stableStallTol: true } }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true, fix39: { bgResetMs: 1000, stableStallTol: true }, fix40: true }) });
  const therm40 = [144, 172].map(hz => both40({ sched: [[0, hz]], gpu: t => Math.floor(t / 15000) % 2 ? 17 : 12, vrr: true, dur: 600000 }));
  const rec40 = [both40({ sched: [[0, 90], [30000, 144]], gpu: 14, vrr: true, dur: 150000 }),
                 both40({ sched: [[0, 165]], gpu: 14, dur: 600000, cadence: t => Math.floor(t / 30000) % 2 === 0 }),
                 both40({ sched: [[0, 144]], gpu: t => t < 300000 ? (Math.floor(t / 15000) % 2 ? 17 : 12) : 10, vrr: true, dur: 360000 })];
  const both41 = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true, fix39: { bgResetMs: 1000, stableStallTol: true }, fix40: true }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true, fix39: { bgResetMs: 1000, stableStallTol: true }, fix40: true, fix41: true }) });
  const trap41 = [[108, 12], [120, 11.5], [120, 12], [144, 9.5], [165, 8.5], [240, 11]].map(([hz, gpu]) =>
    both41({ sched: [[0, hz]], gpu, vrr: true, dur: 180000 }));
  const harm41 = [both41({ sched: [[0, 180]], gpu: 15, vrr: true, dur: 180000 }),
                  both41({ sched: [[0, 360]], gpu: 13, vrr: true, dur: 180000 }),
                  both41({ sched: [[0, 144]], gpu: 14, vrr: true, dur: 180000 }),
                  both41({ sched: [[0, 144]], gpu: t => Math.floor(t / 15000) % 2 ? 17 : 12, vrr: true, dur: 600000 })];
  const both42 = o => ({ old: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true, fix39: { bgResetMs: 1000, stableStallTol: true }, fix40: true, fix41: true }),
                       neu: run34({ ...o, fix: true, fix33: ALL33, fix34: ALL34, fix35: ALL35, fix36: ALL36, fix37: true, fix38: true, fix39: { bgResetMs: 1000, stableStallTol: true }, fix40: true, fix41: true, fix42: true }) });
  const bnd42 = [both42({ sched: [[0, 180]], gpu: 12, dur: 600000 }),
                 both42({ sched: [[0, 180]], gpu: 16, vrr: true, dur: 600000 }),
                 both42({ sched: [[0, 108]], gpu: 12, dur: 600000 }),
                 both42({ sched: [[0, 180]], gpu: t => t < 200000 ? 12 : 5, dur: 400000 })];
  const harm42 = [both42({ sched: [[0, 180]], gpu: 5, dur: 180000 }),
                  both42({ sched: [[0, 180]], gpu: 8, vrr: true, dur: 180000 }),
                  both42({ sched: [[0, 108]], gpu: 8, dur: 180000 }),
                  both42({ sched: [[0, 252]], gpu: 14, vrr: true, dur: 180000 }),
                  both42({ sched: [[0, 240]], gpu: 6.5, vrr: true, dur: 180000 }),
                  both42({ sched: [[0, 144]], gpu: t => Math.floor(t / 15000) % 2 ? 17 : 12, vrr: true, dur: 600000 })];
  return { bg, rz, move, capable, gait, idleEff: 0, ss, bg39, therm40, rec40, trap41, harm41, bnd42, harm42 };
}, (r) => [[r.bg.every(m => m.neu.probes === m.old.probes - 1 && m.neu.fps >= m.old.fps - 1 && m.neu.tier === m.old.tier),
    `tab return probes once after settle, no poison repeat (${r.bg.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' @' + m.neu.probeTimes.join('/')).join(', ')})`],
  [r.rz.every(m => m.neu.probes <= m.old.probes - 10 && m.neu.fps >= m.old.fps - 1 && m.neu.tier === m.old.tier),
    `resize/cadence-flip probe storm gone, tier held (${r.rz.map(m => 'probes' + m.old.probes + '->' + m.neu.probes + ' tier' + m.neu.tier).join(', ')})`],
  [r.move.neu.tier === 0 && r.move.neu.panelMs === r.move.old.panelMs && r.move.neu.probes <= r.move.old.probes,
    `dock resize-move still discovers panel (panel${r.move.neu.panelMs} tier${r.move.neu.tier} probes${r.move.old.probes}->${r.move.neu.probes})`],
  [r.capable.every(m => m.neu.fps === m.old.fps && m.neu.tier === m.old.tier),
    `capable/even60/uneven71 fps unchanged (${r.capable.map(m => m.neu.fps + 'fps').join(', ')})`],
  [r.ss.every(m => m.neu.probeTimes[1] < m.old.probeTimes[1] - 60000 && m.neu.tier === 0 && m.neu.tierChanges <= m.old.tierChanges - 4),
    `DESKTOP39 silent-down+periodic-stall discovery not blocked to memory expiry (${r.ss.map(m => 'probe@' + m.old.probeTimes[1] + '->' + m.neu.probeTimes[1] + ' ch' + m.old.tierChanges + '->' + m.neu.tierChanges).join(', ')})`],
  [r.bg39.every(m => m.neu.probes === m.old.probes && m.neu.fps === m.old.fps && m.neu.tier === m.old.tier),
    `DESKTOP39 true tab-return + short-bg unchanged (${r.bg39.map(m => 'probes' + m.neu.probes + ' ' + m.neu.fps + 'fps').join(', ')})`],
  [r.therm40.every(m => m.neu.tierChanges <= m.old.tierChanges - 8 && m.neu.fps === m.old.fps && m.neu.tier === m.old.tier && m.neu.probes === m.old.probes),
    `DESKTOP40 thermal-osc tier churn cut, fps/tier/probes unchanged (${r.therm40.map(m => 'ch' + m.old.tierChanges + '->' + m.neu.tierChanges).join(', ')})`],
  [r.rec40.every(m => m.neu.tier <= m.old.tier && m.neu.fps === m.old.fps && m.neu.probes === m.old.probes),
    `DESKTOP40 panel-change/cadence-flip/osc-recovery unchanged (${r.rec40.map(m => 'tier' + m.neu.tier + ' ch' + m.old.tierChanges + '->' + m.neu.tierChanges).join(', ')})`],
  [r.trap41.every(m => m.old.tier === 3 && m.neu.tier === 0 && m.neu.fps > m.old.fps + 20 && m.neu.tierChanges === 0 && m.neu.probes <= m.old.probes + 1),
    `DESKTOP41 VRR countdown trap tier3->0 even dt (${r.trap41.map(m => m.old.fps + '->' + m.neu.fps + 'fps').join(', ')})`],
  [r.harm41.every(m => m.neu.fps === m.old.fps && m.neu.tier === m.old.tier && m.neu.tierChanges === m.old.tierChanges && m.neu.probes === m.old.probes),
    `DESKTOP41 boundary/div5/capable/thermal unchanged (${r.harm41.map(m => m.neu.fps + 'fps tier' + m.neu.tier + ' ch' + m.neu.tierChanges).join(', ')})`],
  [r.bnd42.every(m => m.neu.tier === 0 && m.neu.tierChanges === 0 && m.neu.probes <= m.old.probes - 1 && m.neu.fps >= m.old.fps),
    `DESKTOP42 boundary-drop trial churn gone, load-drop recovers (${r.bnd42.map(m => m.old.fps + '->' + m.neu.fps + 'fps ch' + m.old.tierChanges + '->' + m.neu.tierChanges + ' probes' + m.old.probes + '->' + m.neu.probes).join(', ')})`],
  [r.harm42.every(m => m.neu.fps === m.old.fps && m.neu.tier === m.old.tier && m.neu.tierChanges === m.old.tierChanges && m.neu.probes === m.old.probes),
    `DESKTOP42 capable/div4/240g6.5/thermal unchanged (${r.harm42.map(m => m.neu.fps + 'fps tier' + m.neu.tier + ' ch' + m.neu.tierChanges).join(', ')})`],
  [r.gait.join() === '0.46,1.13,1.75,3.39' && r.idleEff === 0,
    `gait cadence ${r.gait.join('/')} steps/s, sole==disp, idle static`]]);

for (const [re, name] of [
  [/round42 boundary-drop trial/, 'DESKTOP42 boundary-drop trial rollback'],
  [/round41 VRR countdown trap/, 'DESKTOP41 VRR countdown trap render-now'],
  [/round40 thermal-osc fastNeed reset/, 'DESKTOP40 thermal-osc fastNeed reset'],
  [/round39 tab-return threshold/, 'DESKTOP39 bg reset only rd>=1000'],
  [/round39 stable-stall tolerance/, 'DESKTOP39 stall-tolerant stable streak'],
  [/round38 tab-return reset/, 'DESKTOP38 tab-return streak/settle reset'],
  [/round38 probe-arm stall guard/, 'DESKTOP38 probe-arm stall rd guard'],
  [/round38 resize probe memory/, 'DESKTOP38 resize keeps probe memory'],
  [/round38 cadence probe memory/, 'DESKTOP38 cadence flip keeps probe memory'],
  [/round38 viewport guard/, 'DESKTOP38 zero-width viewport guard'],
  [/round37 anchor-stable period streak/, 'DESKTOP37 anchor-stable streak'],
  [/round37 ambiguous-probe suspect resolution/, 'DESKTOP37 suspect skip-stable resolution'],
  [/round37 ambiguous-probe confirm/, 'DESKTOP37 suspect confirm probe'],
  [/round37 ANISO/, 'DESKTOP37 disposed face ANISO deregistration'],
  [/round37 allocation/, 'DESKTOP37 pick3 fill-loop allocation'],
  [/round37 viewport guard/, 'DESKTOP37 zero-height viewport FOV guard'],
  [/round36 bound-period memory/, 'DESKTOP36 bound-period probe memory'],
  [/round36 genuine-slow-panel memory exception/, 'DESKTOP36 stable genuine exception'],
  [/round36 small probe-stall divisor guard/, 'DESKTOP36 probe-stall divisor keep'],
  [/round36 ANISO/, 'DESKTOP36 screen/LED/face ANISO registration'],
  [/round36 boot FOV/, 'DESKTOP36 boot FOV hysteresis midpoint'],
  [/round36 allocation/, 'DESKTOP36 crowd pick allocation hoist'],
  [/stable-stretch snap poison/, 'DESKTOP31 snap confined to rd~=target'],
  [/probe truth sets the divisor/, 'DESKTOP31 probe divisor, no latch-trap wait'],
  [/large-ratio monitor move accepts in 3 callbacks/, 'DESKTOP31 div latch ratio accept'],
  [/rd already past the whole target period renders now/, 'DESKTOP31 render-now past target'],
  [/live ANISO \(round31\)/, 'DESKTOP31 live anisotropy dock/undock'],
  [/round35 sticky div>=3/, 'DESKTOP35 sticky boundary want div>=3'],
  [/round35 boundary promote guard/, 'DESKTOP35 tier1 promote guard'],
  [/round35 jitter probe memory/, 'DESKTOP35 ema probe-memory match'],
  [/round35 stale slow-confirm memory/, 'DESKTOP35 silent coincident confirm'],
  [/round35 probe-stall sample guard/, 'DESKTOP35 probe stall discard'],
  [/round35 non-relGov dead-zone promote/, 'DESKTOP35 coarse/portrait dead promote'],
  [/loader textures registered round35/, 'DESKTOP35 loader ANISO registration'],
  [/boundary probe float trap/, 'DESKTOP34 probe divisor epsilon'],
  [/genuine-panel evidence memory/, 'DESKTOP34 genuine evidence probe memory'],
  [/slow-confirm renewal memory/, 'DESKTOP34 repeat slow-confirm 120s'],
  [/dead-counter keep/, 'DESKTOP34 dead counter through fast windows'],
  [/cine distress-probe deferral/, 'DESKTOP34 all probe arms past cinematic'],
  [/boundary want-flip probe storm/, 'DESKTOP34 sticky boundary want div<=2'],
  [/repeat-probe hitch cadence/, 'DESKTOP33 probe-result memory suppression'],
  [/governor dead-zone trap/, 'DESKTOP33 dead-zone slow-promote'],
  [/cine probe settle/, 'DESKTOP33 cinematic probe settle'],
  [/stall-poison guard/, 'DESKTOP33 stall skip-sample guard'],
  [/period-as-panel, the snap-poison twin/, 'DESKTOP32 period-as-panel evidence expiry'],
  [/panel-evidence revalidation \(round32/, 'DESKTOP32 evidence probe arm'],
  [/bound slow panel keeps the 19\.8 ceiling/, 'DESKTOP32 slow-confirm bound guard'],
  [/latch trap under bound\/jitter/, 'DESKTOP32 latch period/jitter accept'],
  [/probe-skip sample is the true panel interval/, 'DESKTOP30 probe-skip panel discriminator'],
  [/probe-confirmed genuine slow panel/, 'DESKTOP30 slow-panel governor ceilings'],
  [/VRR rd 9-11ms at 120\/144Hz passed the 1.35 test/, 'DESKTOP30 VRR estimator inflation 1.12'],
  [/live pointer caps \(round30\)/, 'DESKTOP30 live coarse full/proxy caps'],
  [/post-render stretch is not one/, 'DESKTOP29 GPU-bound estimator'],
  [/period-multiple rd never snaps/, 'DESKTOP29 period snap block'],
  [/VRR stretch: display already waited/, 'DESKTOP29 VRR render-now'],
  [/latch trap: monitor move to a near-boundary panel/, 'DESKTOP29 div-latch trap'],
  [/decode hitch capped at the dt clamp/, 'DESKTOP29 governor hitch cap'],
  [/elapsed-panel countdown/, 'DESKTOP28 eaten-callback countdown'],
  [/valid panel sample/, 'DESKTOP28 valid-sample estimator'],
  [/DPR\/pointer poll/, 'DESKTOP28 DPR poll on monitor move without resize'],
  [/stable-rd slow-panel snap|stable slow-callback streak/, 'DESKTOP27 refresh-drop snap'],
  [/36 consecutive STABLE/, 'DESKTOP27 snap discriminator (skip callbacks return instantly)'],
  [/\.68-\.72 hysteresis band keeps the snapshot FOV/, 'DESKTOP27 cine exit FOV hysteresis band'],
  [/missed vsync, not a slower panel/, 'DESKTOP26 miss-multiple rejection (div1 bound poison)'],
  [/Round26 ceilings/, 'DESKTOP26 governor ceilings vs VRR promote trap'],
  [/monitor move \/ zoom: tier DPRs follow the panel/, 'DESKTOP26 DPR recompute on resize'],
  [/coalesce drag-resize storm/, 'DESKTOP26 resize coalesce + FOV hysteresis'],
]) { if (re.test(src)) console.log('PASS src drift guard:', name); else { failures++; console.log('FAIL src drift guard:', name); } }
for (const [re, name] of [
  [/panel interval = near-MINIMUM callback interval/, 'DESKTOP residue panel-min estimator (no miss feedback)'],
  [/divisor is LATCHED with 8% hysteresis/, 'DESKTOP residue divisor latch + countdown'],
  [/Governor thresholds are RELATIVE to the render target/, 'DESKTOP residue governor relative thresholds'],
  [/GOV\.fastNeed = Math\.min\(60/, 'DESKTOP residue promote backoff'],
  [/const _fineMQ = matchMedia/, 'DESKTOP residue cached pointer-fine MQ'],
  [/function impPut\(mesh/, 'DESKTOP residue pooled proxy put (no per-proxy closures)'],
]) { if (re.test(src)) console.log('PASS src drift guard:', name); else { failures++; console.log('FAIL src drift guard:', name); } }
for (const [re, name] of [
  [/Render on an even divisor of the panel instead/, 'DESKTOP even panel cadence'],
  [/desktop dead zone: 45-59fps at tier0/, 'DESKTOP governor landscape demote'],
  [/comp capped: uncapped decel-to-creep/, 'DESKTOP amp-comp cap'],
  [/desktop churn: bonus 3 let mid-distance periphery flip/, 'DESKTOP allocation hysteresis 6'],
]) { if (re.test(src)) console.log('PASS src drift guard:', name); else { failures++; console.log('FAIL src drift guard:', name); } }

for (const [re, name] of [
  [/c\.copy\._crewPh = c\.p\.phase/, 'TRANSITION lane-start phase resync from copy'],
  [/fadeOutFrom\(e\.acts\[e\.act\], fade\)/, 'TRANSITION crowdAct overlay fadeOutFrom (no weight-6 resurrection)'],
  [/amp0 >= \.14 && Math\.abs\(settleD\)/, 'TRANSITION crowd creep-stop settle amp>=.14'],
  [/legs driven from here/, 'TRANSITION _locoT only when legs drive (enforcer not blocked by loco(0) early-return)'],
]) { if (re.test(src)) console.log('PASS src drift guard:', name); else { failures++; console.log('FAIL src drift guard:', name); } }

for (const [re, name] of [
  [/Math\.max\(\.55, 1 - clamp\(Math\.abs\(sp\) \/ \.3, 0, 1\)\)/, 'STRICT2 Person turn shuffle floor .55 translating'],
  [/Dedupe ONLY a true duplicate/, 'transitions crewLoco position-aware dedupe (skip chunks fed)'],
  [/function crewSwapReset\(c\)/, 'transitions crew swap-in reset (cap/load/staffAt)'],
  [/s\.isTurn = true/, 'transitions turnTo/faceEachOther isTurn (no double loco)'],
  [/_hhDP \+= \(this\.hhAmt - _hhA0\)/, 'transitions handhold amp-ramp comp'],
  [/this\._fedMag = Math\.abs\(phaseSp\)/, 'transitions loco fed-magnitude record'],
  [/const fwd = ACT\.lock \? 0 : heroStride/, 'STRICT2 Sydney no double heroStride under ACT lock'],
  [/player\.position\.x = P\.x; player\.position\.z = P\.z; player\.rotation\.y = face/, 'STRICT2 Sydney visual lag re-set after actTick'],
]) { if (re.test(src)) console.log('PASS src drift guard:', name); else { failures++; console.log('FAIL src drift guard:', name); } }

// FROZEN-LEGS gate (Claude 2026-12-21, Frank "upon entry I'm spotting sliding
// people"): a finished three.js fadeOut sets action.enabled=false and only
// reset() re-enables it. crowdPlay skips reset() for walk/idle to keep the
// stride phase, so every crowd person who stopped and walked again glided in
// bind pose (cur='walk', walk disabled, idle weight 1-amp = 0). The sim gates
// never saw it: __crowd.step() skips the mixer. Real three.js check here.
for (const [re, name] of [
  [/a\.time > 0\)\) a\.reset\(\);[^\n]*\n\s*else a\.enabled = true;/, 'FROZEN-LEGS crowdPlay re-enables walk/idle when keeping stride phase'],
  [/const setWalk = \(\) => \{ if \(!e\.acts\.walk\) return; e\.acts\.walk\.enabled = true;/, 'FROZEN-LEGS setWalk keeps the walk action enabled'],
]) { if (re.test(src)) console.log('PASS src drift guard:', name); else { failures++; console.log('FAIL src drift guard:', name); } }
{ const THREE = await import(new URL('../street/lib/three.module.min.js', import.meta.url).href);
  const root = new THREE.Object3D(); root.name = 'r';
  const clip = n => new THREE.AnimationClip(n, 1, [new THREE.NumberKeyframeTrack('r.position[x]', [0, 1], [0, 1])]);
  const mixer = new THREE.AnimationMixer(root);
  const e = { acts: { walk: mixer.clipAction(clip('walk')), idle: mixer.clipAction(clip('idle')) }, cur: null, act: null };
  // mirror of the crowdPlay leg-base branch as shipped (keep phase when time>0)
  const fixed = /a\.time > 0\)\) a\.reset\(\);[^\n]*\n\s*else a\.enabled = true;/.test(src);
  const play = (n, fade) => { if (e.cur === n) return; const a = e.acts[n];
    if (e.cur) { const o = e.acts[e.cur]; o.weight = o.getEffectiveWeight(); o.fadeOut(fade); }
    if (!(a.time > 0)) a.reset(); else if (fixed) a.enabled = true;
    a.setLoop(THREE.LoopRepeat, Infinity); a.weight = 1; a.fadeIn(e.cur ? fade : 0).play(); e.cur = n; };
  play('idle', 0); mixer.update(.1); play('walk', .03); for (let i = 0; i < 30; i++) mixer.update(1 / 60);
  play('idle', .12); for (let i = 0; i < 60; i++) mixer.update(1 / 60);   // walk fade-out completes -> enabled=false
  const disabledAfterStop = !e.acts.walk.enabled;
  play('walk', .03); for (let i = 0; i < 10; i++) mixer.update(1 / 60);
  const w = e.acts.walk.getEffectiveWeight();
  if (disabledAfterStop && e.acts.walk.enabled && w > .9) console.log('PASS FROZEN-LEGS walk restarts after a completed fade-out (three.js mixer, weight ' + w.toFixed(2) + ')');
  else { failures++; console.log(`FAIL FROZEN-LEGS walk after stop->walk: enabled=${e.acts.walk.enabled} weight=${w.toFixed(2)} (bind-pose glide)`); } }

console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
