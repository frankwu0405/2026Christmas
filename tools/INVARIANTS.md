# Protected invariants + guardrail workflow

Why: main-street NPC sliding returned after Frank confirmed it solved
(`335c93a`, 2026-12-20). Six parallel inspection branches merging cleanly
(line-level keep-both) is **not** proof of behavioural compatibility.
Frank approved this workflow 2026-12-21. It applies to focused checks
(max 1–2 inspectors) and any future batch. Companion: `INTEGRATION_GATES.md`
(BUILD / generated chain / shipped bodies / Pages hashes — unchanged).

## The rules

1. **One writer per subsystem at a time** (map below). Everyone else is
   report-only in that subsystem: file the finding, do not patch it.
2. **Every branch ships a change manifest** (template below) naming base,
   subsystems, invariants touched, files/functions, behaviour evidence,
   residue. No manifest → integrator does not merge it.
3. **Sequential integration**: merge/rebase ONE branch, run the behaviour
   gates for every invariant it touches (not only text needles), then the
   next. A regression is then attributable to exactly one branch. If a gate
   fails after a merge, stop — do not stack more branches on a red gate.
4. **Author ≠ approver**: the branch author does not approve their own fix.
   An independent verifier (did not author the branch) actively tries to
   break the touched invariants — adversarial cases, not just rerunning the
   author's probe — before the batch is pushed.
5. **Behaviour gates over needles**: `tools/check.py` needles prove code is
   present; they do not prove behaviour. Every invariant below names a
   runnable behaviour gate or harness. A gate failure is a finding: report
   the numbers, never tune thresholds to pass.
6. Smaller focused batches over parallel sweeps (Frank, post-Round-42).

## Protected invariants registry

| ID | Invariant (behaviour) | Evidence / gate | Known solved tip |
|---|---|---|---|
| INV-01 | Position changing ⇒ walk cycle running, sole travel matched to root displacement (no sliding/glide), full + proxy, cruise/creep/turn/avoidance/queue/chat/photo transitions | `node tools/sliding_gate.mjs` (samples the real town, sole/root per scenario) + `node tools/stride_harness.mjs` (formula mirror) | `335c93a` Frank-confirmed 2026-12-20; regressed on main street after — gate is the regression net, sliding is **not** claimed solved until Frank re-checks |
| INV-02 | Standing still ⇒ no marching (static idle legs settle to passing and stop; jitter/projection does not enter stride) | sliding gate static-idle + standing-turn scenarios; stride harness latch scenarios | `335c93a` (state-change dedupe flags) |
| INV-03 | Action clips never freeze legs: holding/eating/waving/etc. layer over the loco base; hands-occupied must not freeze leg cycle while translating | sliding gate action-clip windows; stride harness LAYER_CLIP scenarios; `tools/check.py --exec` needles | Frank diagnosis 2026-12-20 (hands-occupied freezing legs) in `335c93a` |
| INV-04 | State changes clear dedupe/phase/weight: entering/leaving queue, chat, photo, seq, clip, skip/FF leaves no stale dedupe flag, phase, amp or mixer weight that freezes or double-steps legs | sliding gate state-change windows; stride harness TRANSITION scenarios | `335c93a` |
| INV-05 | Proxy↔full swaps preserve gait phase/amp (no foot pop, no split-leg statue, no frozen pose outside crowdLive) | sliding gate swap-continuity scenario; stride harness swap scenarios | slide2/round19–20 swap resyncs |
| INV-06 | Frank hero silhouette lock: idle silhouette unaltered, no shoulder/jacket changes, only black ribbed wrist paint kept; head/hands never decimated | `python3 tools/shipped_gate.py` + close-up contact sheet at phone zoom before delivery; diff review vs `/preview` original | Hero Frank locked 2026-12-16..20 |
| INV-07 | Hand placement / prop contact: palm contact, finger wrap, thumb, no prop floating/intersecting, fork only in an empty eating hand, hands on own/others' bodies correct frame-by-frame at phone close-up | Author FK/probe evidence + independent verifier probe; contact sheet viewed personally. No automated gate yet — manifest must name the probe | Round42 venues `0d23aef`, heroes `0ebb6b6` |
| INV-08 | Frank always pays: every purchase/ticket/bill is charged to Frank, prices in menus (not view-blocking signs) | `tools/check.py --exec` price/pays needles + venue probe in manifest | NT$640 cinema, NT$2,880 Étoile, NT$65 tea, NT$140 combo, NT$10,750 Pochacco |
| INV-09 | Four hands: every held item has an exit (put down / hand to Frank / put back / check out / finish / share / trash); holding never soft-locks unrelated actions; Sydney never stuck holding | Playthrough probe in manifest (state each step, both-full cases); check.py held-item needles | Round39–42 hands batches |
| INV-10 | Persistent prop-grounded interactions: sit stays seated on a real chair, escalator rides with its motion, face the person, take real props and put them back; no teleport staging, no thin-air chairs/doors | Playthrough in the actual spot with actual props/partner, named in manifest | Frank scene-logic standard 2026-12-18 |
| INV-11 | Exact cinematic return: every shot returns camera/couple to the exact pre-shot state (offset 0.0), overlays hidden during, browser gestures cannot navigate/skip past guards | Cinematic numeric probe (peaks/end-offset identical) + overlay/gesture probe in manifest | Round42 cinematic `71a8289`; opener/tower shots Frank-directed |
| INV-12 | Stability: no crash, no vanishing scene, no grey/rainbow silhouettes, no fog on people; distant NPCs are pooled low-detail realistic proxies, pop-in out of sight; pool cap 44 / IMP 72 tiers stream-first | `tools/check.py --exec`; pool-sim probe in manifest; headless load with zero page errors (sliding gate load is one witness) | Round42 world `83d03b6` (MAKEQ teardown) |
| INV-13 | Claude's movies/memories/media untouched by inspection merges: blob-identical before/after, only Frank-approved personal media in the public repo | `git diff <base> <tip> --stat -- street/memories street/assets` must be empty for inspection batches; integrator states it in the merge commit | Every round; verified Round42 `354f822` |

## Subsystem ownership map (monolith: `street/src.html`)

One writer per row at a time. A branch touching two rows needs both owners'
slots (or is split). Shared choke points are integrator-sequenced: only one
branch in a batch may edit a choke point; others rebase after it lands.

| Subsystem | Owns (src.html regions / files) | Invariants |
|---|---|---|
| gait/crowd | `crowdTick` gait loop, `crMove`/avoidance, `impTick` proxy gait, `Person.loco`, `heroStride`, stride phase/amp owners (`_impPh/_impAmp/_wph`), `tools/stride_harness.mjs`, `tools/sliding_gate.mjs` | INV-01..05, 12 |
| hands/heroes | hero pose selectors (`seatedPose*`, `destReachPose`, eat/drink/hold variants), couple beats, held-item state (`ACT.held`), hero GLBs | INV-06, 07, 09 |
| hands/NPC | `CR_POSE`/`DINE_ARM`, proxy pose parity in `impTick`, staff/queue/chat/photo poses, seated legs | INV-03, 07 |
| cinematic | `CINE_CAM`, shot tables, triggers/dwell, overlay hide list, gesture guards | INV-11 |
| venues/cinema | venue seqs/state machines, fork/proc (`forkProc`/`forkState` in `Person.update`), prices/payment, cinema audience, waiter | INV-07, 08, 09, 10 |
| world/state/MP | crowd spawn/pool (`crowdMake`, MAKEQ, cap44/IMP72), crew lifecycle, tour/save state, multiplayer glue/protocol | INV-12, 13 |
| desktop/perf | governor/divisor tiers, DPR/pop caps, frame loop cadence, mixer throttle | INV-01 (cadence), 12 |
| audio | music zones/fades (`zoneMix`), cinema muffle, piano ducking | INV-10 (continuity) |

Shared choke points (sequencing required, in merge order):
`Person.prototype.update` (venues fork + hands + loco enforcer) ·
`crowdTick` (gait + world MAKEQ + pick) · `impTick` (proxy gait + NPC pose
parity) · `frame()` update order + state flags (`__act`, `memLock`,
`tourHold`, skip/FF) · generated files (`street/index.html` = src + HDRI,
multiplayer regen, BUILD) — **integrator only, once, at the end**;
inspector branches are source-only and never bump BUILD.

## Branch change-manifest template

Copy into the branch report (and summarise in the commit message):

```md
## Manifest — <branch> @ <tip> on base <base> (BUILD <build>)
- Subsystems touched: <rows from ownership map; choke points named>
- Invariants touched: <INV-xx list; "none" only if truly docs/tools-only>
- Files/functions: <path + function/region per hunk>
- Behaviour evidence: <gate commands + results with numbers; probe paths;
  contact sheet viewed personally Y/N; phone/desktop surface checked>
- Independent verifier: <who, adversarial cases tried, result>
- Residue / Frank calls: <known flaws left, taste calls, checks owed>
- Media/memories/films: untouched (INV-13) Y/N
```

Integrator rejects or re-sequences when: two branches in the batch write the
same subsystem/choke point; a manifest omits an invariant its diff touches;
evidence is needles-only for a behaviour change; author is the only verifier.

## Round 42 manifests (reconstructed retroactively, 2026-12-21)

All six: base `839bc56` BUILD `20261220br`, source-only, no BUILD/regen,
media untouched. Sequential replay verification: see guardrail evidence
report (branch-by-branch onto `839bc56`, sliding gate + stride + relevant
probe after each).

| Branch | Subsystem(s) | Invariants | Files / functions | Behaviour evidence (author) |
|---|---|---|---|---|
| heroes `0ebb6b6` | hands/heroes | INV-07, 09 (08 reaudit) | `src.html` bakeState eat selector (+2/−2) | FK probe 28/0, empty-L cradle .284/.320 m → eat clip; stride ALL PASS |
| npc `3c9c3ea` | hands/NPC (+impTick choke) | INV-03, 07 | `src.html` impTick proxy pitch/yaw parity, FF rates; `check.py` +9 | probe vectors, pool-sim ALL PASS, stride 310 |
| cinematic `71a8289` | cinematic | INV-11 | `src.html` aux/drop guards (+2); `check.py` +13 | probe42 FAIL→PASS, numeric identical, headless overlays |
| desktop `da580fe` | desktop/perf | INV-01 (cadence), 12 | `src.html` governor boundary trial; `stride_harness.mjs` DESKTOP42 | exact sim sweep 2236 worse0 better32; sim only, not solved |
| venues `0d23aef` | venues/cinema (+Person.update choke) | INV-07, 08, 09 | `src.html` forkProc/forkState empty-R gate; `check.py` +10 | probe 37/45→45/45, stride ALL PASS |
| world `83d03b6` | world/state/MP (+crowdTick choke) | INV-12, 05 | `src.html` MAKEQ teardown/revival, crew preload; `check.py` +5 | sim42 18/0, MP 86/86, stride 310 |

Overlap analysis: all six edit the `street/src.html` monolith and four edit
`tools/check.py` — that is the shared choke point, so keep-both line
preservation (184/184 lines, zero conflicts at `354f822`) proved nothing
about behaviour. No two branches share a hunk, but three sit on gait-adjacent
choke points (npc `impTick`, venues `Person.update`, world `crowdTick`) and
desktop changes frame cadence under all of them — exactly the combination
that can resurrect sliding while every needle stays green. Hence rule 3:
replay sequentially with the sliding gate after each branch (done for
Round 42 in the guardrail evidence report) and rule 5 for every future batch.
