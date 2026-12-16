# 2026 Christmas: character assets

Private repo for the Christmas surprise. It holds the two 3D characters (Frank and her),
their Meshy sources and reference pictures, and the Blender pipeline that rigged, painted
and animated Frank's model.

## Layout

```
characters/
  frank/
    frank.glb              final model (rigged, painted, animated) - use this one
    frank.blend            Blender scene the GLB was exported from
    frank_texture.png      final 2048 texture
    frank_face_front.png   face close-up renders of the final look
    frank_face_3q.png
    scripts/               Blender (bpy) pipeline that made it, see below
    source/
      frank_meshy.fbx      original Meshy export (mesh only, no color, no rig)
      frank_ref.png        front reference picture used for the paint
    v1_first_try/ ... v6_eye_spacing/   earlier rounds, kept for comparison
  her/
    her.glb                final model (rigged, painted, animated) - use this one
    her.blend              Blender scene the GLB was exported from
    her_texture.png        final texture
    her_face_front.png     face close-ups of the final look
    her_face_3q.png
    her_views.png          front, side and back views
    her_v1_vs_v2.png       why v2 was picked over v1
    scripts/               Blender (bpy) pipeline for her, see below
    hires/                 high-res sculpt (her_s.blend) and paint data (labels, distances, face paint)
    source/
      her_v1.fbx, her_v2.fbx   Meshy "Cozy Willow" exports, two versions (v2 is the one used)
      her_ref_1.jpeg, her_ref_2.png   reference pictures (her_ref_2 used for the paint)
```

## Frank's final model

- Chosen look: **Soft** eyes, **Classic** face proportions, **Close** eye spacing
  (eye centres at texture px 762 and 990).
- `frank.glb` is **meshopt-compressed**. In Three.js, set the decoder before loading:
  ```js
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  ```
- Animation clips (24 fps): `idle` (loop), `walk` (loop, in place, so move the root yourself),
  `wave` (one-shot), `jump` (one-shot).
- Rig: 19 bones, bone-heat weights. No finger bones; hands are mitten shapes.
- Scale: about 1.0 unit tall, feet at y = 0.

### Known recurring paint issues

These came up in several rounds and are worth checking first in any new pass:

1. Shoes: paint got distorted (now painted procedurally, still worth a look).
2. Hair paint bleeding onto the ears.
3. Neck skin colour showing on the back of the jacket collar.
4. Facial features came out too small for the head.
5. Eyes too far apart (fixed in the final with the Close spacing).

Smaller rough spots: jagged hair edge at sideburns and nape, faint lines on the neck,
plain jacket back with no graphics, small light spots on the inner lapels.

## Her final model

- Made from `her_v2.fbx`: its zip collar matches her picture and its wavy hair hangs clear of
  the back. v1 had a turtleneck and thin hair with holes.
- Same setup as Frank's: meshopt-compressed (same `MeshoptDecoder` line), same 19-bone rig,
  same clips `idle`, `walk` (in place), `wave`, `jump`, mitten hands, about 1.0 unit tall.
- Face: Soft eye style matched to Frank's (EXL=766 EXR=986 ERY=41 IRR=38 MHW=50 MDEP=11).
- Jump: arms are lowered (about 75 degrees) so the jacket doesn't pinch at the shoulders.
- Known leftovers: small skin gaps near the temples between the hair locks, and a few light
  flecks on the hair tips over her shoulders.

### Her pipeline (characters/her/scripts)

`prep.py` -> `mitten.py` -> `facedata.py` / `classify.py` / `crf.py` (labels hair, skin, jacket,
top, jeans, shoes, hands on the high-res mesh) -> `smooth_face.py` -> `lo.py` (decimate + xatlas UVs)
-> `rig.py` (hair weighted only to head, neck, chest and spine; jacket kept off the leg bones)
-> `anim.py` -> `bake.py` -> `face_paint.py` -> `compose.py` -> `apply_tex.py` -> `export.py`,
then `npx @gltf-transform/cli@4.5.1 meshopt` for compression. Picture mapping:
px = 876 + 2073x, py = 2237 - 2073z (model 1.0 tall, feet at z = 0). Same note as below on
hard-coded working paths.

## Frank's pipeline (characters/frank/scripts)

Run with headless Blender as a Python module (`pip install bpy`, tested with bpy 5.3.1).
Rough order:

1. `prep.py` / `prep2.py`: import the Meshy FBX, normalise to 1.0 tall, decimate.
2. `rig.py`: 19-bone armature with bone-heat weights.
3. `smooth.py`, `smooth_face.py`, `hands.py`: Laplacian smoothing, smoothed face, mitten hands.
4. `xuv.py`: UVs with xatlas.
5. `paint_hi.py` (+ `landmarks.txt`): region rules plus a thin-plate warp of the reference
   picture onto the front. `face_paint.py` paints the face; it reads env knobs
   (EXL EXR ECY ERX ERY IRR BLY MY MHW MDEP BYS, plus STYLE and NAME). Final = soft style,
   EXL=762 EXR=990, other knobs at defaults.
6. `compose.py`, `bake.py` / `bake_maps.py`, `apply_tex.py`: compose and bake the texture.
7. `anim.py`: idle, walk, wave, jump.
8. `export.py`: GLB export (then meshopt compression).

Files ending in `_v3` are later versions of the same step. The rest (`render.py`,
`closeup.py`, `grid*.py`, `measure.py`, `seg.py`, and so on) are preview and debugging helpers.

The scripts use hard-coded working paths (`/home/user/work/scripts`, an `out/` folder for
intermediate files). Those intermediate files are not in this repo, so adjust the paths
before re-running.
