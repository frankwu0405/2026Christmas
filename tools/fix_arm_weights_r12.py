#!/usr/bin/env python3
"""Round-12 NPC arm residue fix: targeted weight smoothing.

Round 11 smoothed the whole arm/shoulder region once; residue remains
where the gradient is still too steep for the poses actually played
(wave clip, occupation clips, runtime cheer/photo/clap procs that raise
the upper arm 2.55-2.7 rad on idle): santa/caroler wave 95/96 arm spike
tris, streetwear wave 91 (idle 37, elbow), bobavendor wave 71,
photographer shoot 77, cinema cuff-hem fringe 12 in every clip.

Method (per source GLB, repeat passes until counts plateau):
  pose battery = every clip except jump (9 samples) + cheer/photo/clap/
  sit/hold/aimCam procs on idle; mark verts of arm spike tris
  (posed edge > 0.02, stretch > 2x) plus weight-cliff edge verts
  (adjacent L1 > 0.9, arm region); Laplacian-smooth skin weights over
  mesh topology for marked verts + 1 ring only. Hand- or head-dominant
  verts (> 0.5) are fixed boundaries (face/fingers/grips cannot move),
  prop_* and trouser meshes untouched, heroes never passed in.
  Per-vert total L1 weight change per pass capped at 0.8.
Afterwards: rebuild crowd (tools/build_crowd.py), re-pack staff with
gltfpack -cc -kn.  Run: python3 tools/fix_arm_weights_r12.py [role ...]
"""
import os, sys, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import Editor, REPO
from audit_arms import Model, PROCS, qmul, axis_q

PROCS_USE = ('proc:cheer', 'proc:photo', 'proc:clap', 'proc:sit',
             'proc:hold', 'proc:aimCam', 'proc:radio')

def marked_verts(model):
    marks = [np.zeros(len(m['pos']), bool) for m in model.meshes]
    def scan(ov):
        posed = model.pose(ov)
        for mi, (m, p) in enumerate(zip(model.meshes, posed)):
            if m['name'].startswith(('prop_', 'trouser')): continue
            tri = p[m['idx']]
            e = np.stack([np.linalg.norm(tri[:,0]-tri[:,1],axis=1),
                          np.linalg.norm(tri[:,1]-tri[:,2],axis=1),
                          np.linalg.norm(tri[:,2]-tri[:,0],axis=1)], 1)
            st = e / np.maximum(m['bind_e'], 1e-9)
            bad = ((e > 0.02) & (st > 2.0)).any(1) & m['arm_tri']
            if bad.any(): marks[mi][m['idx'][bad].ravel()] = True
    idle_ov = None
    for anim in model.j.get('animations', []):
        if anim['name'] == 'jump': continue
        span = model.clip_span(anim)
        for si in range(9):
            ov = model.clip_overrides(anim, span * si / 8)
            if anim['name'] == 'idle' and si == 4: idle_ov = ov
            scan(ov)
    if idle_ov is not None:
        base = model.local_trs(idle_ov)
        for pname in PROCS_USE:
            ov = {k: dict(v) for k, v in idle_ov.items()}
            for bname, axis, ang in PROCS[pname]:
                if bname not in model.name2node: continue
                ni = model.name2node[bname]
                q = ov.get(ni, {}).get('rotation', base[ni][1])
                ov.setdefault(ni, {})['rotation'] = qmul(q, axis_q(axis, ang))
            scan(ov)
    # weight cliffs
    for mi, m in enumerate(model.meshes):
        if m['name'].startswith(('prop_', 'trouser')): continue
        e = np.unique(np.sort(np.vstack([m['idx'][:,[0,1]], m['idx'][:,[1,2]],
                                         m['idx'][:,[2,0]]]), 1), axis=0)
        l1 = np.abs(m['D'][e[:,0]] - m['D'][e[:,1]]).sum(1)
        c = (m['armw'][e] > 0.02).any(1) & (l1 > 0.9)
        if c.any(): marks[mi][e[c].ravel()] = True
    return marks

def smooth_mesh(m, mark):
    jn = m['joints']
    hand = np.array([n.startswith('hand') for n in jn])
    head = np.array([n.startswith(('head', 'neck')) for n in jn])
    fixed = (m['D'][:, hand].sum(1) > 0.5) | (m['D'][:, head].sum(1) > 0.5)
    # face/neck zone protection unless strongly arm-weighted
    fixed |= (m['bind'][:, 1] > 0.63) & (np.abs(m['bind'][:, 0]) < 0.09) & (m['armw'] < 0.5)
    edges = np.unique(np.sort(np.vstack([m['idx'][:,[0,1]], m['idx'][:,[1,2]],
                                         m['idx'][:,[2,0]]]), 1), axis=0)
    src = np.concatenate([edges[:,0], edges[:,1]])
    dst = np.concatenate([edges[:,1], edges[:,0]])
    ring = mark.copy()
    for _ in range(8):                                 # dilate: spread gradient wide
        ring[dst[ring[src]]] = True
    move = ring & ~fixed
    if move.sum() < 3: return None, 0
    D = m['D'].copy(); orig = D.copy()
    order = np.argsort(src); src_s, dst_s = src[order], dst[order]
    starts = np.searchsorted(src_s, np.arange(len(D) + 1))
    for _ in range(24):
        accsum = np.zeros_like(D)
        np.add.at(accsum, src_s, D[dst_s])
        avg = accsum / np.maximum(np.diff(starts), 1)[:, None]
        D[move] = 0.55 * D[move] + 0.45 * avg[move]
        D[move] /= np.maximum(D[move].sum(1, keepdims=True), 1e-9)
    # cap per-vert change
    delta = D - orig
    l1 = np.abs(delta).sum(1)
    over = l1 > 0.8
    if over.any():
        D[over] = orig[over] + delta[over] * (0.8 / l1[over])[:, None]
        D[over] = np.maximum(D[over], 0)
        D[over] /= D[over].sum(1, keepdims=True)
    if np.abs(D - orig).max() < 1e-4: return None, 0
    top = np.argsort(-D, axis=1)[:, :4]
    w = np.take_along_axis(D, top, 1); w[w < 0.004] = 0
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    return (top.astype(np.uint8), w.astype(np.float32)), int(move.sum())

def transfer_ub_weights(path, donor_path):
    """streetwear/bobavendor UB weights are diluted (upper_arm>0.5: 117 verts
    vs photographer 407 on byte-identical geometry/indices/joints): idle
    elbow 37 / wave 91 arm spikes. Photographer weights: idle 6 / wave 32.
    fashion/performer share the geometry but their own weights audit better,
    so they are NOT transferred."""
    model, donor = Model(path), Model(donor_path)
    ub = next(m for m in model.meshes if m['name'] == 'UniversalBody')
    dub = next(m for m in donor.meshes if m['name'] == 'UniversalBody')
    assert ub['joints'] == dub['joints'] and (ub['idx'] == dub['idx']).all() \
        and np.abs(ub['pos'] - dub['pos']).max() == 0
    if (model.j.get('extras') or {}).get('armFixR12ub'): return
    if np.abs(ub['D'] - dub['D']).max() < 1e-6: return
    top = np.argsort(-dub['D'], axis=1)[:, :4]
    w = np.take_along_axis(dub['D'], top, 1); w[w < 0.004] = 0
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    ed = Editor(model.j, model.buf)
    pr = model.j['meshes'][model.j['nodes'][ub['node']]['mesh']]['primitives'][0]
    pr['attributes']['JOINTS_0'] = ed.add_accessor(top.astype(np.uint8))
    pr['attributes']['WEIGHTS_0'] = ed.add_accessor(w.astype(np.float32))
    model.j.setdefault('extras', {})['armFixR12ub'] = 'photographer'
    ed.save(path)
    print(os.path.basename(path), 'UB weights <- photographer')

def fix_file(path):
    model = Model(path)
    marks = marked_verts(model)
    changed = []
    smoothable = ('UniversalBody', 'Hands', 'Frank', 'jacket', 'blazer', 'vest',
                  'coat', 'shirt', 'hoodie', 'flannel', 'polo', 'tee', 'sweater',
                  'turtleneck', 'chef_coat', 'striped_shirt')
    for m, mark in zip(model.meshes, marks):
        if not mark.any(): continue
        if not (m['name'].split('_-')[0].split('_1')[0] in smoothable or m['name'].startswith(('jacket_','coat_','blazer_')) and 'piping' not in m['name'] or 'sleeve' in m['name'] or 'cuff' in m['name']
                or 'hem' in m['name'] or m['name'].startswith('drop_shoulder')):
            continue  # detail pieces: smoothing drags them (round-11 lesson)
        if m['name'] == 'Frank' and any(x['name'] == 'UniversalBody' for x in model.meshes):
            continue  # NPC head mesh: untouched (santa/caroler whole-body Frank is smoothed)
        res, n = smooth_mesh(m, mark)
        if res: changed.append((m, res, n))
    if not changed:
        print(os.path.basename(path), 'no change'); return 0
    ed = Editor(model.j, model.buf)
    for m, (top, w), n in changed:
        pr = model.j['meshes'][model.j['nodes'][m['node']]['mesh']]['primitives'][0]
        pr['attributes']['JOINTS_0'] = ed.add_accessor(top)
        pr['attributes']['WEIGHTS_0'] = ed.add_accessor(w)
    prev = (model.j.get('extras') or {}).get('armFixR12', 0)
    model.j.setdefault('extras', {})['armFixR12'] = prev + 1
    ed.save(path)
    print(os.path.basename(path), 'pass', prev + 1,
          [(m['name'], n) for m, _, n in changed])
    return len(changed)

if __name__ == '__main__':
    roles = sys.argv[1:]
    if roles:
        paths = [os.path.join(REPO, 'outfits/modeled',
                              f'frank_{r}_old.glb' if r in ('santa', 'caroler') else f'frank_{r}_3d.glb')
                 for r in roles]
    else:
        paths = sorted(glob.glob(os.path.join(REPO, 'outfits/modeled/frank_*_3d.glb')) +
                       glob.glob(os.path.join(REPO, 'outfits/modeled/frank_*_old.glb')))
    for p in paths:
        if any(r in os.path.basename(p) for r in ('fashionclerk', 'performer')):
            # pass-1 audit regressed these (fold 6->15, cheer 61->114): their
            # UB weights are already tuned; smoothing dilutes them. Skip.
            print(os.path.basename(p), 'skip (round-12 audit regression)'); continue
        if any(r in os.path.basename(p) for r in ('streetwearclerk', 'bobavendor')):
            transfer_ub_weights(p, os.path.join(REPO, 'outfits/modeled/frank_photographer_3d.glb'))
        fix_file(p)
