#!/usr/bin/env python3
"""Round-11 NPC corrupted-arm fix for outfits/modeled/frank_<role>_3d.glb
(+ frank_santa_old / frank_caroler_old). Heroes (frank_with_hands,
her_with_hands) are NOT touched: Frank silhouette / Sydney paint preserved.

Diagnosis (stretch audit, posed vs bind edge lengths, 9 samples/clip):
  1. Armpit weight cliff: UniversalBody verts at |x|~0.115 are chest=1.0
     next to upper_arm=0.77 (+ stray thigh=0.13 auto-weight leakage).
     Raising the arm (wave) stretches those tris 20-32x = red/orange shards.
  2. Sleeve elbow bands: upper=0.98 | forearm=0.64/upper=0.35 | forearm=1.0
     in adjacent rings (chef/cinema/waiter sleeves stretch 5.7-11x even idle).
  3. Forearm-twist over-rotation: wave/commute/sip twist the forearm bone
     86-126 deg from bind with a near-binary twist-weight plateau, candy-
     wrapping sleeve + forearm flesh.

Fix, per source GLB (run once; guarded by extras.armFix marker):
  - strip stray leg weights (thigh/shin/foot/hips) from upper-body verts
    (y>0.33, non-trouser meshes) and renormalise;
  - Laplacian-smooth skin weights over mesh topology in the arm/shoulder
    region only (hand- or head-dominant verts are fixed boundaries, so
    fingers/face/grips cannot move; prop_* meshes untouched);
  - cap forearm_twist clip rotation at 75 deg, moving the excess into the
    hand bone of the same clip so hand world orientation (palm, prop grip)
    is bit-identical while forearm flesh twists less.
Afterwards: rebuild crowd (tools/build_crowd.py) and re-pack staff
street/chars/*.glb with gltfpack -cc -kn.
Run: python3 tools/fix_arm_weights.py [role ...]   (numpy only)
"""
import os, sys, math, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import load, acc, Editor, REPO

ARM = ('shoulder', 'upper_arm', 'forearm', 'hand')
LEG = ('thigh', 'shin', 'foot', 'hips')
TWIST_CAP = math.radians(75)

def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx,
                     aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz])

def fix_weights(j, buf):
    changed = []
    for nd in j['nodes']:
        if 'mesh' not in nd or 'skin' not in nd: continue
        name = nd.get('name') or ''
        if name.startswith('prop_') or name.startswith('trouser'): continue
        whole_body_frank = name == 'Frank' and any(
            n.get('name') == 'UniversalBody' for n in j['nodes']) is False
        if name == 'Frank' and not whole_body_frank: continue  # NPC head mesh: untouched
        pr = j['meshes'][nd['mesh']]['primitives'][0]; at = pr['attributes']
        if 'JOINTS_0' not in at: continue
        joints = [j['nodes'][x].get('name') or '' for x in j['skins'][nd['skin']]['joints']]
        pos = acc(j, buf, at['POSITION']).astype(float)
        idx = acc(j, buf, pr['indices']).ravel().reshape(-1, 3)
        J = acc(j, buf, at['JOINTS_0']); W = acc(j, buf, at['WEIGHTS_0']).astype(float)
        V, NJ = len(pos), len(joints)
        D = np.zeros((V, NJ))
        for k in range(4): D[np.arange(V), J[:, k]] += W[:, k]
        orig = D.copy()
        leg = np.array([any(jn.startswith(p) for p in LEG) for jn in joints])
        arm = np.array([any(jn.startswith(p) for p in ARM) for jn in joints])
        hand = np.array([jn.startswith('hand') for jn in joints])
        head = np.array([jn.startswith(('head', 'neck')) for jn in joints])
        # 1. stray leg weights on the upper body
        if 'trouser' not in name:
            m = (pos[:, 1] > 0.33) & (D[:, leg].sum(1) > 0.001) & \
                ((pos[:, 1] > 0.42) | (D[:, arm].sum(1) > 0.02))  # belt/waist hips weight is legit
            # transfer (not renormalise): leg weight was anchoring detail
            # meshes to the torso; proportional renorm hands it to the arm
            # and wave drags e.g. giftclerk jacket piping into a sheet.
            si = joints.index('spine') if 'spine' in joints else 0
            D[m, si] += D[np.ix_(m, leg)].sum(1)
            D[np.ix_(m, leg)] = 0
        # 2. Laplacian smoothing in the arm/shoulder region. Only body /
        # sleeve / main-garment meshes: smoothing detail meshes (piping,
        # buttons, badges, straps) spreads arm weights along them and
        # drags them across the torso in wave (giftclerk piping sheet).
        smoothable = name in ('UniversalBody', 'Hands', 'Frank', 'jacket', 'blazer',
            'vest', 'coat', 'shirt', 'hoodie', 'flannel', 'polo', 'tee', 'sweater',
            'turtleneck', 'chef_coat', 'striped_shirt') or 'sleeve' in name \
            or 'cuff' in name or name.startswith('drop_shoulder')
        if not smoothable:
            if np.abs(D - orig).max() < 1e-4: continue
            top = np.argsort(-D, axis=1)[:, :4]
            w = np.take_along_axis(D, top, 1); w[w < 0.004] = 0
            w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
            changed.append((name, 0, pr, top.astype(np.uint8), w.astype(np.float32)))
            continue
        mask = ((D[:, arm].sum(1) > 0.02) | (np.abs(pos[:, 0]) > 0.055)) \
            & (pos[:, 1] > 0.32) & (pos[:, 1] < 0.68) \
            & (D[:, hand].sum(1) < 0.5) & (D[:, head].sum(1) < 0.5) \
            & (np.abs(pos[:, 0]) > 0.03)
        if mask.sum() < 10: continue
        edges = np.vstack([idx[:, [0, 1]], idx[:, [1, 2]], idx[:, [2, 0]]])
        edges = np.unique(np.sort(edges, 1), axis=0)
        # neighbour sums via segment accumulation
        src = np.concatenate([edges[:, 0], edges[:, 1]])
        dst = np.concatenate([edges[:, 1], edges[:, 0]])
        order = np.argsort(src); src, dst = src[order], dst[order]
        starts = np.searchsorted(src, np.arange(V + 1))
        for _ in range(24):
            accsum = np.zeros_like(D)
            np.add.at(accsum, src, D[dst])
            cnt = np.maximum(np.diff(starts), 1)[:, None]
            avg = accsum / cnt
            D[mask] = 0.55 * D[mask] + 0.45 * avg[mask]
            D[mask] /= np.maximum(D[mask].sum(1, keepdims=True), 1e-9)
        if np.abs(D - orig).max() < 1e-4: continue
        top = np.argsort(-D, axis=1)[:, :4]
        w = np.take_along_axis(D, top, 1)
        w[w < 0.004] = 0
        w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
        changed.append((name, int(mask.sum()), pr, top.astype(np.uint8), w.astype(np.float32)))
    return changed

def sample_quats(times, vals, t):
    out = []
    for tt in t:
        if tt <= times[0]: out.append(vals[0])
        elif tt >= times[-1]: out.append(vals[-1])
        else:
            i = np.searchsorted(times, tt) - 1
            f = (tt - times[i]) / (times[i + 1] - times[i])
            a, b = vals[i], vals[i + 1]
            if np.dot(a, b) < 0: b = -b
            r = a * (1 - f) + b * f; out.append(r / np.linalg.norm(r))
    return np.array(out)

def fix_twist_clips(j, buf, ed):
    """Cap |forearm_twist| at 75deg; excess -> hand bone. Returns log lines."""
    log = []
    name2node = {n.get('name'): i for i, n in enumerate(j['nodes'])}
    for side in 'LR':
        tn, hn = f'forearm_twist.{side}', f'hand.{side}'
        if tn not in name2node: continue
        bind = j['nodes'][name2node[tn]].get('rotation', [0, 0, 0, 1])
        if abs(bind[3]) < 0.999: continue  # santa/caroler: bind twist is authored
        for anim in j.get('animations', []):
            tch = next((c for c in anim['channels'] if c['target']['node'] == name2node[tn]
                        and c['target']['path'] == 'rotation'), None)
            if not tch: continue
            ts = anim['samplers'][tch['sampler']]
            times = acc(j, buf, ts['input']).ravel().astype(float)
            tq = acc(j, buf, ts['output']).astype(float)
            ang = 2 * np.arctan2(tq[:, 1], tq[:, 3])  # pure-Y twist
            if np.abs(ang).max() <= TWIST_CAP + 1e-6: continue
            capped = np.clip(ang, -TWIST_CAP, TWIST_CAP)
            new_tq = np.stack([np.zeros_like(capped), np.sin(capped / 2),
                               np.zeros_like(capped), np.cos(capped / 2)], 1)
            excess = ang - capped
            hch = next((c for c in anim['channels'] if c['target']['node'] == name2node[hn]
                        and c['target']['path'] == 'rotation'), None)
            if hch:
                hs = anim['samplers'][hch['sampler']]
                hq = sample_quats(acc(j, buf, hs['input']).ravel().astype(float),
                                  acc(j, buf, hs['output']).astype(float), times)
            else:
                hq = np.tile(np.array(j['nodes'][name2node[hn]].get('rotation', [0, 0, 0, 1]), float),
                             (len(times), 1))
            new_hq = np.array([qmul(np.array([0, math.sin(e / 2), 0, math.cos(e / 2)]), q)
                               for e, q in zip(excess, hq)])
            ts['output'] = ed.add_accessor(new_tq.astype(np.float32))
            if hch:
                hs = anim['samplers'][hch['sampler']]
                hs['input'] = ts['input']
                hs['output'] = ed.add_accessor(new_hq.astype(np.float32))
            else:
                anim['samplers'].append({'input': ts['input'],
                                         'output': ed.add_accessor(new_hq.astype(np.float32)),
                                         'interpolation': 'LINEAR'})
                anim['channels'].append({'sampler': len(anim['samplers']) - 1,
                                         'target': {'node': name2node[hn], 'path': 'rotation'}})
            log.append(f"{anim['name']} twist.{side} {math.degrees(np.abs(ang).max()):.0f}->75deg")
    return log

def fix_file(path):
    j, buf = load(path)
    if (j.get('extras') or {}).get('armFix') == 'round11':
        print(os.path.basename(path), 'already fixed, skip'); return
    changed = fix_weights(j, buf)
    ed = Editor(j, buf)
    for name, n, pr, top, w in changed:
        pr['attributes']['JOINTS_0'] = ed.add_accessor(top)
        pr['attributes']['WEIGHTS_0'] = ed.add_accessor(w)
    log = fix_twist_clips(j, buf, ed)
    j.setdefault('extras', {})['armFix'] = 'round11'
    ed.save(path)
    print(os.path.basename(path),
          'smoothed', [(c[0], c[1]) for c in changed], 'twist', log)

if __name__ == '__main__':
    roles = sys.argv[1:]
    if roles:
        paths = [os.path.join(REPO, 'outfits/modeled',
                              f'frank_{r}_old.glb' if r in ('santa', 'caroler') else f'frank_{r}_3d.glb')
                 for r in roles]
    else:
        paths = sorted(glob.glob(os.path.join(REPO, 'outfits/modeled/frank_*_3d.glb')) +
                       glob.glob(os.path.join(REPO, 'outfits/modeled/frank_*_old.glb')))
    for p in paths: fix_file(p)
