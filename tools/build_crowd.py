#!/usr/bin/env python3
"""Rebuild street/chars/crowd/*.glb at close-up quality from outfits/modeled/frank_*_3d.glb.
Body joins into crowd_<role>; baked props join separately into prop_<group>
skinned meshes so the runtime can show a prop only in its job state (waiter
excluded: its prop joints are scale-keyed per clip already). Worn items
(backpack, tote) are not prop_* and stay in the body.

Contract with street/index.html crowdMat():
  - one skinned mesh, COLOR_0 RGBA: alpha 0 = clothes (hue-rotatable),
    alpha 0.5 = fixed colours (skin/hair/props/shoes), alpha 1 = face region
    sampled from shared chars/crowd/face.jpg via the head's original UVs.
  - clips idle/walk/wave + the role's occupation clip, height ~1.0, feet at 0.
Budget ~52-64k tris (2026-12-19 mesh re-budget): head (>=25k) and hands
(>=8k) protected at close-up density, and arms/body/sleeves no longer
starved -- the old budget gave UniversalBody 900 tris and sleeves 560 of a
42-53k total, which was the faceted paddle arm in every close-up. Body
6000, sleeve 1800, main garment 2500, trouser leg 1500; joint-ring verts
are decimation-protected and skin weights are Laplacian-smoothed AFTER
decimation on the joined mesh (source-side smoothing was destroyed by
collapse decimation). Phone crowd caps unchanged (CR_MAX=14); see
street/NPC_MESH.md for the tri/memory justification.
Run with the bpy venv python:
  ~/workspace/tools/bpy-venv/bin/python -I tools/build_crowd.py businessman [--sheet out.png]
  GLTFPACK=/path/to/gltfpack  (meshoptimizer) required for compression.
"""
import bpy, sys, os, math, json, subprocess, shutil
import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROLES = {  # role -> clips kept (same names as the previous crowd files)
 'barista':['idle','pour','walk','wave'], 'bobavendor':['idle','serve','walk','wave'],
 'businessman':['commute','idle','walk','wave'], 'chef':['idle','stir','walk','wave'],
 'cinema':['idle','usher','walk','wave'], 'fashionclerk':['fold','idle','walk','wave'],
 'giftclerk':['idle','walk','wave','wrap'], 'hipster':['coffee','idle','walk','wave'],
 'performer':['idle','strum','walk','wave'], 'photographer':['idle','shoot','walk','wave'],
 'security':['idle','patrol','walk','wave'], 'streetwearclerk':['idle','show','walk','wave'],
 'student':['idle','sip','walk','wave'], 'vendor':['idle','sell','walk','wave'],
 'waiter':['bow','idle','order','placefood','serve','walk','wave'],
 'bartender':['idle','shake','walk','wave'],
}
OCC = {r:[c for c in cs if c not in ('idle','walk','wave')] for r,cs in ROLES.items()}
PROP_GROUPS = {  # role -> [(group, name prefixes)]; unlisted non-waiter roles: one 'prop' group, all prop_*
 'businessman': [('briefcase', ('prop_briefcase_',)), ('phone', ('prop_phone_',))],
 'security': [('flashlight', ('prop_flash_',)), ('radio', ('prop_radio_',))],
}
def prop_group(role, name):
    if role == 'waiter' or not name.startswith('prop_'): return None
    for group, prefixes in PROP_GROUPS.get(role, [('prop', ('prop_',))]):
        if name.startswith(prefixes): return group
    return 'prop'

def classify(name, tris, role_objs):
    """-> (alpha, target_tris, rigid, offset)  offset = normal inflate (+) / shrink (-)"""
    n = name.lower()
    base = n.split('.')[0]
    if name == 'Frank':            return (1.0, 25800, False, 0.0)  # head never decimated to shard eyes
    if name == 'Hands':            return (0.5, 8600, False, 0.0)
    if name == 'UniversalBody':
        return (0.5, 6000, False, float(os.environ.get('CROWD_UB_SHRINK', -0.0014)))  # arms/torso/legs skin; was 900/-0.0032
    if name == 'NeckCore':         return (0.5, 600, False, 0.0)
    if n.startswith('prop_'):
        return (0.5, tris if tris <= 180 else min(480, max(160, int(tris*0.22))), True, 0.0)
    # hats: inflate so decimated hair cannot poke through
    if any(k in n for k in ('cap_','beanie','toque','flat_cap','hood_')):
        t = 900 if any(k in n for k in ('dome','mass','puff','flat_cap')) and 'brim' not in n else \
            480 if any(k in n for k in ('brim','visor','band','rim')) else \
            tris if tris <= 200 else min(380, max(160, int(tris*0.3)))
        fixed = any(k in n for k in ('badge','logo','piping','button','star','trim','edge'))
        return (0.5 if fixed else 0.0, t, True, 0.0024)
    if n.startswith('glasses'):    return (0.5, max(tris,0) if tris<=260 else 260, True, 0.0006)
    if any(k in n for k in ('shoe_','sneaker_','loafer_','boot_')):
        t = 520 if 'upper' in n or 'shaft' in n else 320 if 'toe' in n else \
            tris if tris <= 200 else min(340, max(160, int(tris*0.3)))
        return (0.5, t, 'shaft' not in n, 0.0)
    if 'graphic' in n or 'emblem' in n or '_logo' in n or 'patch' in n and 'cargo' not in n:
        return (0.5, tris if tris<=200 else min(240,max(120,int(tris*0.24))), False, 0.0030)  # round23: proud of main +0.0016 (+0.0008 arm-shell source separation)
    if any(k in n for k in ('backpack','tote_')):
        return (0.5, tris if tris<=200 else min(420, max(200,int(tris*0.32))), False, 0.0030)
    if n.startswith(('tag_','badge','watch','cufflink','holly')):
        return (0.5, tris if tris<=220 else min(300,max(140,int(tris*0.2))), True, 0.0)
    if 'button' in n or '_btn' in n or 'buckle' in n or 'rivet' in n or 'aglet' in n or 'drawstring' in n:
        return (0.5, tris if tris<=120 else 90, 'button' in n or '_btn' in n, 0.0)
    # cuff/hem rings: decimating to 560 collapsed ring verts into near-coincident
    # pairs with different elbow weights -> 2cm fringe tris in idle (cinema crowd
    # usher 55 arm spikes, round-12 audit). Keep hem/cuff denser.
    if 'sleeve' in n and any(k in n for k in ('hem', 'cuff')):
        return (0.0, 1600, False, 0.0024)  # round23: cuff/hem proud of sleeve +0.0020
    if 'sleeve' in n:              return (0.0, 1800, False, float(os.environ.get('CROWD_SLEEVE_OFF', 0.0020)))  # was 560
    if 'trouser_leg' in n:         return (0.0, 1500, False, 0.0014)
    if 'trouser_hips' in n:        return (0.0, 900, False, 0.0014)
    if 'bib_apron' in n or 'waist_apron' in n: return (0.5, 1400, False, 0.0034)  # apron fixed, shirt rotates; round23 proud of main +0.0016 (was +0.0012, apron front shredded)
    main = ('jacket','blazer','hoodie','flannel','polo','shirt','tee','turtleneck',
            'sweater','vest','coat','chef_coat','striped_shirt','uniform')
    if any(base == m or base.startswith(m+'_') and not any(k in n for k in
           ('collar','hem','cuff','pocket','lapel','shoulder','yoke','button','seam','placket','piping','flap','welt','crease','fly','strap','bow','tail','edge','armhole','epaulette','zip','badge','pen','film'))
           for m in main):
        inner = any(k in base for k in ('shirt','tee','turtleneck')) and \
                any(any(o.lower().startswith(x) for x in ('jacket','blazer','vest','flannel','coat')) for o in role_objs)
        return (0.5 if inner else 0.0, 1200 if inner else 2500, False, -0.0030 if inner else 0.0016)  # round23: inner shirt deeper, shoulder-seam gap read white shirt patches on businessman back
    if 'apron' in n:               return (0.5, tris if tris<=300 else min(600,max(260,int(tris*0.4))), False, 0.0032)
    if 'scarf' in n:               return (0.5, tris if tris<=300 else min(520,max(240,int(tris*0.4))), False, 0.0030)
    if 'tie_' in n or 'bowtie' in n or 'neckerchief' in n or 'lanyard' in n:
        return (0.5, tris if tris<=300 else 300, 'bowtie' in n, 0.0030)
    if 'belt' in n:                return (0.5, tris if tris<=300 else 340, False, 0.0028)
    if 'strap' in n:               return (0.5, tris if tris<=300 else 480, False, 0.0030)  # two-bone weights kept (rigid=False); proud of shirt/apron
    # garment details / everything else: trim/piping/stripe/hem/shoulder
    # (+0.0008 on every over-layer offset below vs armmesh branch: main's
    # fix_arm_shells moved outer-garment source shells +0.8mm after the
    # branch point, which ate the proud margin -- cinema gold stripe
    # fringed again in the merged rebuild render)
    # shells sit ON the main garment, so they must offset proud of its
    # +0.0016 (round23: +0.0008 buried cinema gold_stripe into dashes,
    # businessman shoulder shirt patches, barista red hem shred).
    # Thin trim rings also keep their tris: decimating a 384-tri gold
    # stripe to 220 zigzags the band edge.
    if 'stripe' in n:  # round23: gold ring must survive usher torso twist
        return (0.5, tris if tris <= 480 else 480, False, 0.0065)
    if any(k in n for k in ('piping','trim')):
        return (0.5, tris if tris <= 480 else 480, False, 0.0030)
    if tris <= 200:                return (0.0, tris, False, 0.0028)
    return (0.0, min(420, max(220, int(tris*0.35))), False, 0.0028)

# ---------- material colour ----------
_img_cache = {}
def image_array(img, blur):
    key = (img.name, blur)
    if key in _img_cache: return _img_cache[key]
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, :3]
    px = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)  # bpy byte images are sRGB-encoded
    if blur > 1:  # box-downsample: pattern textures bake as clean average tone, no aliasing noise
        bh, bw = max(1, h//blur), max(1, w//blur)
        px = px[:bh*blur, :bw*blur].reshape(bh, blur, bw, blur, 3).mean(axis=(1, 3))
    _img_cache[key] = px
    return px

PATTERN = ('pinstripe','plaid','check','knit','fleece','denim','canvas','tweed','vcol','stripe','corduroy')
def mat_source(mat):
    """-> ('color', rgb) | ('image', img, blur) | ('vcol', None)"""
    if mat is None or not mat.use_nodes: return ('color', (0.8, 0.8, 0.8))
    bsdf = next((nd for nd in mat.node_tree.nodes if nd.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None: return ('color', (0.8, 0.8, 0.8))
    inp = bsdf.inputs['Base Color']
    if inp.links:
        src = inp.links[0].from_node
        if src.type == 'TEX_IMAGE' and src.image:
            blur = 16 if any(k in mat.name.lower() for k in PATTERN) else 1
            if 'tie' in mat.name.lower(): blur = 4
            return ('image', src.image, blur)
        if src.type in ('VERTEX_COLOR', 'ATTRIBUTE'): return ('vcol', None)
        print('  WARN unhandled base-colour node', mat.name, src.type)
    return ('color', tuple(inp.default_value)[:3])

def sample_img(px, u, v):
    h, w = px.shape[:2]
    x = (u % 1.0) * w - 0.5; y = (v % 1.0) * h - 0.5
    x0, y0 = math.floor(x), math.floor(y); fx, fy = x - x0, y - y0
    c = np.zeros(3, dtype=np.float32)
    for dy in (0, 1):
        for dx in (0, 1):
            c += px[(y0+dy) % h, (x0+dx) % w] * ((fx if dx else 1-fx) * (fy if dy else 1-fy))
    return c

def bake_colors(obj, alpha):
    me = obj.data
    if obj.name == 'UniversalBody':
        skin = np.zeros(len(me.vertices))
        for gn in ('hand.L','hand.R','forearm_twist.L','forearm_twist.R','foot.L','foot.R','neck','head'):
            g = obj.vertex_groups.get(gn)
            if g:
                for v in me.vertices:
                    for ge in v.groups:
                        if ge.group == g.index: skin[v.index] = max(skin[v.index], ge.weight)
        alpha = np.where(skin > 0.35, 0.5, 0.0)
        obj['_body_alpha'] = alpha
    src_vcol = None
    if me.color_attributes:
        ca = me.color_attributes.active_color or me.color_attributes[0]
        if ca.domain == 'POINT':
            src_vcol = np.array([tuple(d.color)[:3] for d in ca.data], dtype=np.float32)
            if ca.data_type == 'BYTE_COLOR':
                src_vcol = np.where(src_vcol <= 0.04045, src_vcol / 12.92, ((src_vcol + 0.055) / 1.055) ** 2.4)
        else:
            acc = np.zeros((len(me.vertices), 3), np.float32); cnt = np.zeros(len(me.vertices))
            for loop in me.loops:
                acc[loop.vertex_index] += tuple(ca.data[loop.index].color)[:3]; cnt[loop.vertex_index] += 1
            src_vcol = acc / np.maximum(cnt, 1)[:, None]
            if ca.data_type == 'BYTE_COLOR':
                src_vcol = np.where(src_vcol <= 0.04045, src_vcol / 12.92, ((src_vcol + 0.055) / 1.055) ** 2.4)
    if obj.name == 'UniversalBody' and src_vcol is not None:
        skinlike = (src_vcol[:, 0] > 0.45) & (src_vcol[:, 0] > src_vcol[:, 2] + 0.15)
        alpha = np.where(skinlike, alpha, 0.0)
        obj['_body_alpha'] = alpha
    uv = me.uv_layers.active.data if me.uv_layers else None
    mats = [mat_source(m) for m in me.materials] or [('color', (0.8, 0.8, 0.8))]
    if (not hasattr(alpha, '__len__') and alpha > 0.75) or all(k[0] != 'image' for k in mats):
        if not hasattr(alpha, '__len__') and alpha > 0.75: rgb = np.ones((len(me.vertices), 3))
        elif mats[0][0] == 'vcol' and src_vcol is not None:
            rgb = src_vcol.astype(np.float64)
            if obj.name == 'UniversalBody':
                cloth = alpha == 0
                rgb[cloth] = np.maximum(rgb[cloth], [0.03, 0.03, 0.03])
                rgb[~cloth] = rgb[~cloth] * 0.5 + np.array([0.91, 0.71, 0.59]) * 0.5  # match face.jpg skin
            if obj.name in ('Hands', 'NeckCore'):
                rgb = rgb * 0.5 + np.array([0.91, 0.71, 0.59]) * 0.5
        elif mats[0][0] == 'color':
            rgb = np.tile(np.array(mats[0][1], float), (len(me.vertices), 1))
            if not hasattr(alpha, '__len__') and alpha == 0 and rgb[0] @ [0.2126, 0.7152, 0.0722] < 0.025:
                rgb *= 2.2
        else: rgb = np.tile([0.8, 0.8, 0.8], (len(me.vertices), 1))
        for ca in list(me.color_attributes): me.color_attributes.remove(ca)
        ca = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
        for i, d in enumerate(ca.data):
            d.color = (float(rgb[i,0]), float(rgb[i,1]), float(rgb[i,2]),
                       float(alpha[i]) if hasattr(alpha, '__len__') else alpha)
        me.color_attributes.active_color = ca
        if not me.uv_layers: me.uv_layers.new(name='UVMap')
        return
    acc = np.zeros((len(me.vertices), 3), np.float64); cnt = np.zeros(len(me.vertices))
    for poly in me.polygons:
        kind = mats[min(poly.material_index, len(mats)-1)]
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            if kind[0] == 'image' and uv is not None:
                c = sample_img(image_array(kind[1], kind[2]), *uv[li].uv)
            elif kind[0] == 'vcol' and src_vcol is not None:
                c = src_vcol[vi]
            elif kind[0] == 'color':
                c = np.array(kind[1], dtype=np.float32)
            else:
                c = src_vcol[vi] if src_vcol is not None else np.array((0.8, 0.8, 0.8), np.float32)
            acc[vi] += c; cnt[vi] += 1
    rgb = acc / np.maximum(cnt, 1)[:, None]
    if not hasattr(alpha, '__len__') and alpha == 0:
        lum = rgb @ [0.2126, 0.7152, 0.0722]
        rgb[lum < 0.025] *= 2.2
    if not hasattr(alpha, '__len__') and alpha > 0.75: rgb[:] = 1.0
    for ca in list(me.color_attributes): me.color_attributes.remove(ca)
    ca = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
    for i, d in enumerate(ca.data):
        d.color = (float(rgb[i,0]), float(rgb[i,1]), float(rgb[i,2]), alpha)
    me.color_attributes.active_color = ca
    if not me.uv_layers: me.uv_layers.new(name='UVMap')

def vertex_normals(me):
    n = np.zeros((len(me.vertices), 3))
    for p in me.polygons:
        for vi in p.vertices: n[vi] += np.array(p.normal) * p.area
    ln = np.linalg.norm(n, axis=1, keepdims=True); ln[ln == 0] = 1
    return n / ln

def offset_verts(obj, amount, protect_groups=()):
    if amount == 0: return
    me = obj.data; normals = vertex_normals(me)
    prot = np.zeros(len(me.vertices))
    for gname in protect_groups:
        g = obj.vertex_groups.get(gname)
        if g:
            for v in me.vertices:
                for ge in v.groups:
                    if ge.group == g.index: prot[v.index] = max(prot[v.index], ge.weight)
    for v in me.vertices:
        a = amount * (1.0 - min(1.0, prot[v.index] * 2))
        v.co = tuple(np.array(v.co) + normals[v.index] * a)

def rigidify(obj):
    totals = {}
    for v in obj.data.vertices:
        for ge in v.groups: totals[ge.group] = totals.get(ge.group, 0) + ge.weight
    if not totals: return None
    best = max(totals, key=totals.get)
    for v in obj.data.vertices:
        for ge in list(v.groups): obj.vertex_groups[ge.group].remove([v.index])
    obj.vertex_groups[best].add([v.index for v in obj.data.vertices], 1.0, 'REPLACE')
    return obj.vertex_groups[best].name

LIMB_BONES = ('shoulder', 'upper_arm', 'forearm', 'hand', 'thigh', 'shin', 'foot')
def joint_protect_group(obj):
    """Vertex group for decimate(): Blender collapse decimates the weighted
    area, so weight = 1 - jointness. Jointness is high where skin weights
    blend between bones (elbow/shoulder/wrist/knee rings, hand/neck seams):
    those rings must survive decimation or the weight gradient collapses
    into cliffs (the old build passed protect=None everywhere)."""
    gname = {g.index: g.name for g in obj.vertex_groups}
    g = obj.vertex_groups.new(name='__decimate_area')
    for v in obj.data.vertices:
        ws = sorted(((ge.weight, gname[ge.group]) for ge in v.groups),
                    reverse=True)
        if not ws:
            g.add([v.index], 1.0, 'REPLACE'); continue
        limb = sum(w for w, n in ws
                   if n.rpartition('.')[0] in LIMB_BONES or n in ('head', 'neck'))
        if limb < 0.05:
            g.add([v.index], 1.0, 'REPLACE'); continue
        w0 = ws[0][0]; w1 = ws[1][0] if len(ws) > 1 else 0.0
        jointness = max(0.0, 1.0 - (w0 - w1))  # 50/50 blend -> 1, rigid -> 0
        seam = sum(w for w, n in ws
                   if n.startswith(('hand.', 'head', 'neck')))
        if 0.05 < seam < 0.95:
            jointness = max(jointness, 0.85)  # wrist/neck seam rings
        g.add([v.index], max(0.02, 1.0 - jointness), 'REPLACE')
    return '__decimate_area'

def decimate(obj, target, protect=None):
    me = obj.data; me.calc_loop_triangles()
    tris = len(me.loop_triangles)
    if target >= tris: return tris
    # protected rings put a floor under the result; iterate the ratio on a
    # restored copy so the target is still met instead of overshooting
    backup = me.copy() if protect else None
    ratio = max(0.004, target / tris)
    for attempt in range(4):
        mod = obj.modifiers.new('crowd_dec', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'; mod.ratio = ratio
        mod.use_collapse_triangulate = True
        if protect:
            mod.vertex_group = protect; mod.vertex_group_factor = 1.0
        bpy.context.view_layer.objects.active = obj
        for o in bpy.context.scene.objects: o.select_set(o == obj)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        me = obj.data; me.calc_loop_triangles()
        got = len(me.loop_triangles)
        if not protect or got <= target * 1.18 or attempt == 3:
            break
        obj.data = backup.copy()
        ratio = max(0.002, ratio * (target / got) ** 1.4)
    if backup:
        bpy.data.meshes.remove(backup)
    if protect and obj.vertex_groups.get(protect):
        obj.vertex_groups.remove(obj.vertex_groups[protect])
    me = obj.data
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose: bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(me); bm.free()
    me.calc_loop_triangles()
    return len(me.loop_triangles)

def smooth_weights(joined, iterations=int(os.environ.get('CROWD_SMOOTH_ITERS', 3)), lam=0.4):
    """Laplacian skin-weight smoothing AFTER decimation, on the joined
    crowd mesh. Rounds 11/12 smoothed source weights and collapse
    decimation then re-created the cliffs; this is the order that sticks.
    Head/hand-dominant verts (face, fingers, grips), prop-bone verts
    (waiter scale-keyed props) and face-alpha verts are never touched.
    Shells share no edges after join, so smoothing stays inside each shell.
    Mask limb-weight > 0.12, 3 iters: wider (0.02/4) spread arm weights
    into torso/apron verts and cheer spikes rose (barista A/B 40 vs 57)."""
    me = joined.data
    groups = [g.name for g in joined.vertex_groups]
    n, ng = len(me.vertices), len(groups)
    D = np.zeros((n, ng), np.float64)
    for v in me.vertices:
        for ge in v.groups:
            D[v.index, ge.group] = ge.weight
    limb = np.zeros(n); guard = np.zeros(n); prop = np.zeros(n)
    for gi, name in enumerate(groups):
        base = name.rpartition('.')[0]
        if base in LIMB_BONES:
            limb += D[:, gi]
        if name.startswith(('head', 'neck', 'hand.')):
            guard = np.maximum(guard, D[:, gi])
        if name.startswith('prop_'):
            prop += D[:, gi]
    ca = me.color_attributes.active_color
    alpha = np.array([d.color[3] for d in ca.data]) if ca else np.zeros(n)
    mask = (limb > float(os.environ.get('CROWD_SMOOTH_LIMB', 0.12))) & (guard <= 0.5) & (prop <= 0.1) & (alpha <= 0.75)
    if not mask.any():
        return 0
    ev = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get('vertices', ev)
    edges = ev.reshape(-1, 2)
    # only smooth across edges whose both ends are smoothable or rigid-limb;
    # head/hand/prop verts still contribute as neighbours (gradient anchor)
    for _ in range(iterations):
        acc = np.zeros_like(D); cnt = np.zeros(n)
        np.add.at(acc, edges[:, 0], D[edges[:, 1]])
        np.add.at(acc, edges[:, 1], D[edges[:, 0]])
        np.add.at(cnt, edges[:, 0], 1); np.add.at(cnt, edges[:, 1], 1)
        mean = acc / np.maximum(cnt, 1)[:, None]
        D[mask] += lam * (mean[mask] - D[mask])
        D[mask] = np.maximum(D[mask], 0)
        D[mask] /= np.maximum(D[mask].sum(1, keepdims=True), 1e-9)
    for v in me.vertices:
        if not mask[v.index]:
            continue
        for ge in list(v.groups):
            joined.vertex_groups[ge.group].remove([v.index])
        for gi in np.where(D[v.index] > 0.001)[0]:
            joined.vertex_groups[int(gi)].add(
                [v.index], float(D[v.index, gi]), 'REPLACE')
    print(f'   smooth_weights: {int(mask.sum())}/{n} verts, '
          f'{iterations} iters post-decimation')
    return int(mask.sum())

def protect_group(obj, name, weight_fn):
    g = obj.vertex_groups.new(name=name)
    for v in obj.data.vertices:
        w = weight_fn(v)
        if w > 0.001: g.add([v.index], min(1.0, w), 'REPLACE')
    return name

def meshopt_simplify(obj, arm, target, aggressive=False):
    import tempfile
    obj.data.calc_loop_triangles(); tris0 = len(obj.data.loop_triangles)
    if target >= tris0: return obj
    gltfpack = os.environ.get('GLTFPACK') or shutil.which('gltfpack')
    tmp = tempfile.mkdtemp()
    src = os.path.join(tmp, 'in.glb'); out = os.path.join(tmp, 'out.glb')
    for o in bpy.context.scene.objects: o.select_set(o == obj or o == arm)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=src, export_format='GLB', use_selection=True,
        export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    args = [gltfpack, '-si', str(target / tris0)] + (['-sa'] if aggressive else ['-sv', '-se', '0.06']) + \
           ['-kv', '-kn', '-vtf', '-i', src, '-o', out]
    subprocess.run(args, check=True, capture_output=True)
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=out)
    added = [o for o in bpy.context.scene.objects if o not in before]
    mesh = next(o for o in added if o.type == 'MESH')
    for o in added:
        if o is not mesh: bpy.data.objects.remove(o, do_unlink=True)
    name = obj.name
    bpy.data.objects.remove(obj, do_unlink=True)
    mesh.name = name; mesh.parent = arm
    for m in mesh.modifiers:
        if m.type == 'ARMATURE': m.object = arm
    shutil.rmtree(tmp, ignore_errors=True)
    return mesh

def subdivide_simple(obj, levels=1):
    mod = obj.modifiers.new('crowd_subdiv', 'SUBSURF')
    mod.subdivision_type = 'SIMPLE'; mod.levels = levels
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.scene.objects: o.select_set(o == obj)
    bpy.ops.object.modifier_apply(modifier=mod.name)

def underlayer(meshes, apron_pass=False, sleeve_pass=False):
    """Round-22 arm-mesh root fix. Source outfit shells (sleeve/garment) are
    modelled coincident with the UniversalBody arm and carry different skin
    weights, so decimation + any pose makes the inner shell shred through
    the outer one: skin panels down navy sleeves, white torn patches on
    striped shirts, speckled forearms (Frank 2026-12-20). The 0.0028 total
    offset gap is smaller than independent-decimation surface deviation.
    Fix at the layering level, after decimate+offset, before join: a vert
    whose outward normal ray hits another shell within 9mm with a roughly
    parallel normal is COVERED -- shrink it further inward and repaint it
    as a fixed dark underlayer (alpha 0.5, no hue rotation) so any residual
    poke reads as shadow, never skin/tee. Exposed skin (short sleeves,
    forearm below cuff) is not covered and is untouched; the parallel-normal
    test rejects arm-against-torso false positives."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    def world_verts(o):
        mw = o.matrix_world
        return np.array([tuple(mw @ v.co) for v in o.data.vertices])
    COVER = ('sleeve', 'jacket', 'blazer', 'flannel', 'hoodie', 'sweater',
             'coat', 'vest', 'apron', 'trouser', 'uniform', 'polo', 'shirt',
             'tee', 'turtleneck', 'striped_shirt',
             'stripe', 'belt')  # round23 trim coverers (piping/trim excluded: vest piping greyed waiter chest)
    coverers = []
    for o in meshes:
        n = o.name.lower()
        if o.name in ('Frank', 'Hands', 'NeckCore') or n.startswith('prop_'):
            continue
        if not any(k in n for k in COVER) or any(
                k in n for k in ('collar', 'cuff', 'hem', 'piping', 'placket',
                                 'button', 'pocket', 'lapel', 'strap', 'yoke')):
            continue
        o.data.calc_loop_triangles()
        if len(o.data.loop_triangles) < 60: continue  # round23: jacket_shoulder cap is a small shell; 200 missed it and white shirt poked at the seam
        polys = [tuple(p.vertices) for p in o.data.polygons]
        coverers.append((o, BVHTree.FromPolygons([tuple(v) for v in world_verts(o)], polys)))
    total_cov = 0
    for o in meshes:
        n = o.name.lower()
        # targets: the skin body, plus inner main garments worn under an
        # outer shell (hipster tee under flannel, businessman shirt under
        # blazer). Outer shells/trim are never darkened.
        inner = n.split('.')[0] in ('shirt', 'tee', 'turtleneck')
        if sleeve_pass:
            # round23: sleeve shell under a torso shell (waiter white sleeve
            # shredding through black vest armhole in serve pose, cinema
            # sleeve fringe at usher elbow). Shrink+shadow the covered part.
            if 'sleeve' not in n or any(k in n for k in ('hem', 'cuff')):
                continue
        elif apron_pass:
            # main garment under a bib/waist apron (barista/bobavendor
            # sweater/polo shredding through the apron front)
            if not any(k in n for k in ('sweater', 'shirt', 'tee', 'polo',
                                        'flannel', 'hoodie', 'jacket')):
                continue
            if any(k in n for k in ('collar', 'cuff', 'hem', 'sleeve')):
                continue
        elif o.name != 'UniversalBody' and not inner:
            continue
        me = o.data
        ca = me.color_attributes.active_color
        if ca is None: continue
        alpha = np.array([d.color[3] for d in ca.data])
        target = np.ones(len(me.vertices), bool)  # UB + inner garments only (see above)
        if not target.any(): continue
        W = world_verts(o); N = vertex_normals(me)
        # normals to world (uniform scale assumed; renormalise)
        R = np.array(o.matrix_world)[:3, :3]
        N = N @ R.T; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        covered = np.zeros(len(me.vertices), bool)
        for co, tree in coverers:
            if co is o: continue
            if apron_pass and not any(k in co.name.lower() for k in
                    ('apron', 'stripe', 'belt')): continue
                    # round23: polo under gold_stripe shrinks+darkens too;
                    # usher torso twist otherwise shreds the band
            if sleeve_pass and ('sleeve' in co.name.lower() or not any(
                    k in co.name.lower() for k in ('vest', 'jacket', 'blazer',
                    'coat', 'flannel', 'hoodie', 'sweater', 'uniform',
                    'polo', 'shirt', 'tee'))): continue
            for i in np.where(target & ~covered)[0]:
                org = Vector(W[i] + N[i] * 0.0006)
                loc, nor, idx, dist = tree.ray_cast(org, Vector(N[i]), 0.014)
                if loc is not None and float(np.dot(nor, N[i])) > 0.45:
                    covered[i] = True
                elif o.name == 'UniversalBody' and W[i][2] > 0.46 and abs(W[i][0]) > 0.07:  # Blender Z-up
                    # round23: skin in the shoulder seam gap (businessman
                    # cream patches at jacket shoulder, back/side) -- no
                    # shell covers the gap so the ray misses; proximity to
                    # jacket/sleeve marks it. Shrink+darken reads shadow.
                    loc2, nor2, idx2, dist2 = tree.find_nearest(Vector(W[i]))
                    if dist2 is not None and dist2 < 0.010:
                        covered[i] = True
                elif sleeve_pass or apron_pass or (inner and W[i][2] > 0.46
                        and abs(W[i][0]) > 0.07):
                    # inner proximity only in the shoulder seam band --
                    # unrestricted it greyed the exposed chest tee/shirt
                    # (hipster/performer/waiter) near vest edges
                    # round23: pose divergence at armhole/shoulder seam --
                    # bind-pose ray misses edge verts that shred in serve/
                    # usher poses (waiter sleeve through vest, businessman
                    # shirt at jacket shoulder). Proximity to a torso shell
                    # in bind pose marks the seam band for shrink+shadow.
                    loc2, nor2, idx2, dist2 = tree.find_nearest(Vector(W[i]))
                    if dist2 is not None and dist2 < 0.011:
                        covered[i] = True
        if not covered.any(): continue
        # dilate 2 rings with falloff so the shrink has no cliff edge
        ev = np.empty(len(me.edges) * 2, np.int64)
        me.edges.foreach_get('vertices', ev); edges = ev.reshape(-1, 2)
        strength = covered.astype(float)
        for _ in range(3 if sleeve_pass else 2):
            nxt = strength.copy()
            np.maximum.at(nxt, edges[:, 0], strength[edges[:, 1]] * 0.55)
            np.maximum.at(nxt, edges[:, 1], strength[edges[:, 0]] * 0.55)
            strength = nxt
        shrink = 0.0050 if o.name == 'UniversalBody' else 0.0006 if sleeve_pass else 0.0030  # sleeve 3.5mm cliffed cheer spikes (vendor 12->24)
        inv = o.matrix_world.inverted()
        for i in np.where(strength > 0.01)[0]:
            w = W[i] - N[i] * shrink * strength[i]
            me.vertices[i].co = inv @ Vector(w)
        # round23: repaint dilated ring for UB/sleeve seam bands; inner/
        # apron targets repaint covered only (ring greyed waiter chest)
        repaint = strength > 0.35 if (o.name == 'UniversalBody' or sleeve_pass) else covered
        for i in np.where(repaint)[0]:
            r, g, b, a = ca.data[i].color
            if sleeve_pass:  # shadow the sleeve colour, keep hue rotation
                ca.data[i].color = (r * 0.35, g * 0.35, b * 0.35, a)
            else:
                ca.data[i].color = (r * 0.16 + 0.012, g * 0.16 + 0.011, b * 0.16 + 0.014, 0.5)
        total_cov += int(covered.sum())
        print(f'   underlayer {o.name}: {int(covered.sum())}/{len(me.vertices)} covered verts darkened+shrunk')
    print(f'   underlayer total covered {total_cov}')

def smooth_colors(joined, iterations=4, lam=0.45):
    """Round-22 speckle fix: bake_colors samples pattern textures / painted
    vcol per-vertex BEFORE collapse decimation, so surviving neighbours can
    sit in different stripe bands -> speckled sleeves/forearms at phone
    zoom. Laplacian-smooth hue-rotatable (alpha<0.25) vertex colours on the
    joined mesh; shells share no edges so smoothing stays inside each shell,
    fixed skin/face/underlayer (alpha>=0.25) never touched."""
    me = joined.data
    ca = me.color_attributes.active_color
    if ca is None: return 0
    C = np.array([tuple(d.color) for d in ca.data], float)
    mask = C[:, 3] < 0.25
    if not mask.any(): return 0
    ev = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get('vertices', ev); edges = ev.reshape(-1, 2)
    keep = mask[edges[:, 0]] & mask[edges[:, 1]]
    edges = edges[keep]
    rgb = C[:, :3].copy()
    for _ in range(iterations):
        acc = np.zeros_like(rgb); cnt = np.zeros(len(rgb))
        np.add.at(acc, edges[:, 0], rgb[edges[:, 1]])
        np.add.at(acc, edges[:, 1], rgb[edges[:, 0]])
        np.add.at(cnt, edges[:, 0], 1); np.add.at(cnt, edges[:, 1], 1)
        mean = acc / np.maximum(cnt, 1)[:, None]
        rgb[mask] += lam * (mean[mask] - rgb[mask])
    for i in np.where(mask)[0]:
        ca.data[i].color = (float(rgb[i, 0]), float(rgb[i, 1]), float(rgb[i, 2]), float(C[i, 3]))
    print(f'   smooth_colors: {int(mask.sum())} verts, {iterations} iters')
    return int(mask.sum())


def build(role, out_dir):
    src = os.path.join(REPO, 'outfits/modeled', f'frank_{role}_3d.glb')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH'
              and any(m.type == 'ARMATURE' for m in o.modifiers) and o.vertex_groups]
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH' and o not in meshes: bpy.data.objects.remove(o, do_unlink=True)
    names = [o.name for o in meshes]
    if 'Hands' not in names and 'UniversalBody' in names:
        body = next(o for o in meshes if o.name == 'UniversalBody')
        hw = {}
        for gn in ('hand.L', 'hand.R'):
            g = body.vertex_groups.get(gn)
            if g:
                for v in body.data.vertices:
                    for ge in v.groups:
                        if ge.group == g.index: hw[v.index] = max(hw.get(v.index, 0), ge.weight)
        bpy.context.view_layer.objects.active = body
        for o in bpy.context.scene.objects: o.select_set(o == body)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='DESELECT')
        bpy.ops.object.mode_set(mode='OBJECT')
        thr = 0.35
        while sum(1 for w in hw.values() if w > thr) < 200 and thr > 0.05: thr -= 0.1
        print('hand split threshold', thr, sum(1 for w in hw.values() if w > thr))
        for v in body.data.vertices: v.select = hw.get(v.index, 0) > thr
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.separate(type='SELECTED')
        bpy.ops.object.mode_set(mode='OBJECT')
        hands = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and o not in meshes)
        hands.name = 'Hands'
        meshes.append(hands); names.append('Hands')
        print('split Hands from UniversalBody:', len(hands.data.vertices), 'verts')
    DELETE = ('cufflink','pearl','fret','peg','eyelet','keys_','cam_btn','cam_dial',
              'cam_lug','cam_af','red_dot','lens_tick','vest_film','vest_pen','_zip_l','_zip_r',
              'prop_guitar_dot','label_dot','badge_star','cap_star','cap_seam','seam_0','seam_-',
              'cap_strap','cap_snap','tag_line','seal_print','epaulette_bar','epaulette_stripe',
              'patch_bar','patch_star','badge_inset','badge_point','belt_loop','belt_pouch_snap',
              'pocket_pleat','trouser_crease','radio_grille','radio_key','radio_led','radio_bar',
              'flash_dot','flash_clip','flash_switch','_lace','lace0','lace1','lace2','aglet',
              'graphic_dot','patch_dot','logo_dot','_rivet','cap_logo_straw','emblem_straw')
    kept = []
    for obj in meshes:
        if role == 'photographer' and obj.name.startswith('strap'):
            # camera strap is a twisted band with 0.46-0.61-long needle tris
            # across the torso; it hides behind the vest, delete it outright
            bpy.data.objects.remove(obj, do_unlink=True)
        elif any(k in obj.name.lower() for k in DELETE):
            bpy.data.objects.remove(obj, do_unlink=True)
        else: kept.append(obj)
    print(f'deleted {len(meshes)-len(kept)} micro parts')
    meshes = kept
    total = 0; report = []
    for mi, obj in enumerate(list(meshes)):
        if obj.name == 'Frank':  # source UVs are a whole-body atlas; face.jpg needs cylindrical head UVs
            me = obj.data
            if not me.uv_layers: me.uv_layers.new(name='UVMap')
            uv = me.uv_layers.active.data
            for loop in me.loops:
                co = me.vertices[loop.vertex_index].co
                ang = math.degrees(math.atan2(co.x, -co.y))
                uv[loop.index].uv = (0.506 + 0.002684 * ang, max(2.228 * co.z - 1.380, 0.16))
        obj.data.calc_loop_triangles(); tris0 = len(obj.data.loop_triangles)
        alpha, target, rigid, off = classify(obj.name, tris0, names)
        if obj.name == 'Hands' and tris0 < target:
            # mitten hands split from the 14k UniversalBody: subdivide so the
            # simplified result still carries >=8k smooth hand tris
            subdivide_simple(obj)
            obj.data.calc_loop_triangles(); tris0 = len(obj.data.loop_triangles)
        if obj.name in ('Frank', 'Hands'):
            obj = meshopt_simplify(obj, arm, target, aggressive=(obj.name == 'Hands'))
            meshes[mi] = obj
            bake_colors(obj, alpha)
            obj.data.calc_loop_triangles(); tris = len(obj.data.loop_triangles)
        else:
            bake_colors(obj, alpha)
            # rigid pieces (hats/props/shoes) decimate plain; everything
            # spanning a joint keeps its joint rings (cuffs/hems/straps/
            # shoe shafts are rigid=False in classify for the same reason)
            protect = None if rigid else joint_protect_group(obj)
            tris = decimate(obj, target, protect=protect)
        bone = rigidify(obj) if rigid else None
        offset_verts(obj, off, ('hand.L', 'hand.R') if obj.name == 'UniversalBody' else ())
        total += tris
        report.append((obj.name, tris0, tris, alpha, bone))
    underlayer(meshes)
    underlayer(meshes, apron_pass=True)
    underlayer(meshes, sleeve_pass=True)  # round23 vest/jacket armhole
    # one material; body joins into crowd_<role>, each prop group into its own
    # prop_<group> skinned mesh (same armature/material) for state toggling
    mat = bpy.data.materials.new('crowd'); mat.use_nodes = True
    mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (1, 1, 1, 1)
    for obj in meshes:
        obj.data.materials.clear(); obj.data.materials.append(mat)
    buckets = {}
    for obj in meshes:
        buckets.setdefault(prop_group(role, obj.name) or 'body', []).append(obj)
    def join_bucket(objs, name, smooth=False):
        for o in bpy.context.scene.objects: o.select_set(o in objs)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1: bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = name; joined.data.name = name
        try: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(42))
        except Exception as e: print('shade_smooth_by_angle failed', name, e)
        if smooth:
            smooth_weights(joined)
        # clean weights: top-4, drop dust, renormalise
        for v in joined.data.vertices:
            gs = sorted(((ge.weight, ge.group) for ge in v.groups if ge.weight > 0.004), reverse=True)[:4]
            for ge in list(v.groups): joined.vertex_groups[ge.group].remove([v.index])
            ssum = sum(w for w, _ in gs) or 1.0
            for w, gi in gs: joined.vertex_groups[gi].add([v.index], w / ssum, 'REPLACE')
        joined.data.calc_loop_triangles()
        print(f'   bucket {name}: {len(objs)} objs, {len(joined.data.loop_triangles)} tris')
        return joined
    joined = join_bucket(buckets.pop('body'), f'crowd_{role}', smooth=True)
    smooth_colors(joined)
    # post-join paint fixes (collapse decimation would wash these out if
    # painted per-object): fashionclerk blazer has no inner shirt, so the
    # dark body read as a black triangle chest hole -> cream shirt paint in
    # the opening box (behind the lapels, in front of the torso core);
    # bartender/businessman grafted-body feet are dark dress shoes, but the
    # skin blend in bake_colors lightens them to bare feet -> repaint dark.
    _ca = joined.data.color_attributes.active_color
    for v in joined.data.vertices:
        if role == 'fashionclerk' and 0.42 < v.co.z < 0.63 and abs(v.co.x) < 0.052 and -0.10 < v.co.y < -0.065:
            _ca.data[v.index].color = (0.72, 0.66, 0.56, 0.5)
        if role in ('bartender', 'businessman') and v.co.z < 0.06:
            _ca.data[v.index].color = (0.04, 0.03, 0.022, 0.5)
    prop_joined = [join_bucket(objs, f'prop_{group}') for group, objs in sorted(buckets.items())]
    me = joined.data; ca = me.color_attributes.active_color; uv = me.uv_layers.active.data
    for poly in me.polygons:
        if all(ca.data[me.loops[li].vertex_index].color[3] > 0.75 for li in poly.loop_indices):
            us = [uv[li].uv[0] for li in poly.loop_indices]
            if max(us) - min(us) > 0.5:
                for li in poly.loop_indices:
                    if uv[li].uv[0] < 0.5: uv[li].uv = (uv[li].uv[0] + 1.0, uv[li].uv[1])
    # keep only the contract clips
    keep = ROLES[role]
    for act in list(bpy.data.actions):
        if act.name not in keep: bpy.data.actions.remove(act)
    if arm.animation_data:
        arm.animation_data.action = bpy.data.actions.get('idle')
        for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
    joined.data.calc_loop_triangles()
    print(f'== {role}: {total} tris joined={len(joined.data.loop_triangles)} verts={len(joined.data.vertices)}')
    for r in sorted(report, key=lambda r: -r[2])[:14]: print('   ', r)
    for o in list(bpy.context.scene.objects):
        if o is not arm and o is not joined and o not in prop_joined: bpy.data.objects.remove(o, do_unlink=True)
    os.makedirs(out_dir, exist_ok=True)
    tmp = os.path.join(out_dir, f'{role}.raw.glb')
    bpy.ops.export_scene.gltf(filepath=tmp, export_format='GLB', export_yup=True,
        export_apply=False, export_animations=True, export_animation_mode='ACTIONS',
        export_skins=True, export_materials='EXPORT', export_texcoords=True,
        export_normals=True, export_tangents=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    # round-13: subdivide arm spike tris in the joined crowd mesh before
    # packing (decimation collapses cuff/armpit rings into fringe tris;
    # source-side subdivision is decimated away, so it must happen here)
    subprocess.run([sys.executable,
                    os.path.join(REPO, 'tools', 'subdivide_arm_spikes.py'),
                    tmp], check=True)
    final = os.path.join(out_dir, f'{role}.glb')
    gltfpack = os.environ.get('GLTFPACK') or shutil.which('gltfpack')
    if not gltfpack: raise SystemExit('gltfpack not found: set GLTFPACK=/path/to/gltfpack (meshoptimizer)')
    # -kv keep UVs (face shader needs them though material is untextured), -kn keep bone names,
    # -vpf float positions (quantised positions put a transform on the skinned node,
    # which three.js skinning then applies twice; meshopt still compresses them well),
    # -vtf float UVs (quantised UVs would need a texture transform the shader cannot see)
    subprocess.run([gltfpack, '-c', '-cc', '-kv', '-kn', '-vtf', '-vpf', '-i', tmp, '-o', final], check=True)
    os.remove(tmp)
    print(f'   {final} {os.path.getsize(final)//1024} KB')
    return arm, joined, total

# ---------- sheet render (software rasteriser, mirrors crowdMat) ----------
def pose_mesh(arm, joined, clip, frac):
    act = bpy.data.actions[clip]
    arm.animation_data.action = act
    try: arm.animation_data.action_slot = act.slots[0]
    except Exception: pass
    f0, f1 = act.frame_range
    bpy.context.scene.frame_set(int(round(f0 + (f1 - f0) * frac)))
    dg = bpy.context.evaluated_depsgraph_get()
    ev = joined.evaluated_get(dg); me = ev.to_mesh()
    me.calc_loop_triangles()
    verts = np.array([tuple(ev.matrix_world @ v.co) for v in me.vertices])
    ca = me.color_attributes.active_color
    cols = np.array([tuple(d.color) for d in ca.data]) if ca and ca.domain == 'POINT' \
        else np.tile([0.8, 0.8, 0.8, 0.5], (len(me.vertices), 1))
    uvdata = me.uv_layers.active.data if me.uv_layers else None
    tris, tcol, tuv, tnorm = [], [], [], []
    me.calc_loop_triangles()
    # loop normals
    cn = np.zeros((len(me.loops), 3))
    try:
        me.corner_normals.foreach_get('vector', cn.ravel())
    except Exception:
        for p in me.polygons:
            for li in p.loop_indices: cn[li] = p.normal
    for tri in me.loop_triangles:
        tris.append([me.loops[li].vertex_index for li in tri.loops])
        tcol.append([cols[me.loops[li].vertex_index] for li in tri.loops])
        tuv.append([tuple(uvdata[li].uv) if uvdata else (0, 0) for li in tri.loops])
        tnorm.append([cn[li] for li in tri.loops])
    ev.to_mesh_clear()
    return verts, np.array(tris), np.array(tcol), np.array(tuv), np.array(tnorm)


C_RASTER = r"""
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
static float *rd(FILE*f,size_t n){float*b=malloc(n*4);if(fread(b,4,n,f)!=n){fprintf(stderr,"short read\n");exit(1);}return b;}
int main(int argc,char**argv){
  // dump face.ppm-out camx camy camz tx ty tz frame_h size hue
  FILE*f=fopen(argv[1],"rb"); int nv,nt; fread(&nv,4,1,f); fread(&nt,4,1,f);
  float*verts=rd(f,nv*3); unsigned*tris=malloc(nt*12); fread(tris,4,nt*3,f);
  float*cols=rd(f,nt*12); float*uvs=rd(f,nt*6); float*norms=rd(f,nt*9); fclose(f);
  FILE*ff=fopen(argv[2],"rb"); int fw,fh; fread(&fw,4,1,ff); fread(&fh,4,1,ff);
  float*face=rd(ff,fw*fh*3); fclose(ff);
  double cam[3],tgt[3]; for(int i=0;i<3;i++){cam[i]=atof(argv[4+i]);tgt[i]=atof(argv[7+i]);}
  double frame_h=atof(argv[10]); int S=atoi(argv[11]); double hue=atof(argv[12]);
  double fwd[3],right[3],up[3];
  for(int i=0;i<3;i++)fwd[i]=tgt[i]-cam[i];
  double dist=sqrt(fwd[0]*fwd[0]+fwd[1]*fwd[1]+fwd[2]*fwd[2]);
  for(int i=0;i<3;i++)fwd[i]/=dist;
  right[0]=fwd[1]*1-fwd[2]*0; right[1]=fwd[2]*0-fwd[0]*1; right[2]=fwd[0]*0-fwd[1]*0;
  double rl=sqrt(right[0]*right[0]+right[1]*right[1]+right[2]*right[2]);
  for(int i=0;i<3;i++)right[i]/=rl;
  up[0]=right[1]*fwd[2]-right[2]*fwd[1]; up[1]=right[2]*fwd[0]-right[0]*fwd[2]; up[2]=right[0]*fwd[1]-right[1]*fwd[0];
  double focal=dist/(frame_h/2);
  float*px=malloc(nv*4),*py=malloc(nv*4),*dep=malloc(nv*4);
  for(int i=0;i<nv;i++){
    double rel[3]; for(int k=0;k<3;k++)rel[k]=verts[i*3+k]-tgt[k];
    double x=rel[0]*right[0]+rel[1]*right[1]+rel[2]*right[2];
    double y=rel[0]*up[0]+rel[1]*up[1]+rel[2]*up[2];
    double z=rel[0]*fwd[0]+rel[1]*fwd[1]+rel[2]*fwd[2];
    double d=dist+z; dep[i]=d;
    px[i]=(x/d*focal*0.5+0.5)*S; py[i]=(0.5-y/d*focal*0.5)*S;
  }
  float*img=malloc(S*S*12); float*zb=malloc(S*S*4);
  for(int i=0;i<S*S;i++){img[i*3]=0.82;img[i*3+1]=0.86;img[i*3+2]=0.90;zb[i]=1e9;}
  double light[3]={-0.45,-0.55,0.75}; double ll=sqrt(0.45*0.45+0.55*0.55+0.75*0.75);
  for(int i=0;i<3;i++)light[i]/=ll;
  double ch=cos(hue),sh=sin(hue);
  for(int t=0;t<nt;t++){
    double p[3][2],dd[3];
    for(int k=0;k<3;k++){int vi=tris[t*3+k];p[k][0]=px[vi];p[k][1]=py[vi];dd[k]=dep[vi];}
    double mnx=fmin(p[0][0],fmin(p[1][0],p[2][0])),mxx=fmax(p[0][0],fmax(p[1][0],p[2][0]));
    double mny=fmin(p[0][1],fmin(p[1][1],p[2][1])),mxy=fmax(p[0][1],fmax(p[1][1],p[2][1]));
    int x0=fmax(0,floor(mnx)),x1=fmin(S-1,ceil(mxx)),y0=fmax(0,floor(mny)),y1=fmin(S-1,ceil(mxy));
    double den=(p[1][1]-p[2][1])*(p[0][0]-p[2][0])+(p[2][0]-p[1][0])*(p[0][1]-p[2][1]);
    if(fabs(den)<1e-9)continue;
    for(int yy=y0;yy<=y1;yy++)for(int xx=x0;xx<=x1;xx++){
      double w0=((p[1][1]-p[2][1])*(xx-p[2][0])+(p[2][0]-p[1][0])*(yy-p[2][1]))/den;
      double w1=((p[2][1]-p[0][1])*(xx-p[2][0])+(p[0][0]-p[2][0])*(yy-p[2][1]))/den;
      double w2=1-w0-w1;
      if(w0<-0.001||w1<-0.001||w2<-0.001)continue;
      double iw0=w0/dd[0],iw1=w1/dd[1],iw2=w2/dd[2],is=iw0+iw1+iw2;
      double d=1.0/is; int idx=yy*S+xx;
      if(d>=zb[idx])continue;
      double W[3]={iw0/is,iw1/is,iw2/is};
      double col[4]={0,0,0,0},uv[2]={0,0},nor[3]={0,0,0};
      for(int k=0;k<3;k++){
        for(int c=0;c<4;c++)col[c]+=W[k]*cols[(t*3+k)*4+c];
        for(int c=0;c<2;c++)uv[c]+=W[k]*uvs[(t*3+k)*2+c];
        for(int c=0;c<3;c++)nor[c]+=W[k]*norms[(t*3+k)*3+c];
      }
      double nl=sqrt(nor[0]*nor[0]+nor[1]*nor[1]+nor[2]*nor[2]); if(nl<1e-9)nl=1;
      double lam=(nor[0]*light[0]+nor[1]*light[1]+nor[2]*light[2])/nl; if(lam<0)lam=-lam*0.25;
      double base[3]={col[0],col[1],col[2]};
      if(col[3]>0.75){
        double u=uv[0]-floor(uv[0]),v=uv[1]-floor(uv[1]);
        int fu=fmin(fw-1,(int)(u*fw)),fv=fmin(fh-1,(int)(v*fh));
        for(int c=0;c<3;c++)base[c]=face[(fv*fw+fu)*3+c];
      }else if(col[3]<0.25&&hue!=0){
        double k=0.57735,dot=k*(base[0]+base[1]+base[2]);
        double cx=k*(base[2]-base[1]),cy=k*(base[0]-base[2]),cz=k*(base[1]-base[0]);
        double r=base[0]*ch+cx*sh+k*dot*(1-ch),g=base[1]*ch+cy*sh+k*dot*(1-ch),b=base[2]*ch+cz*sh+k*dot*(1-ch);
        base[0]=fmax(r,0);base[1]=fmax(g,0);base[2]=fmax(b,0);
      }
      double shade=0.42+0.78*lam+0.24;
      zb[idx]=d;
      for(int c=0;c<3;c++){
        double v=base[c]*shade; if(v>1)v=1; if(v<0)v=0;
        img[idx*3+c]=v<=0.0031308?v*12.92:1.055*pow(v,1/2.4)-0.055;
      }
    }
  }
  FILE*o=fopen(argv[3],"wb"); fprintf(o,"P6\n%d %d\n255\n",S,S);
  for(int i=0;i<S*S*3;i++){unsigned char b=img[i]*255;fwrite(&b,1,1,o);}
  fclose(o); return 0;
}
"""
_raster_bin = None
def raster(verts, tris, cols, uvs, norms, cam, target, frame_h, size=560, face=None, hue=0.0):
    global _raster_bin
    import tempfile, struct
    from PIL import Image
    if _raster_bin is None:
        import hashlib
        tag = hashlib.md5(C_RASTER.encode()).hexdigest()[:8]
        src = os.path.join(tempfile.gettempdir(), f'crowd_raster_{tag}.c')
        _raster_bin = os.path.join(tempfile.gettempdir(), f'crowd_raster_{tag}')
        if not os.path.exists(_raster_bin):
            open(src, 'w').write(C_RASTER)
            subprocess.run(['cc', '-O2', '-o', _raster_bin, src, '-lm'], check=True)
    tmp = tempfile.mkdtemp()
    dump = os.path.join(tmp, 'mesh.bin')
    with open(dump, 'wb') as f:
        f.write(struct.pack('<ii', len(verts), len(tris)))
        f.write(verts.astype('<f4').tobytes()); f.write(tris.astype('<u4').tobytes())
        f.write(cols.astype('<f4').tobytes()); f.write(uvs.astype('<f4').tobytes())
        f.write(norms.astype('<f4').tobytes())
    face_bin = os.path.join(tmp, 'face.bin')
    with open(face_bin, 'wb') as f:
        f.write(struct.pack('<ii', face.shape[1], face.shape[0]))
        f.write(face.astype('<f4').tobytes())
    out = os.path.join(tmp, 'view.ppm')
    subprocess.run([_raster_bin, dump, face_bin, out] +
                   [str(x) for x in cam] + [str(x) for x in target] +
                   [str(frame_h), str(size), str(hue)], check=True)
    img = np.asarray(Image.open(out).convert('RGB'))
    shutil.rmtree(tmp, ignore_errors=True)
    return img

def sheet(role, arm, joined, out_png):
    from PIL import Image, ImageDraw
    face_path = os.path.join(REPO, 'street/chars/crowd/face.jpg')
    face = np.asarray(Image.open(face_path).convert('RGB'), dtype=np.float64) / 255.0
    face = np.where(face <= 0.04045, face / 12.92, ((face + 0.055) / 1.055) ** 2.4)
    face = face[::-1]  # uv v=0 at bottom
    occ = OCC[role][0]
    views = []
    def add(label, clip, frac, cam, target, fh):
        v, t, c, u, n = pose_mesh(arm, joined, clip, frac)
        views.append((label, raster(v, t, c, u, n, cam, target, fh, face=face)))
    add('front idle', 'idle', 0.2, (0, -2.6, 0.55), (0, 0, 0.5), 1.18)
    add('side idle', 'idle', 0.2, (2.6, 0, 0.55), (0, 0, 0.5), 1.18)
    add('back idle', 'idle', 0.2, (0, 2.6, 0.55), (0, 0, 0.5), 1.18)
    add('walk', 'walk', 0.3, (-1.6, -2.1, 0.6), (0, 0, 0.5), 1.18)
    add('wave', 'wave', 0.45, (0.5, -2.5, 0.65), (0, 0, 0.52), 1.18)
    add(occ, occ, 0.5, (-1.1, -2.3, 0.65), (0, 0, 0.5), 1.18)
    v, t, c, u, n = pose_mesh(arm, joined, occ, 0.5)
    views.append(('hue-rotated ' + occ, raster(v, t, c, u, n, (0, -2.6, 0.55), (0, 0, 0.5), 1.18, face=face, hue=2.2)))
    add('face close', 'idle', 0.2, (0.12, -0.95, 0.86), (0, 0, 0.82), 0.46)
    add('hands/prop ' + occ, occ, 0.5, (-0.55, -1.15, 0.55), (0, -0.05, 0.42), 0.62)
    for extra in OCC[role][1:]:  # waiter: order/placefood/serve prop sets
        add(extra, extra, 0.5, (-1.1, -2.3, 0.65), (0, 0, 0.5), 1.18)
    S = views[0][1].shape[0]; cols_n = 4; rows = math.ceil(len(views) / cols_n)
    sheet_img = Image.new('RGB', (cols_n * S, rows * (S + 26)), (24, 26, 32))
    dr = ImageDraw.Draw(sheet_img)
    for i, (label, im) in enumerate(views):
        x, y = (i % cols_n) * S, (i // cols_n) * (S + 26)
        sheet_img.paste(Image.fromarray(im), (x, y + 26))
        dr.text((x + 8, y + 6), f'{role}  {label}', fill=(240, 240, 240))
    sheet_img.save(out_png)
    print('sheet', out_png)

if __name__ == '__main__':
    sheet_path = sys.argv[sys.argv.index('--sheet') + 1] if '--sheet' in sys.argv else None
    out_dir = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else os.path.join(REPO, 'street/chars/crowd')
    skip = {sheet_path, out_dir}
    args = [a for a in sys.argv[1:] if not a.startswith('--') and a not in skip]
    for role in (args or list(ROLES)):
        arm, joined, total = build(role, out_dir)
        if sheet_path:
            p = sheet_path if len(args) == 1 else os.path.join(sheet_path, f'{role}.png')
            sheet(role, arm, joined, p)
