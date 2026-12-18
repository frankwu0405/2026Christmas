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
| Clips | 24 (4 base + 20 emotes, +10 couple clips) | 21 (4 base + 17 emotes) |
| Props | 12 `prop_*` nodes | 10 `prop_*` nodes |

Street files are meshopt copies (`gltfpack -cc -kn -km -ac`); `-kn` keeps
node names, which the prop logic below depends on. Don't rename or delete
`prop_*` nodes when re-exporting.

## Clips

Base clips (both): `idle`, `walk` (loop these), `wave`, `jump`.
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

### Sydney emotes (17)

| Clip | Use | Props shown |
|---|---|---|
| `sit` | Sit down, ends seated | `prop_chair` |
| `standup` | Stand back up from seated | `prop_chair` |
| `eat` | Eating, standing, plate in left hand | `prop_plate`, `prop_fork` |
| `drink` | Drinking, standing | `prop_cup` |
| `receive` | Take an item with both hands | `prop_gift` |
| `showitem` | Show / hold up an item | `prop_gift` |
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
- Loop only `idle` / `walk`. Everything else one-shot + clamp, then let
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
