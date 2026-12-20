#!/usr/bin/env python3
"""Arm shell poke-through fix for NPC source GLBs (2026-12-20, Frank screenshot:
giftclerk cream patch torn through green sleeve, businessman skin streaks on
navy suit, most NPCs all the time).

Root cause (staff audit ~/workspace/2026christmas-npc-arm-mesh/staff-report.md):
UniversalBody arm shell sits ~1mm under the sleeve shell in bind, but their
skin weights differ (L1 median 0.28-0.98), so bending elbow/shoulder crosses
the shells and the coarse inner shell slices out as torn skin streaks. Staff
full models had zero layer separation; crowd had only +-1.4mm.

Fix, per outfits/modeled/frank_<role>_3d.glb (heroes/santa/caroler untouched):
  1. Weight transfer sleeve -> UniversalBody arm: covered UB verts copy joint
     weights from the nearest same-side sleeve vert, feathered by bind
     distance and hand weight, so both shells deform together.
  2. Layer separation: UB -2.2mm along normals (feathered off exposed
     forearm / hand / neck), sleeve +1.8mm, outer torso garment +1.2mm,
     inner shirt/tee -1.5mm.
  3. Recolour covered UB arm vertex colour to the sleeve base colour
     (material factor or texture median), so any residual sliver or armhole
     fill reads as sleeve, not skin. Exposed forearms keep skin.
Then repack staff street/chars/*.glb (gltfpack -cc -kn) and rebuild crowd
(tools/build_crowd.py). Idempotent via extras.armShellFix marker.
Run: python3 tools/fix_arm_shells.py [role ...]
"""
import os, sys, glob, io
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import load, acc, Editor, REPO

ARM = ('shoulder', 'upper_arm', 'forearm', 'forearm_twist')
OUTER = ('jacket', 'blazer', 'hoodie', 'flannel', 'polo', 'sweater', 'vest',
         'coat', 'chef_coat', 'striped_shirt', 'uniform')
INNER = ('shirt', 'tee', 'turtleneck')

def dense(j, buf, nd, pr, joint_index):
    at = pr['attributes']
    J = acc(j, buf, at['JOINTS_0']).astype(int)
    W = acc(j, buf, at['WEIGHTS_0']).astype(float)
    names = [j['nodes'][x].get('name') or '' for x in j['skins'][nd['skin']]['joints']]
    D = np.zeros((len(J), len(joint_index)))
    for k in range(4):
        cols = np.array([joint_index.get(names[c], -1) for c in J[:, k]])
        ok = cols >= 0
        D[np.arange(len(J))[ok], cols[ok]] += W[ok, k]
    s = D.sum(1, keepdims=True)
    return D / np.maximum(s, 1e-9)

def top4(D):
    top = np.argsort(-D, axis=1)[:, :4]
    w = np.take_along_axis(D, top, 1)
    w[w < 0.004] = 0
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    return top.astype(np.uint8), w.astype(np.float32)

def sleeve_base_colour(j, buf, pr):
    if 'material' not in pr:
        return None
    m = j['materials'][pr['material']]
    pbr = m.get('pbrMetallicRoughness', {})
    if 'baseColorFactor' in pbr:
        return np.array(pbr['baseColorFactor'][:3], float)
    tex = pbr.get('baseColorTexture')
    if not tex:
        return None
    img = j['images'][j['textures'][tex['index']]['source']]
    if 'bufferView' not in img:
        return None
    bv = j['bufferViews'][img['bufferView']]
    data = buf[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    try:
        from PIL import Image
        px = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'),
                        dtype=float).reshape(-1, 3) / 255.0
    except Exception:
        return None
    lum = px @ [0.2126, 0.7152, 0.0722]
    keep = px[(lum >= np.percentile(lum, 15)) & (lum <= np.percentile(lum, 85))]
    if len(keep) == 0:
        keep = px
    srgb = np.median(keep, axis=0)
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)

RECOLOUR_ONLY = False
NO_TRANSFER = False

def fix_file(path):
    j, buf = load(path)
    if (j.get('extras') or {}).get('armShellFix') and not RECOLOUR_ONLY:
        print(os.path.basename(path), 'already fixed, skip')
        return
    nodes = [(nd, j['meshes'][nd['mesh']]['primitives'][0])
             for nd in j['nodes'] if 'mesh' in nd and 'skin' in nd]
    ub = next(((nd, pr) for nd, pr in nodes if nd.get('name') == 'UniversalBody'), None)
    if not ub:
        print(os.path.basename(path), 'no UniversalBody, skip')
        return
    sleeves = [(nd, pr) for nd, pr in nodes
               if any(k in (nd.get('name') or '').lower()
                      for k in ('sleeve', 'rolled_cuff'))]
    if not sleeves:
        print(os.path.basename(path), 'no sleeve shell, skip')
        return
    nd, pr = ub
    joints = [j['nodes'][x].get('name') or '' for x in j['skins'][nd['skin']]['joints']]
    jidx = {n: i for i, n in enumerate(joints)}
    pos = acc(j, buf, pr['attributes']['POSITION']).astype(float)
    nrm = acc(j, buf, pr['attributes']['NORMAL']).astype(float)
    D = dense(j, buf, nd, pr, jidx)
    armw = D[:, [i for i, n in enumerate(joints)
                 if n.rpartition('.')[0] in ARM]].sum(1)
    handw = D[:, [i for i, n in enumerate(joints)
                  if n.startswith('hand.')]].sum(1)
    neckw = D[:, [i for i, n in enumerate(joints)
                  if n.startswith(('head', 'neck'))]].sum(1)
    # sleeve pool per side
    pools = {}
    base_col = None
    for snd, spr in sleeves:
        spos = acc(j, buf, spr['attributes']['POSITION']).astype(float)
        sD = dense(j, buf, snd, spr, jidx)
        for side in (1, -1):
            m = np.sign(spos[:, 0]) == side
            if m.sum() < 10:
                m = np.ones(len(spos), bool)
            pools.setdefault(side, []).append((spos[m], sD[m]))
        if base_col is None and 'cuff' not in (snd.get('name') or '').lower():
            base_col = sleeve_base_colour(j, buf, spr)
    dist = np.full(len(pos), 9.9)
    nearD = D.copy()
    for side in (1, -1):
        if side not in pools:
            continue
        sp = np.vstack([p for p, _ in pools[side]])
        sD = np.vstack([d for _, d in pools[side]])
        m = np.sign(pos[:, 0]) == side
        d, ii = cKDTree(sp).query(pos[m])
        dist[m] = d
        nearD[m] = sD[ii]
    covered = (armw > 0.35) & (np.abs(pos[:, 0]) > 0.075) & (pos[:, 1] > 0.30)
    feather = np.clip(1.0 - dist / 0.025, 0, 1) * np.clip(1.0 - handw / 0.35, 0, 1)
    f = np.where(covered, feather, 0.0)[:, None]
    if RECOLOUR_ONLY or NO_TRANSFER:
        f[:] = 0
    D2 = D * (1 - f) + nearD * f
    D2 /= np.maximum(D2.sum(1, keepdims=True), 1e-9)
    # layer separation
    exposed_fore = (armw > 0.35) & (dist > 0.025) & (pos[:, 1] < 0.48)
    shrink = np.full(len(pos), 0.0012)
    shrink[exposed_fore] = 0.0004
    shrink *= np.clip(1.0 - handw * 2, 0, 1) * np.clip(1.0 - neckw * 2, 0, 1)
    if RECOLOUR_ONLY:
        shrink[:] = 0
    pos2 = pos - nrm * shrink[:, None]
    ed = Editor(j, buf)
    top, w = top4(D2)
    pr['attributes']['JOINTS_0'] = ed.add_accessor(top)
    pr['attributes']['WEIGHTS_0'] = ed.add_accessor(w)
    pr['attributes']['POSITION'] = ed.add_accessor(pos2.astype(np.float32))
    recoloured = 0
    if base_col is not None and 'COLOR_0' in pr['attributes']:
        col = acc(j, buf, pr['attributes']['COLOR_0']).astype(float).copy()
        full = any(r in os.path.basename(path) for r in
                   ('security', 'businessman', 'fashionclerk', 'giftclerk',
                    'student', 'hipster', 'pianist'))
        m = covered & ((dist < 0.020) | (pos[:, 1] > 0.42) | full) & \
            (handw < (0.85 if full else 0.2))
        # COLOR_0 multiplies BodyPaint texture; store sleeve colour in the
        # same linear space the crowd bake reads as vertex colour.
        col[m, :3] = np.clip(base_col, 0.01, 1.0)
        recoloured = int(m.sum())
        pr['attributes']['COLOR_0'] = ed.add_accessor(col.astype(np.float32))
    # garment shells out / inner shells in
    names = [(nd.get('name') or '').lower() for nd, _ in nodes]
    has_outer = any(n.startswith(OUTER) for n in names)
    moved = []
    for gnd, gpr in nodes:
        name = (gnd.get('name') or '').lower()
        if name == 'universalbody' or name.startswith('prop_'):
            continue
        if any(k in name for k in ('sleeve', 'rolled_cuff')):
            off = 0.0010
        elif name.startswith(INNER) and has_outer:
            off = -0.0010
        elif name.startswith(OUTER):
            off = 0.0008
        elif name.startswith('trouser'):
            off = 0.0006
        else:
            continue
        if RECOLOUR_ONLY:
            continue
        gp = acc(j, buf, gpr['attributes']['POSITION']).astype(float)
        gn = acc(j, buf, gpr['attributes']['NORMAL']).astype(float)
        gpr['attributes']['POSITION'] = ed.add_accessor(
            (gp + gn * off).astype(np.float32))
        moved.append((gnd.get('name'), off))
    j.setdefault('extras', {})['armShellFix'] = '2026-12-20 weight-transfer+offset+recolour'
    ed.save(path)
    print(os.path.basename(path), 'covered', int(covered.sum()),
          'transferred', int((f[:, 0] > 0.05).sum()),
          'recoloured', recoloured, 'base', None if base_col is None else
          np.round(base_col, 3).tolist(), 'shells', len(moved))

if __name__ == '__main__':
    roles = [a for a in sys.argv[1:] if not a.startswith('--')]
    RECOLOUR_ONLY = '--recolour-only' in sys.argv
    NO_TRANSFER = '--no-transfer' in sys.argv
    if roles:
        paths = [os.path.join(REPO, 'outfits/modeled', f'frank_{r}_3d.glb')
                 for r in roles]
    else:
        paths = sorted(glob.glob(os.path.join(REPO, 'outfits/modeled/frank_*_3d.glb')))
        paths = [p for p in paths if 'with_hands' not in p]
    for p in paths:
        fix_file(p)
