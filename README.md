# 2026 Christmas: character assets

Private repo for the Christmas surprise. It holds the two 3D characters (Frank and her),
their Meshy sources and reference pictures, the Blender pipelines that rigged, painted and
animated them, and a preview page that shows both.

## Preview page (preview/index.html)

A phone-friendly Three.js viewer: show both characters or one, switch her face option,
zoom in on the faces, and play idle, walk, wave and jump. It loads
`../characters/frank/frank.glb` and `../characters/her/her.glb` from this repo.

It has to be served over HTTP (opening the file directly won't load the models). From the
repo root:

```
python3 -m http.server 8000
# then open http://localhost:8000/preview/
```

Three.js 0.170 and the meshopt decoder (`three/addons/libs/meshopt_decoder.module.js`) come
from unpkg through the import map, so it needs internet access. Both GLBs are
meshopt-compressed and won't load without that decoder.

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
    her.glb                current model (rigged, painted, animated, Classic face) - use this one
    her.blend              Blender scene the GLB was exported from
    her_texture.png        current texture (Classic face)
    her_face_front.png     face close-ups of the current look
    her_face_3q.png
    her_views.png          front, side and back views
    her_v1_vs_v2.png       why Meshy v2 was picked over v1
    her_face_options/      three face textures to choose from: her_texture_classic.png,
                           her_texture_lower.png, her_texture_big.png, plus comparison renders
    her_v1_first_try/      her first painted version, before the paint-bleed fix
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

## Her model

- Made from `her_v2.fbx`: its zip collar matches her picture and its wavy hair hangs clear of
  the back. v1 had a turtleneck and thin hair with holes.
- Same setup as Frank's: meshopt-compressed (same `MeshoptDecoder` line), same 19-bone rig,
  same clips `idle`, `walk` (in place), `wave`, `jump`, mitten hands, about 1.0 unit tall.
- Jump: arms are lowered (about 75 degrees) so the jacket doesn't pinch at the shoulders.

### Her face: not picked yet

There are three face options, all with level eyes and the same mouth width
(face_paint.py knobs WX=18 WY=5 LT0=5 LT1=6 MHW=46):

| Option | Knobs | Texture |
|---|---|---|
| **Classic** (default in her.glb, and the suggested one) | ECY=572 MY=686 | her_texture_classic.png |
| Lower eyes | ECY=588 MY=684 | her_texture_lower.png |
| Bigger eyes | ECY=578 ERX=65 ERY=42 IRR=38 | her_texture_big.png |

Frank hasn't chosen one yet. Once he does, bake that texture into her.glb (or just swap the
material map, as the preview page does).

### Issues Frank flagged on her, and what was done

1. **Paint splashing across the face and hair edges.** Fixed with a new hair/skin split
   (`scripts/headsplit.py`, called from `compose.py`): an innermost-surface map
   (`rinner.py`), a face outline traced on the reference picture, a hairline by angle, a neck
   rule and majority smoothing. Temples, behind the ears and the shoulder locks are now hair;
   cheeks and jaw are skin. The grey blotches on her jacket were baked shading, not
   projection; jacket shading was removed and the sherpa texture is now triplanar.
2. **Eyes tilted upward / placed wrong.** Eyes are now level, and the three face options
   above try different eye heights and sizes.

Her first version (before these fixes) is in `her_v1_first_try/`. Earlier leftovers there:
small skin gaps near the temples and light flecks on the hair over her shoulders.

### Her pipeline (characters/her/scripts)

`prep.py` -> `mitten.py` -> `facedata.py` / `classify.py` / `crf.py` (labels hair, skin, jacket,
top, jeans, shoes, hands on the high-res mesh) -> `smooth_face.py` -> `lo.py` (decimate + xatlas UVs)
-> `rig.py` (hair weighted only to head, neck, chest and spine; jacket kept off the leg bones)
-> `anim.py` -> `bake.py` -> `face_paint.py` -> `compose.py` (uses `headsplit.py` and the
`rinner.py` map; env OFFD=0.009, FACE=out/face_paint_<name>.png) -> `apply_tex.py` -> `export.py`,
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
