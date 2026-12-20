# Hero emotes — Frank & Sydney

Reference for wiring the hero emote libraries into Christmas Town areas.
Preview every clip in the outfits page: `outfits/?outfit=frankhands`
(Original+hands) and `outfits/?outfit=herhands` (Her+hands) — the clip
buttons there are built dynamically from the GLB's animation list, so what
you see is exactly what the file contains.

| | Frank | Sydney |
|---|---|---|
| Street file | `street/chars/frank.glb` | `street/chars/sydney.glb` |
| Source file | `outfits/modeled/frank_with_hands.glb` | `outfits/modeled/her_with_hands.glb` |
| Character height | 1.0 unit | 1.0 unit |
| Clips | 24 (4 base + 20 emotes, +10 couple clips) | 22 (4 base + 18 emotes, +10 couple clips) |
| Props | 12 `prop_*` nodes | 11 `prop_*` nodes |

Street files are meshopt copies (`gltfpack -cc -kn -km -ac`); `-kn` keeps
node names, which the prop logic below depends on. Don't rename or delete
`prop_*` nodes when re-exporting.

## Clips

Base clips (both): `idle`, `walk`, `run` (loop these), `wave`, `jump`. `run` is a 0.62 s cycle (lean, bent-elbow arm pump, knee lift, bounce) crafted from the walk keys; in the street it blends in by ground speed (walk ≤ ~1.5 m/s, run ≥ ~2.35 m/s, full stick 3.2 m/s) with stride phase driven by distance travelled, so feet don't skate. Cycle lengths: Sydney walk 0.70 m / run 1.30 m, Frank walk 0.83 m / run 1.53 m.
All emotes are authored as one-shots: play `LoopOnce` with
`clampWhenFinished = true` so the end pose holds (seated, holding the
bouquet, …) until the next clip is triggered.

### Frank emotes (19)

| Clip | Use | Props shown |
|---|---|---|
| `sit` | Sit down, ends seated | `prop_chair` |
| `standup` | Stand back up from seated | `prop_chair` |
| `eat` | Eating, standing, plate in left hand | `prop_plate`, `prop_fork` |
| `drink` | Drinking, standing | `prop_cup` |
| `receive` | Take an item with both hands | `prop_gift` |
| `present` | Offer / give a gift | `prop_gift` |
| `showclothes` | Hold up a hanger with a shirt, present it | `prop_hanger` |
| `clap` | Applause | — |
| `heart` | Heart hands | — |
| `photopose` | Pose for a photo | — |
| `lookaround` | Look around, taking it in | — |
| `point` | Point something out | — |
| `bow` | Polite bow | — |
| `carrybag` | Carry a shopping bag | `prop_bagR` |
| `umbrella` | Hold an umbrella up | `prop_umbrella` |
| `payphone` | Pay by phone at a till | `prop_phone` |
| `carryboth` | Bags in both hands | `prop_bagL`, `prop_bagR` |
| `flowers` | Hold a bouquet | `prop_bouquet` |
| `opendoor` | Open / hold a door | `prop_door` |
| `pullchair` | Pull a chair out for Sydney | `prop_chair` |

### Sydney emotes (18)

| Clip | Use | Props shown |
|---|---|---|
| `sit` | Sit down, ends seated | `prop_chair` |
| `standup` | Stand back up from seated | `prop_chair` |
| `eat` | Eating, standing, plate in left hand | `prop_plate`, `prop_fork` |
| `drink` | Drinking, standing | `prop_cup` |
| `receive` | Take an item with both hands | `prop_gift` |
| `showitem` | Show / hold up an item | `prop_gift` |
| `showclothes` | Hold up a hanger with a dress, present it (slight turn) | `prop_hanger` |
| `clap` | Applause | — |
| `heart` | Heart hands | — |
| `photopose` | Pose for a photo | — |
| `lookaround` | Look around, taking it in | — |
| `point` | Point something out | — |
| `bow` | Polite bow | — |
| `carrybag` | Carry a shopping bag | `prop_bag` |
| `umbrella` | Hold an umbrella up | `prop_umbrella` |
| `receiveflowers` | Receive a bouquet | `prop_bouquet` |
| `tryhat` | Try on a hat | `prop_hat` |
| `holdplush` | Hug / hold a plush | `prop_plush` |

## Props: scale-0 show/hide

Every `prop_*` node ships at **scale 0** (invisible) and is scaled up only
by the clip(s) that use it — the show/hide is baked into the animation's
scale keys. There is no separate visibility flag to manage. Every clip
keys **all** of the character's props (used ones scale up, the rest stay
scale 0), so a clip switch is self-cleaning even before the reset below.
Implementation differs by character: Sydney's props are parented to
bones/rig at fixed offsets and only their scale is keyed; Frank's props
are root nodes whose translation/rotation/scale are all keyed per clip
(hidden = scale 0, parked at y = −1).

**On every clip switch, reset the props the incoming clip does not
animate back to scale 0.** A clamped previous action can otherwise leave
its plate/bag/bouquet floating after you move on. The outfits preview does
exactly this (it records which `prop_*` nodes each clip's tracks touch);
copy that pattern:

```js
// at load: entry.props = nodes named prop_*;
//          entry.clipProps[clipName] = Set of prop_* names in its tracks
function playEmote(entry, name) {
  const next = entry.actions[name];
  for (const p of entry.props)
    if (!entry.clipProps[name].has(p.name)) p.scale.set(0, 0, 0);
  next.reset();
  next.setLoop(THREE.LoopOnce);
  next.clampWhenFinished = true;
  if (entry.cur && entry.cur !== next) next.crossFadeFrom(entry.cur, 0.25, false);
  next.play();
  entry.cur = next;
}
```

## Playback recommendations

- **Crossfade 0.25 s** between clips (matches the outfits preview and the
  staff clips). Shorter pops; longer makes props ghost through each other.
- Loop only `idle` / `walk` / `run`. Everything else one-shot + clamp, then let
  the area script decide the next beat (e.g. `pullchair` → `sit` →
  `standup`, or `receive` → `clap` → `idle`).
- `eat` / `drink` are **standing** clips (held plate / cup, hips at
  standing height) — do not chain them straight after `sit`, or the
  character rises out of the chair to eat. For a seated restaurant beat,
  use `sit` as the held pose and cut/crossfade to `eat` only once they
  are standing again, or treat `sit` → `standup` as the table beat and
  `eat` / `drink` as street-food / stall beats. `standup` expects the
  seated pose from `sit`.
- Paired beats: Frank `present` ↔ Sydney `receive` / `receiveflowers`;
  Frank `flowers` (holding) → `present` → Sydney `receiveflowers`;
  Frank `pullchair` → Sydney `sit`.

## Seat heights

Character height is 1.0 unit and the character root stays on the ground —
the `sit` clip itself lowers the hips. Place the (real, scene) chair so
its seat top matches the authored height, and the built-in `prop_chair`
can stay scale-0 / unused in the street:

| | Seat top | Cushion top | Hips when seated |
|---|---|---|---|
| Frank | 0.165 | 0.172 | 0.215 |
| Sydney | 0.185 | 0.205 |

So restaurant/café chairs for Frank want a seat around 0.165–0.172 and
Sydney's around 0.185 (she sits a touch higher). If one shared chair model
must serve both, split the difference and accept ~1 cm of float/sink, or
nudge the character root ±0.01 while seated.

## Area wiring suggestions

| Area | Frank | Sydney |
|---|---|---|
| Entrance / arch | `opendoor`, `point`, `lookaround` | `lookaround`, `clap` |
| Street / stroll | `carrybag`, `carryboth`, `umbrella` | `carrybag`, `umbrella` |
| Restaurant | `pullchair` → `sit` (held) → `standup`; `eat` / `drink` standing at a stall or counter | `sit` (held) → `standup`; `eat` / `drink` standing |
| Café / boba stall | `payphone`, `drink` | `receive`, `drink` |
| Shops / gift clerk | `receive`, `payphone`, `present` | `showitem`, `receive`, `tryhat` (fashion), `holdplush` (Pochacco shop) |
| Cinema | `point`, `clap`, `bow` | `clap`, `photopose` |
| Photo spots / red bridge | `photopose`, `heart`, `point` | `photopose`, `heart` |
| Big tree finale | `flowers` → `present`, `heart`, `bow` | `receiveflowers`, `heart`, `clap` |

Trigger style: proximity/zone entry for ambient beats (`lookaround`,
`point`), tap/interact for transactional ones (`payphone`, `receive`,
`tryhat`), and scripted sequences for the restaurant and tree finale.
Return to `idle` (0.25 s crossfade) when a beat ends and nothing follows —
remember the prop reset above runs on that switch too, which is what
clears the plate/bouquet.

## Paired couple interactions (synced)

Ten paired beats, one clip per character, all **48 frames @ 24 fps (2.0 s)**,
same phase: start both clips on the same frame (`reset()` both, same
crossfade) and the contact beats land together. Play `LoopOnce` +
clamp, except `handhold_*` / `bags_*` which loop cleanly as walk cycles.
Preview: `outfits/?outfit=couple` (Frank + Sydney 💑 button) shows both
models in one frame, one button per beat, placed per the table below and
started in sync; drag to orbit, pinch to zoom. Deep link a beat with
`outfits/?outfit=couple&clip=escalatorhug`.

Placement convention (character height 1.0, local front = -Y in Blender
coords / +Z in three.js; yaw 0 = facing the street's -Y):

- **Facing pair**: Frank at (0, +d/2), yaw 0; Sydney at (0, -d/2), yaw 180°.
- **Side pair**: Frank at (-d/2, 0), Sydney at (+d/2, 0), both yaw 0
  (Frank on Sydney's right when viewed from the front).

| Beat | Clips | Placement | Contact / notes |
|---|---|---|---|
| Escalator hug | `escalatorhug_frank` / `escalatorhug_sydney` | Frank (0, 0, 0) yaw 0; Sydney (0, -0.24, **+0.15**) yaw 180° — one step higher, in front | She starts turned away (hands on rails), turns in f0–20, arms round his neck; Frank's palms on her waist/back, heads close, hold + sway to f48. Step rise 0.15, tread depth ~0.27. |
| Hold hands walking | `handhold_*` | Side pair, d = 0.36 | Frank L + Sydney R palms meet centre, walk sway/bob, loops. |
| Side hug photo | `sidehug_*` | Side pair, d = 0.37 | Frank L arm round her shoulders, Sydney R round his waist, outer peace, heads tilt together. |
| Forehead / nose boop | `forehead_*` | Facing pair, d = 0.40 | Hands cup partner's cheeks, lean in, boop bob f22/f40, giggle sway. |
| High five → fist bump | `highfive_*` | Facing pair, d = 0.38 | Frank L meets Sydney R: slap f18, fist bump f36–42. |
| Dance twirl | `twirl_*` | Facing pair, d = 0.34 | Joined hands raised centre (Frank L / Sydney R) — d narrowed from 0.46 so hands actually meet at street scale (Frank 1.78 m / Sydney 1.62 m); Sydney spins 360° under them f14–38 (hips yaw in clip — do not add root rotation), Frank's arm arcs. |
| Feed each other | `feed_*` | Facing pair, d = 0.42 | Both fork-feed partner (props `prop_fork` + `prop_plate` both), bite beats f22/f40. |
| Selfie | `selfie_*` | Side pair, d = 0.37 | Frank R phone extended front-up (`prop_phone`), L round her shoulder; Sydney peace, heads together. Camera spot ~0.55 in front of Frank's phone hand. |
| Shopping bags | `bags_*` | Side pair, d = 0.42 | Frank carries both bags (`prop_bagL/R`, hers included), Sydney's R hand rests on his forearm, walk sway, loops. |
| Tree finale hug | `treehug_*` | Side pair, d = 0.37, both facing the tree | Inner arms round waist/shoulder, outer hands point up at the tree, heads up, end squeezed looking at each other. |

Hand-contact audit: palm targets IK-solved per character and verified in
paired renders (palms meet on highfive/handhold, waist/neck/cheek contact
on hugs/forehead, fork tips at partner mouths, phone/bag handles in
palms). No finger bones, so grips are rigid-hand placement. Twirl
mid-spin joined-hand reach is the weakest contact (~2–3 cm at f24–30).

Street-scale re-audit (2026-12-20, hands-couple): authored unit spacings
do not scale uniformly to Frank 1.78 m / Sydney 1.62 m. FK-measured
street marks now: twirl d=0.48 m plus 3 cm fore-aft mark offset and
windowed `twirlHoldF/S` proc overlays (round24 FK: joined-hand bone gap
max 10 cm / mean 7 cm through the spin, was 15/12 cm at d=0.50), highfive d=0.63 m (palms meet f30, fist bump
f36–42), feed d=0.66 m plus proc leans (`feedLeanF/S`: he leans down to
her fork, which fell 43 cm short of his head bone at 0.71 m). Handhold
standing sway: Sydney's clip starts +0.5 s phase-offset in `emote()`
(inner hands swing out of phase authored; palm gap max 10.6 cm → 5.6 cm;
walk-freeze still lands both on t=0). Share-a-bite uses the `offer`
pose (hand lifted to his chin, he leans down) inside 0.66 m instead of
the chest-height reach. Toast glasses still cannot clink across the
1.92 m seat spacing (round24 FK hand gap 1.31 m even at full lean-in;
arm forward reach saturates at Frank 0.25 m / Sydney 0.38 m from root,
and a chair scoot big enough to close it puts knees/seat fronts through
the cloth cone) — needs a standing toast or closer seats, a design call.
