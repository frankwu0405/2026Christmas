# NPC mesh fix — crowd re-budget, neutral idle/walk, procedural re-aim

2026-12-19, branch `npc-mesh-rebudget` off `claude/project-thread-rya4cf`
@ 57263a8. Root cause: crowd slim copies starved arms/body (UniversalBody
900 tris, sleeves 560, of a 42–53k total; head+hands protected at ~34k),
weight smoothing ran on the source and collapse decimation then destroyed
it, and idle/walk clips carried the occupation arm pose, so procedural
cheer/photo/clap/hold compounded from cupped hands.

## What changed

1. **Crowd re-budget** (`tools/build_crowd.py classify()`): UniversalBody
   900→6000, sleeve 560→1800, sleeve hem/cuff 1100→1600, main garment
   1050→2500, trouser leg 720→1500, trouser hips 420→900, apron 850→1400,
   details/hats/shoes raised ~1.5×. Head (25.8k) and hands (8.6k) targets
   unchanged — face/fingers are never the funding source. Shell offsets
   tightened (body shrink −0.0032→−0.0014, garment inflate +0.0014→+0.0010).
   All 16 crowd roles rebuilt, including the four round-13
   restored-to-base roles (businessman, fashionclerk, hipster, student).
2. **Joint-ring decimation protection**: non-rigid meshes decimate with a
   vertex group whose weight is 1−jointness (jointness = weight-blend
   between bones; wrist/neck seam rings pinned), so elbow/shoulder/wrist/
   knee rings survive collapse. Ratio iterates on a restored copy so the
   tri target is still met. Cuffs/hems/straps/shoe shafts keep two-bone
   weights (never rigidified); only hats/props/shoes/glasses/tags rigidify.
3. **Weight smoothing after decimation**: Laplacian smoothing (3 iters,
   λ=0.4, limb-weight > 0.12 mask) on the joined crowd mesh, before top-4 clean and the round-13
   spike subdivision. Head/hand-dominant, prop-bone and face-alpha verts
   untouched. Weight cliffs per crowd model now 37–77 (was 57–449 name-preserving).
4. **Neutral idle/walk** (`tools/neutralize_idle_walk.py`): pianist arm
   tracks (arms hanging, hands (±0.194, 0.384); walk hand travel 0.138)
   transplanted into idle+walk of all 16 crowd roles; wave's non-waving
   arm neutralised too. Occupation clips untouched — occupation pose and
   baked prop now appear only in the occupation state. Exceptions:
   businessman L (briefcase visible in idle/walk/wave, already hanging),
   performer wave L (guitar visible through wave). Camera/flashlight/
   radio/cup/garment are carried at the side between job beats.
   Staff copies (barista, bartender, chef, cinema, giftclerk, vendor,
   waiter) re-packed from the same sources (`gltfpack -cc -kn`, no
   simplification), so staff idle/walk are neutral too. Santa/caroler
   unchanged (no modeled source; stub hands by construction).
5. **Procedural poses re-aimed from neutral** (`CR_POSE` in src.html,
   FK-verified hand targets): cheer hands (±0.15, 0.79) with abduction
   so arms clear the head; photo R hand (−0.15, 0.79) beside the head;
   clap hands (±0.04, 0.54, 0.15); hold hands (±0.06, 0.48, 0.13).
   aimCam/radio/lookdown/chat/reach/order/point/counter/trayArm/foldArm/
   showArm bumped to match the hanging base. The procedural walk-swing
   overlay is removed — walk swing is baked now and the overlay would
   double it. `tools/audit_arms.py PROCS` mirrors the new angles.
6. BUILD bumped `20261219f`→`20261219g`; stale "about 24k triangles"
   crowd comment corrected.

## Performance (phone caps unchanged)

`CR_MAX=14` coarse / governor pop tiers / `MAXCREW=2` untouched — same
number of models drawn, each model heavier:

- Crowd tris per model: 42–53k → 53–66k (+~27%). Worst case at the
  phone cap: 14 × 66k ≈ 0.93M crowd tris vs 14 × 53k ≈ 0.74M before,
  still one draw call per model, and governor tiers 1–3 draw 11/8/6.
- File size: crowd GLBs 0.40–0.62 MB → 0.55–0.82 MB; decode is serial
  (concurrency-1 queue) and per-model, so load cost rises ~25% on crowd
  models only, not on heroes/staff/scene.
- GPU memory per crowd model: ~35–48k verts × (pos+normal+uv+color+
  joints/weights ≈ 56 B) ≈ 2.0–2.7 MB vs ~1.6–2.1 MB before. Only
  models near the player are resident/drawn; the cap bounds the total.
- Justification: the old budget spent ~70–80% of tris on head+hands and
  left a ~100-tri skin tube for a short-sleeve forearm — that was the
  visible "broken arms" at phone zoom. Arms/body/sleeves are where the
  tris were missing; head/hands quality is unchanged.

## Verification

Shipped-file audit (`tools/audit_shipped.py` on gltfpack-unpacked
`street/chars/crowd/*.glb` + staff): spikes per clip/proc, weight cliffs,
arm bind-edge p95, cheer collapse count, idle hand position, walk hand
travel. Close-up sheets per role (front/side/back × idle/walk/wave/
occupation, face + arms + hands crops, cheer/photo/clap/hold strips)
rendered from the shipped files. Numbers and sheet paths are in the
branch commit message / handoff report. Phone check on the merged tip
is still Frank's gate — fps at CR_MAX and arm read at close zoom.

## Round-22 addendum: inside-out sleeves (2026-12-20, branch inspect22-armmesh)

Frank: NPC arm mesh torn "most of them, all the time" -- skin panel down a
navy sleeve, torn white/green patch on a striped shirt, speckled forearms,
idle included. Root cause was NOT weights/decimation (rounds 11-13): the
sleeve shells in 13 of 16 role sources are modelled inside-out (negative
signed volume; only giftclerk/barista/photographer sleeves correct).
crowdMat is FrontSide, so the sleeve outer wall was backface-culled and
the skin arm read as outside its sleeve; build_crowd's normal-offset also
shrank inside-out sleeves into the arm. Fixes:
1. `tools/fix_inside_out.py` flips winding+normals of negative-volume
   shells in `outfits/modeled/frank_*_3d.glb` (sleeves, belts, straps,
   some props; idempotent, heroes untouched).
2. `build_crowd.py underlayer()`: covered UniversalBody / inner-garment
   verts (normal-ray hit on a garment shell within 14mm, parallel normal)
   shrink inward and repaint as fixed dark underlayer, so residual
   pose poke reads as shadow, never skin; plus an apron pass for the
   garment under bib aprons. Sleeve/main-garment offsets raised
   (0.0014->0.0020 / 0.0010->0.0016) now that normals point outward.
3. `build_crowd.py smooth_colors()`: Laplacian vertex-colour smoothing
   (alpha<0.25) kills pattern speckle from pre-decimation colour baking.
4. Staff repack now pre-shrinks covered body verts
   (`tools/shrink_covered_body.py` on a copy, then `gltfpack -cc -kn`);
   staff sleeves also get correct normals from (1).
All 16 crowd + 8 staff (barista/bartender/chef/cinema/giftclerk/vendor/
waiter/pianist) rebuilt; Santa/caroler are single painted meshes, no
sleeve shells. Evidence: ~/workspace/2026christmas-round22/armmesh/
(before/after montages idle/walk/wave, staff sheets). Gates: check.py
--exec 155 pass/4 warn/0 fail; audit_arms spot cliffs 38-60, spikes low.

## Round-23 addendum: arm-mesh residue (2026-12-20, branch inspect23-armmesh)

Round-22 verified in shipped bytes (giftclerk/businessman sleeves cover,
no skin streak), but three residue root causes remained:
1. `fix_inside_out.py` min shell 100 tris missed photographer
   `tee_sleeve_L/R` (96 tris, vol -0.00079, sleeves read as shoulder caps
   with rust forearms), bobavendor apron straps, hipster tote straps,
   student backpack handle. Threshold now 40 tris; idempotent.
2. Crowd offset hierarchy inverted: round-22 raised main (+0.0016) and
   sleeve (+0.0020) but aprons/straps/trim/details stayed +0.0008..0.0012,
   i.e. inside the garment they cover -- cinema gold stripe read as
   broken dashes, apron fronts shredded, cuff/hem buried. Over-layers
   now proud (apron +0.0026, strap/graphic +0.0022, belt/detail +0.0020,
   cuff/hem +0.0024; stripe ring keeps tris at +0.0040 to survive usher
   torso twist); inner shirt/tee -0.0030.
3. Armhole/shoulder-seam pose divergence: waiter sleeve through vest,
   cinema usher sleeve fringe, businessman skin patches in the jacket
   shoulder seam gap. `underlayer()` gained a sleeve pass (sleeve verts
   covered by / within 11mm of a torso shell shadow to 35%, shrink only
   0.6mm -- 3.5mm cliffed cheer spikes, vendor 12->24), proximity seam
   bands for inner garment (shoulder band only, else chest tee greys)
   and UniversalBody shoulder skin, trim/belt/apron shells as coverers
   for the garment under them (piping excluded, it greyed waiter chest),
   coverer min 60 tris (jacket_shoulder cap), repaint dilated ring for
   UB/sleeve only.
Staff: `shrink_covered_body.py` copy now also offsets over-layer shells
outward (apron +1.8mm, strap +2.0mm, piping +2.0mm, vest +1.6mm,
gold_stripe +1.0mm, cuff/hem +1.6mm) before gltfpack; chef/pianist
repack byte-identical (no offset shells). All 16 crowd rebuilt, 8 staff
repacked. Gates: check.py --exec 171 pass/4 warn/0 fail (MP 59/59),
stride ALL PASS, shipped_gate PASS within baseline (28 files; vendor
cheer spikes nondeterministic 12-16 across rebuilds, shipped 14).
Evidence: ~/workspace/2026christmas-round23/armmesh/ (before montages +
per-role sheets, after-full/, after/final-*). Residue: waiter vest hem
fringe + tray-arm shoulder shadow patch, barista red hem zigzag,
bobavendor apron-bottom fringe, businessman briefcase/phone hand read.
Phone check on merged tip still Frank's gate.
