# Integration gates — before anyone says "live"

Why: repeated NPC fixes merged and reached GitHub Pages, but Frank's
phone kept showing the old body (Pages lag ~2 min + `max-age=600` HTML
cache + `BUILD` not bumped across rounds 11–13 + inspectors auditing
source GLBs the phone never draws + `__crowd.step()` skipping the
mixer/stride block). Full audit: integration report, 2026-12-19.
These gates close each hole. **One integrator at a time** owns the
default branch (`claude/project-thread-rya4cf`); freeze pushes while
Frank tests a named tip.

## The sequence (integrator, per batch)

```sh
# 1. BUILD: bump once at integration if any served byte changed.
#    check fails the batch if served files changed without a bump,
#    if BUILD went backwards, or if src/index/multiplayer disagree.
python3 tools/build_gate.py check --base <prev-tip>
python3 tools/build_gate.py bump            # only if check demands it
python3 tools/build_gate.py bump --memories # gift build: +memories/vault ?v=

# 2. Generated chain + registries (existing harness).
python3 tools/check.py --exec

# 3. Shipped-body metrics: audits street/chars/*.glb + crowd/*.glb as
#    served (meshopt decoded with the phone decoder), vs baseline.
python3 tools/shipped_gate.py
#    A fix that improves numbers: regenerate baseline in the same commit.
#    Also regenerate when the PROCS pose definitions themselves change
#    (2026-12-19 neutral-idle re-aim: unchanged santa/caroler/pianist
#    "regressed" on the new cheer abduction probe alone; crowd cliffs
#    83-449 -> 38-77 in the same batch). Note the reason in the commit.
python3 tools/shipped_gate.py --write-baseline

# 4. Stride + mixer simulation (crowd setWalk/throttle, Person.loco).
node tools/stride_harness.mjs

# 4b. Sliding behaviour gate: samples the ACTUAL town headless (root
#     displacement vs leg-phase sole travel, full+proxy, turns, avoidance,
#     queue/chat/photo state changes, swaps, static idle; phone+desktop).
#     Sequential integration + manifests + ownership: tools/INVARIANTS.md.
#     Run after EACH branch merge in a batch, not only at the end.
node tools/sliding_gate.mjs

# 5. Push, then prove Pages serves THIS tip (polls up to 5 min).
python3 tools/served_hashes.py --wait 300 --changed-vs <prev-tip>
```

Only after step 5 exits 0 may the batch be announced, as:
**tip hash + BUILD + served-hash table**. Frank tests
`https://frankwu0405.github.io/2026Christmas/street/?r=<tip>` in a
**new tab** (old tab closed). Any push after the announcement
invalidates the test — re-run step 5, re-announce, retest.

"Pushed", "Pages-served", and "on Frank's phone" are three different
claims. Only the third is "live".

## What each gate covers

| Gate | Tool | Catches |
|---|---|---|
| A hashes | `tools/served_hashes.py` | Pages lag, stale cache key, unpushed tip; all 28 char GLBs at `?v=<BUILD>` + HTML/mp.js/memories |
| A BUILD | `tools/build_gate.py` | served change without monotonic BUILD bump (rounds 11–13 bug); src/index/multiplayer BUILD disagreement |
| B chain | `tools/check.py --exec` | src+HDRI≠index, stale multiplayer regen, clip/asset registries |
| C shipped | `tools/shipped_gate.py` + `tools/audit_arms.py` (meshopt via `tools/meshopt_unpack.mjs`) | arm spikes/cliffs/bind error in the decimated, quantised bytes the phone decodes — full AND slim copies |
| D stride | `tools/stride_harness.mjs` | skate ≥5%, idle-glide >0.045 m/s, marching <0.025 m/s, throttle phase jumps, dt=1/30 & 0.05; drift-guards the src.html formulas it simulates |
| D2 sliding | `tools/sliding_gate.mjs` | behaviour: real-town sole/root ratio per scenario (INV-01..05 in `tools/INVARIANTS.md`); a FAIL is a finding — never tune thresholds to pass |
| E phone | this file | fresh-tab cache-busted URL, named tip, close-up checklist |

## Still manual (not automated here)

- Gate C contact sheets: shipped slim + full GLB rendered at phone
  viewport/DPR, face/shoulder/elbow/hand/inseam close-ups. Metrics
  passing is necessary, not sufficient — a visible flaw is a fix item.
- Roles whose slim file did not change in a batch must be listed with
  the reason (`git diff <prev>..<tip> --stat -- street/chars`).
- `__crowd.step()` skips the mixer/placement loop by design (`crSim`
  early-return after `impTick`); the gait loop (shared `_impPh/_impAmp`
  phase owner) still runs, which is what Gate D2 samples deterministically,
  cross-checked against walk-clip time in its real-time sample.
- CI is NOT committed: the push credential lacks GitHub `workflow`
  scope (push rejected 2026-12-19), so a workflow file would block the
  branch. Until someone with workflow scope adds it, gates are
  integrator-run (sequence above). Intended CI: on PR run
  `build_gate.py check --base <base-sha>`, `check.py --exec`,
  `stride_harness.mjs`, `shipped_gate.py --only crowd/waiter` +
  `--only chars/waiter` (numpy + node 20); served-hash Gate A stays
  manual/dispatch because it only means anything after Pages catches
  up to a pushed tip.
