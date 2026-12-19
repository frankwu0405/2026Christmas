#!/usr/bin/env python3
"""Round-13 NPC arm residue fix: targeted midpoint subdivision of spike tris.

Round 11/12 weight smoothing plateaued (santa/caroler wave 44-46 arm spike
tris, giftclerk cheer 81-83, fashion/performer cheer 74/61 untouched because
smoothing regressed them). Fresh round-13 experiments:
  - capping the cheer/photo raise angle barely helps (2.7->2.0 rad: santa
    109->80, caroler 107->107, performer 61->60): the spike tris sit on the
    shoulder weight-gradient seam and stretch at any large raise.
  - the seam is geometry-bound: spike tri bind edges are 1.1-1.9 cm (model
    units, median) and pose to 2.3-3.3 cm; linear-blend skinning renders
    each as one flat shard across the armpit crease.
Subdividing exactly those tris (conforming midpoint splits, all attributes
interpolated, skin weights averaged in dense form then re-top-4'd) samples
the same smooth weight field finer: the posed surface curves through the
crease instead of shard-ing across it. No existing vertex moves, no weight
changes, so face, fingers, hat and prop grips cannot move; tris touching a
head/neck- or hand-dominant vertex (>0.5) are never split. Up to three levels take
every source role's arm-spike battery (all clips excl. jump, 9 samples +
cheer/photo/clap/sit/hold/aimCam/radio procs) to zero for +190..+600 tris.

Works on plain (uncompressed) GLBs: outfits/modeled sources, and the raw
crowd export inside tools/build_crowd.py before gltfpack. Staff street/chars
copies are re-packed afterwards with gltfpack -cc -kn (no simplification, so
the subdivision survives). Heroes are never passed in.

Run: python3 tools/subdivide_arm_spikes.py file.glb [...]
"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import Editor
from audit_arms import Model, PROCS, qmul, axis_q, accn

PROCS_USE = ('proc:cheer', 'proc:photo', 'proc:clap', 'proc:sit',
             'proc:hold', 'proc:aimCam', 'proc:radio')

def spike_union(model):
    """Union of arm spike tris over the pose battery, per mesh."""
    union = [np.zeros(len(m['idx']), bool) for m in model.meshes]
    # protected verts: head/neck- or hand-dominant (face/fingers/grips)
    protected = []
    for m in model.meshes:
        jn = m['joints']
        cols = [k for k, n in enumerate(jn)
                if n.startswith(('head', 'neck', 'hand'))]
        protected.append(m['D'][:, cols].sum(1) > 0.5 if cols
                         else np.zeros(len(m['pos']), bool))
    poses = []
    idle_ov = None
    for anim in model.j.get('animations', []):
        if anim['name'] == 'jump':
            continue
        span = model.clip_span(anim)
        for si in range(13):
            ov = model.clip_overrides(anim, span * si / 12)
            if anim['name'] == 'idle' and si == 6:
                idle_ov = ov
            poses.append(ov)
    if idle_ov is not None:
        base = model.local_trs(idle_ov)
        for pname in PROCS_USE:
            ov = {k: dict(v) for k, v in idle_ov.items()}
            for bname, axis, ang in PROCS[pname]:
                if bname not in model.name2node:
                    continue
                ni = model.name2node[bname]
                q = ov.get(ni, {}).get('rotation', base[ni][1])
                ov.setdefault(ni, {})['rotation'] = qmul(q, axis_q(axis, ang))
            poses.append(ov)
    for ov in poses:
        for mi, (m, p) in enumerate(zip(model.meshes, model.pose(ov))):
            if m['name'].startswith('prop_'):
                continue
            # detail pieces only get worse when split (giftclerk jacket
            # piping: 7 -> 41 spike tris, sliver tris along the tube);
            # same main-garment scope as round-12 smoothing
            base = m['name'].split('_-')[0].split('_1')[0]
            if not (base in ('UniversalBody', 'Hands', 'Frank', 'jacket',
                             'blazer', 'vest', 'coat', 'shirt', 'hoodie',
                             'flannel', 'polo', 'tee', 'sweater', 'turtleneck',
                             'chef_coat', 'striped_shirt', 'uniform')
                    or 'sleeve' in m['name'] or 'cuff' in m['name']
                    or 'hem' in m['name']
                    or m['name'].startswith(('drop_shoulder', 'crowd_'))):
                continue
            if m['name'] == 'Frank' and any(
                    x['name'] == 'UniversalBody' for x in model.meshes):
                continue  # NPC head mesh: untouched
            tri = p[m['idx']]
            e = np.stack([np.linalg.norm(tri[:, 0] - tri[:, 1], axis=1),
                          np.linalg.norm(tri[:, 1] - tri[:, 2], axis=1),
                          np.linalg.norm(tri[:, 2] - tri[:, 0], axis=1)], 1)
            st = e / np.maximum(m['bind_e'], 1e-9)
            bad = ((e > 0.02) & (st > 2.0)).any(1) & m['arm_tri']
            bad &= ~protected[mi][m['idx']].any(1)
            if m['name'].startswith('crowd_'):
                # joined decimated shells: splitting sliver/near-coincident
                # tris creates new fringe (crowd giftclerk cheer 37 -> 75);
                # only split well-shaped tris, A/B revert below catches rest
                be = m['bind_e']
                bad &= (be.min(1) > 0.0035) & \
                    (be.max(1) / np.maximum(be.min(1), 1e-9) < 7)
            union[mi] |= bad
    return union

def subdivide(attrs, D, idx, bad):
    """Conforming midpoint subdivision of `bad` tris. attrs: dict of float
    arrays (POSITION/NORMAL/TEXCOORD_0/COLOR_0/...); D: dense skin weights.
    Returns (attrs, D, idx) with midpoint verts appended."""
    idx = idx.copy()
    edges = np.sort(np.stack([idx[:, [0, 1]], idx[:, [1, 2]],
                              idx[:, [2, 0]]], 1), axis=2)
    split = set()
    for t in np.where(bad)[0]:
        for k in range(3):
            split.add((int(edges[t, k, 0]), int(edges[t, k, 1])))
    n0 = len(D)
    mid = {}
    new_attrs = {k: [] for k in attrs}
    new_D = []
    def midpoint(a, b):
        key = (a, b) if a < b else (b, a)
        if key not in mid:
            mid[key] = n0 + len(new_D)
            for k, arr in attrs.items():
                new_attrs[k].append((arr[a] + arr[b]) / 2)
            new_D.append((D[a] + D[b]) / 2)
        return mid[key]
    out = []
    for t in range(len(idx)):
        a, b, c = (int(x) for x in idx[t])
        ab = (min(a, b), max(a, b)) in split
        bc = (min(b, c), max(b, c)) in split
        ca = (min(c, a), max(c, a)) in split
        n = ab + bc + ca
        if n == 0:
            out.append((a, b, c))
        elif n == 3:
            mab, mbc, mca = midpoint(a, b), midpoint(b, c), midpoint(c, a)
            out += [(a, mab, mca), (mab, b, mbc), (mca, mbc, c),
                    (mab, mbc, mca)]
        elif n == 1:
            if ab:
                m = midpoint(a, b); out += [(a, m, c), (m, b, c)]
            elif bc:
                m = midpoint(b, c); out += [(a, b, m), (a, m, c)]
            else:
                m = midpoint(c, a); out += [(a, b, m), (m, b, c)]
        elif ab and bc:
            mab, mbc = midpoint(a, b), midpoint(b, c)
            out += [(mab, b, mbc), (a, mab, mbc), (a, mbc, c)]
        elif bc and ca:
            mbc, mca = midpoint(b, c), midpoint(c, a)
            out += [(mbc, c, mca), (a, b, mbc), (a, mbc, mca)]
        else:
            mca, mab = midpoint(c, a), midpoint(a, b)
            out += [(mca, a, mab), (mab, b, c), (mca, mab, c)]
    if new_D:
        for k in attrs:
            attrs[k] = np.vstack([attrs[k], np.array(new_attrs[k])])
        D = np.vstack([D, np.array(new_D)])
    return attrs, D, np.array(out, dtype=np.int64)

def battery_sum(model):
    """Arm spike tris summed over every battery pose (A/B metric)."""
    total = 0
    idle_ov = None
    poses = []
    for anim in model.j.get('animations', []):
        if anim['name'] == 'jump':
            continue
        span = model.clip_span(anim)
        for si in range(13):
            ov = model.clip_overrides(anim, span * si / 12)
            if anim['name'] == 'idle' and si == 6:
                idle_ov = ov
            poses.append(ov)
    if idle_ov is not None:
        base = model.local_trs(idle_ov)
        for pname in PROCS_USE:
            ov = {k: dict(v) for k, v in idle_ov.items()}
            for bname, axis, ang in PROCS[pname]:
                if bname not in model.name2node:
                    continue
                ni = model.name2node[bname]
                q = ov.get(ni, {}).get('rotation', base[ni][1])
                ov.setdefault(ni, {})['rotation'] = qmul(q, axis_q(axis, ang))
            poses.append(ov)
    worst = 0
    for ov in poses:
        pose_total = 0
        for m, p_ in zip(model.meshes, model.pose(ov)):
            tri = p_[m['idx']]
            e = np.stack([np.linalg.norm(tri[:, 0] - tri[:, 1], axis=1),
                          np.linalg.norm(tri[:, 1] - tri[:, 2], axis=1),
                          np.linalg.norm(tri[:, 2] - tri[:, 0], axis=1)], 1)
            st = e / np.maximum(m['bind_e'], 1e-9)
            pose_total += int((((e > 0.02) & (st > 2.0)).any(1)
                               & m['arm_tri']).sum())
        total += pose_total
        worst = max(worst, pose_total)
    # worst-pose penalty: a level that trades many small wins for one
    # worse cheer/wave pose is a regression at phone zoom (crowd
    # businessman sum improved while cheer went 15 -> 28)
    return total + 20 * worst

def fix_file(path, levels=None):
    if levels is None:
        levels = int(os.environ.get('ARM_SUBDIV_LEVELS', '3'))
    if 'EXT_meshopt_compression' in open(path, 'rb').read(200000).decode(
            'utf-8', 'ignore'):
        raise SystemExit(f'{path}: meshopt-compressed, subdivide the plain '
                         'source/raw export instead')
    total_added = 0
    prev_sum = battery_sum(Model(path))
    print(os.path.basename(path), 'battery arm-spike sum', prev_sum)
    for level in range(levels):
        backup = open(path, 'rb').read()
        model = Model(path)
        union = spike_union(model)
        todo = [(m, u) for m, u in zip(model.meshes, union) if u.any()]
        if not todo:
            print(os.path.basename(path), f'level {level}: no arm spikes')
            break
        ed = Editor(model.j, model.buf)
        for m, bad in todo:
            pr = model.j['meshes'][model.j['nodes'][m['node']]['mesh']][
                'primitives'][0]
            attrs = {}
            for name, ai in pr['attributes'].items():
                if name in ('JOINTS_0', 'WEIGHTS_0'):
                    continue
                # accn dequantises normalised ints (bpy crowd COLOR_0 is
                # uint16 normalised); written back float, gltfpack requantises
                attrs[name] = accn(model.j, model.buf, ai).astype(np.float64)
            attrs, D, idx = subdivide(attrs, m['D'].copy(), m['idx'], bad)
            if 'NORMAL' in attrs:
                nrm = attrs['NORMAL']
                attrs['NORMAL'] = nrm / np.maximum(
                    np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
            if 'COLOR_0' in attrs and attrs['COLOR_0'].shape[1] == 4:
                # crowd alpha classes (0 clothes / .5 fixed / 1 face): snap
                # midpoint alpha to the nearest class, never invent .25
                al = attrs['COLOR_0'][:, 3]
                attrs['COLOR_0'][:, 3] = np.where(
                    al < 0.25, 0.0, np.where(al > 0.75, 1.0, 0.5))
            for name, arr in attrs.items():
                pr['attributes'][name] = ed.add_accessor(
                    arr.astype(np.float32))
            top = np.argsort(-D, axis=1)[:, :4]
            w = np.take_along_axis(D, top, 1)
            w[w < 0.004] = 0
            w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
            pr['attributes']['JOINTS_0'] = ed.add_accessor(
                top.astype(np.uint8))
            pr['attributes']['WEIGHTS_0'] = ed.add_accessor(
                w.astype(np.float32))
            pr['indices'] = ed.add_accessor(idx.ravel().astype(np.uint32))
            added = len(idx) - len(m['idx'])
            total_added += added
            print(os.path.basename(path), f'level {level}', m['name'],
                  f'spike tris {int(bad.sum())}, +{added} tris')
        prev = (model.j.get('extras') or {}).get('armSubdivR13', 0)
        model.j.setdefault('extras', {})['armSubdivR13'] = prev + 1
        ed.save(path)
        new_sum = battery_sum(Model(path))
        print(os.path.basename(path), f'level {level} battery sum',
              prev_sum, '->', new_sum)
        if new_sum >= prev_sum:
            # subdivision created as many spikes as it removed (joined
            # crowd shells): revert this level and stop
            open(path, 'wb').write(backup)
            print(os.path.basename(path), f'level {level} reverted')
            break
        prev_sum = new_sum
    return total_added

if __name__ == '__main__':
    for p in sys.argv[1:]:
        fix_file(p)
