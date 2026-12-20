#!/usr/bin/env python3
"""Pianist arm/torso mesh fix (2026-12-20, Frank: NPC mesh fixed except
the pianist, "maybe because of his posture").

Root cause: he is the only role whose sleeve is a coarse 127-vert tube
(coat_sleeve_L/R, 240 tris; every other full-length sleeve is 502-1944
verts) and whose occupation pose holds both elbows bent with hands
forward on the keys. Sleeve vs UniversalBody weight L1 is the worst of
any role (median 0.98), so in `play` the tube drops below/behind the
arm shell: doubled black arm, skin patch torn at the cuff, UB arm
visible over 6.6-8.1k px of a 620px front torso crop in the shipped
GLB (idle: 252 px). The standard fix_arm_shells --no-transfer pass was
excluded for him in 5b546ce: black-on-black recolour does nothing (UB
arm paint is already .013,.013,.018) and its offsets worsened the
hand-gap metric (play gapD .0020 -> .0032). Torso likewise: coat front
edge (x ~.05-.065, z .093-.101) intersects shirt/shirt_front at the
same x/z, so black teeth tear across the white bib, and white shirt
specks through the coat back/side.

Fix, in outfits/modeled/frank_pianist_3d.glb only (head/hands/face
untouched; hand centroids in `play` move <0.3mm, keys contact kept):
  1. Graft fashionclerk blazer_sleeve geometry+weights (525 verts, same
     bind bounds/rig as coat_sleeve, already +1mm from fix_arm_shells)
     into coat_sleeve_L/R, expanded a further +5mm along normals,
     keeping the tailcoat material. A denser tube whose weights bend
     with the elbow instead of lagging below it.
  2. Layer separation tuned for the seated pose: coat/yoke/collar/
     lapels/tails/shoulder caps +4mm, shirt -3mm, trousers +1.2mm,
     UniversalBody -1.2mm feathered off hands (x2.5) and neck so the
     wrist/hand interface does not open (play gapD improves).
  3. shirt_front widened x1.35 and +3mm out, so the white bib edge
     sits cleanly in front of the coat opening instead of intersecting
     it tooth-by-tooth.
Then repack the shipped copy the round-22 staff way:
  python3 tools/shrink_covered_body.py outfits/modeled/frank_pianist_3d.glb /tmp/pianist.glb
  gltfpack -cc -kn -i /tmp/pianist.glb -o street/chars/pianist.glb
Idempotent via extras.pianistArmFix. Run: python3 tools/fix_pianist.py
"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import load, acc, Editor, prim, joint_names, REPO

SLEEVE_EXPAND = 0.005
COAT_EXPAND = 0.004
SHIRT_SHRINK = 0.003
SHIRT_FRONT_EXPAND = 0.003
SHIRT_FRONT_WIDEN = 1.35
TROUSER_EXPAND = 0.0012
UB_SHRINK = 0.0012


def fix(path=None, donor_path=None):
    path = path or os.path.join(REPO, 'outfits/modeled/frank_pianist_3d.glb')
    donor_path = donor_path or os.path.join(
        REPO, 'outfits/modeled/frank_fashionclerk_3d.glb')
    j, buf = load(path)
    if (j.get('extras') or {}).get('pianistArmFix'):
        print(os.path.basename(path), 'already fixed, skip')
        return
    dj, dbuf = load(donor_path)
    ed = Editor(j, buf)
    nodes = [(nd, j['meshes'][nd['mesh']]['primitives'][0])
             for nd in j['nodes'] if 'mesh' in nd and 'skin' in nd]
    ub_nd, ub_pr = next((nd, pr) for nd, pr in nodes
                        if nd.get('name') == 'UniversalBody')
    joints = joint_names(j, ub_nd)
    # UniversalBody shrink, feathered off hands/neck (positions only;
    # head/hands themselves are not decimated or reweighted).
    from fix_arm_shells import dense
    jidx = {n: i for i, n in enumerate(joints)}
    D = dense(j, buf, ub_nd, ub_pr, jidx)
    handw = D[:, [i for i, n in enumerate(joints)
                  if n.startswith('hand.')]].sum(1)
    neckw = D[:, [i for i, n in enumerate(joints)
                  if n.startswith(('head', 'neck'))]].sum(1)
    pos = acc(j, buf, ub_pr['attributes']['POSITION']).astype(float)
    nrm = acc(j, buf, ub_pr['attributes']['NORMAL']).astype(float)
    shrink = UB_SHRINK * np.clip(1 - handw * 2.5, 0, 1) * \
        np.clip(1 - neckw * 2, 0, 1)
    ub_pr['attributes']['POSITION'] = ed.add_accessor(
        (pos - nrm * shrink[:, None]).astype(np.float32))
    for nd, pr in nodes:
        name = nd.get('name') or ''
        if name == 'UniversalBody':
            continue
        if name in ('coat_sleeve_L', 'coat_sleeve_R'):
            side = name[-1]
            dnd, dpr = prim(dj, 'blazer_sleeve_' + side)
            djoints = joint_names(dj, dnd)
            dpos = acc(dj, dbuf, dpr['attributes']['POSITION']).astype(float)
            dnrm = acc(dj, dbuf, dpr['attributes']['NORMAL']).astype(float)
            pr['attributes']['POSITION'] = ed.add_accessor(
                (dpos + dnrm * SLEEVE_EXPAND).astype(np.float32))
            pr['attributes']['NORMAL'] = ed.add_accessor(
                dnrm.astype(np.float32))
            if 'TEXCOORD_0' in dpr['attributes']:
                pr['attributes']['TEXCOORD_0'] = ed.add_accessor(
                    acc(dj, dbuf,
                        dpr['attributes']['TEXCOORD_0']).astype(np.float32))
            J = acc(dj, dbuf, dpr['attributes']['JOINTS_0']).astype(int)
            remap = np.array([joints.index(djoints[k])
                              if djoints[k] in joints else 0
                              for k in range(len(djoints))])
            pr['attributes']['JOINTS_0'] = ed.add_accessor(
                remap[J].astype(np.uint8))
            pr['attributes']['WEIGHTS_0'] = ed.add_accessor(
                acc(dj, dbuf,
                    dpr['attributes']['WEIGHTS_0']).astype(np.float32))
            pr['indices'] = ed.add_accessor(
                acc(dj, dbuf, dpr['indices']).ravel().astype(np.uint32))
            print(name, 'grafted blazer_sleeve_' + side, len(dpos), 'verts')
            continue
        off = None
        if name in ('coat', 'coat_yoke', 'coat_collar') or \
                name.startswith(('coat_lapel', 'coat_tail', 'coat_shoulder')):
            off = COAT_EXPAND
        elif name == 'shirt':
            off = -SHIRT_SHRINK
        elif name == 'shirt_front':
            off = SHIRT_FRONT_EXPAND
        elif name.startswith('trouser_leg') or name == 'trouser_hips':
            off = TROUSER_EXPAND
        if off is None:
            continue
        gpos = acc(j, buf, pr['attributes']['POSITION']).astype(float)
        gnrm = acc(j, buf, pr['attributes']['NORMAL']).astype(float)
        if name == 'shirt_front':
            gpos = gpos.copy()
            gpos[:, 0] *= SHIRT_FRONT_WIDEN
        pr['attributes']['POSITION'] = ed.add_accessor(
            (gpos + gnrm * off).astype(np.float32))
    j.setdefault('extras', {})['pianistArmFix'] = \
        '2026-12-20 blazer-sleeve graft + seated layer separation'
    ed.save(path)
    print('fixed', path)


if __name__ == '__main__':
    fix()
