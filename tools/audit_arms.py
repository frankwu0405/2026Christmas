#!/usr/bin/env python3
"""Round-12 NPC arm/shoulder/elbow/wrist deformation audit (numpy only).

Poses every skinned mesh of a GLB (source outfits/modeled/*.glb, or the
shipped meshopt-packed street/chars/*.glb / street/chars/crowd/*.glb --
EXT_meshopt_compression input is auto-unpacked via
tools/meshopt_unpack.mjs with the same decoder the phone loads, so the
audited bytes are the shipped bytes, post-decimation/quantisation) through every clip (17 samples/clip)
plus the runtime procedural arm overlays from street/src.html (cheer/photo/
clap/sit/hold/aimCam/radio/... applied as local rotateX/Z on idle), and
measures, per clip, worst-sample:
  spike tris   tris with a posed edge > 0.02 (2cm at ~1.0 model height)
               stretched > 2x vs bind   (round-11 definition)
  arm spikes   same, restricted to tris touching arm-weighted verts
  max stretch  among posed edges > 0.02
  twist        max |forearm_twist| rotation from bind, degrees
  hand gap     min distance hand-dominant verts <-> forearm verts,
               posed minus bind (detachment), per side worst
Static: weight-cliff edges (adjacent verts, L1 weight diff > 1.0) in the
arm region, and per-mesh spike breakdown at each clip's worst sample.

Usage: python3 tools/audit_arms.py [--json out.json] file.glb [...]
"""
import os, sys, json, math, argparse, struct, subprocess, tempfile
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import load, DT, NC

ARM = ('shoulder', 'upper_arm', 'forearm', 'hand')  # forearm_twist via forearm

def accn(j, buf, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    dt = np.dtype(DT[a['componentType']]); n = NC[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', dt.itemsize * n)
    raw = np.frombuffer(buf, dtype=np.uint8, count=a['count'] * stride,
                        offset=start).reshape(a['count'], stride)
    v = raw[:, :dt.itemsize * n].copy().view(dt).reshape(a['count'], n)
    if a.get('normalized'):
        info = np.iinfo(dt)
        v = np.maximum(v.astype(np.float64) / info.max, -1.0) if info.min < 0 \
            else v.astype(np.float64) / info.max
    return v

def quat_mat(q):
    x, y, z, w = q / max(np.linalg.norm(q), 1e-12)
    return np.array([
        [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
        [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
        [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])

def trs(t, q, s):
    m = np.eye(4); m[:3, :3] = quat_mat(q) @ np.diag(s); m[:3, 3] = t
    return m

def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx,
                     aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz])

def axis_q(axis, ang):
    q = np.zeros(4); q[axis] = math.sin(ang/2); q[3] = math.cos(ang/2); return q


def _is_meshopt(path):
    with open(path, 'rb') as f:
        head = f.read(20)
        if head[:4] != b'glTF': return False
        ln = struct.unpack('<I', head[12:16])[0]
        j = json.loads(f.read(ln))
    return 'EXT_meshopt_compression' in (j.get('extensionsUsed') or [])

def unpack_if_meshopt(path):
    """-> (path_to_audit, temp_path_or_None). Shipped GLBs are meshopt-packed;
    decode them with the vendored phone decoder instead of crashing."""
    if not _is_meshopt(path):
        return path, None
    here = os.path.dirname(os.path.abspath(__file__))
    fd, tmp = tempfile.mkstemp(suffix='.glb', prefix='audit-arms-')
    os.close(fd)
    r = subprocess.run(['node', os.path.join(here, 'meshopt_unpack.mjs'), path, tmp],
                       capture_output=True, text=True)
    if r.returncode != 0:
        os.unlink(tmp)
        raise RuntimeError(f'meshopt unpack failed for {path} (node required): '
                           f'{r.stderr.strip() or r.stdout.strip()}')
    return tmp, tmp

class Model:
    def __init__(self, path):
        self.path = path
        audit_path, self._tmp = unpack_if_meshopt(path)
        try:
            self.j, self.buf = load(audit_path)
        finally:
            if self._tmp: os.unlink(self._tmp)
        j = self.j
        self.parent = {}
        for i, n in enumerate(j['nodes']):
            for c in n.get('children', []): self.parent[c] = i
        self.name2node = {}
        for i, n in enumerate(j['nodes']):
            if n.get('name'): self.name2node.setdefault(n['name'], i)
        self.meshes = []  # dict per skinned prim
        for ni, nd in enumerate(j['nodes']):
            if 'mesh' not in nd: continue
            for pr in j['meshes'][nd['mesh']]['primitives']:
                at = pr['attributes']
                if 'JOINTS_0' not in at or 'skin' not in nd: continue
                joints = [j['nodes'][x].get('name') or '' for x in j['skins'][nd['skin']]['joints']]
                pos = accn(j, self.buf, at['POSITION']).astype(float)
                # dequantise: mesh-node TRS maps raw positions to bind space
                # only when gltfpack baked it there; IBMs then expect raw.
                # Detect via bind-pose check in pose() caller; store both.
                idx = accn(j, self.buf, pr['indices']).ravel().astype(np.int64).reshape(-1, 3) \
                    if 'indices' in pr else np.arange(len(pos)).reshape(-1, 3)
                J = accn(j, self.buf, at['JOINTS_0']).astype(np.int64)
                W = accn(j, self.buf, at['WEIGHTS_0']).astype(float)
                W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
                D = np.zeros((len(pos), len(joints)))
                for k in range(4): D[np.arange(len(pos)), J[:, k]] += W[:, k]
                ibm = accn(j, self.buf, j['skins'][nd['skin']]['inverseBindMatrices']).astype(float) \
                    if 'inverseBindMatrices' in j['skins'][nd['skin']] else \
                    np.tile(np.eye(4).ravel(), (len(joints), 1))
                ibm = ibm.reshape(-1, 4, 4).transpose(0, 2, 1)  # column-major
                armw = D[:, [k for k, n in enumerate(joints)
                             if any(n.startswith(p) for p in ARM)]].sum(1) \
                    if any(any(n.startswith(p) for p in ARM) for n in joints) else np.zeros(len(pos))
                self.meshes.append(dict(node=ni, name=nd.get('name') or f'mesh{ni}',
                    pos=pos, idx=idx, J=J, W=W, D=D, joints=joints, ibm=ibm,
                    skin=nd['skin'], armw=armw,
                    node_trs=(nd.get('translation', [0,0,0]), nd.get('rotation', [0,0,0,1]),
                              nd.get('scale', [1,1,1]))))
        # bind-space positions: if mesh node has non-identity TRS (quantised
        # crowd/staff), bind pos = nodeTRS * raw; skinning raw through
        # world*IBM already yields bind space (gltfpack folds it into IBM).
        for m in self.meshes:
            t, q, s = m['node_trs']
            m['bind'] = m['pos'] @ (quat_mat(q) @ np.diag(s)).T + np.array(t)
            tri = m['bind'][m['idx']]
            m['bind_e'] = np.stack([np.linalg.norm(tri[:,0]-tri[:,1],axis=1),
                                    np.linalg.norm(tri[:,1]-tri[:,2],axis=1),
                                    np.linalg.norm(tri[:,2]-tri[:,0],axis=1)], 1)
            m['arm_tri'] = (m['armw'][m['idx']] > 0.02).any(1)

    def local_trs(self, overrides):
        out = []
        for i, n in enumerate(self.j['nodes']):
            t = np.array(n.get('translation', [0,0,0]), float)
            q = np.array(n.get('rotation', [0,0,0,1]), float)
            s = np.array(n.get('scale', [1,1,1]), float)
            if i in overrides:
                o = overrides[i]
                if 'translation' in o: t = o['translation']
                if 'rotation' in o: q = o['rotation']
                if 'scale' in o: s = o['scale']
            out.append((t, q, s))
        return out

    def world_mats(self, overrides):
        loc = self.local_trs(overrides)
        world = [None] * len(self.j['nodes'])
        def rec(i):
            if world[i] is None:
                m = trs(*loc[i])
                world[i] = rec(self.parent[i]) @ m if i in self.parent else m
            return world[i]
        for i in range(len(world)): rec(i)
        return world

    def pose(self, overrides):
        """-> list of posed positions per mesh (bind space)."""
        world = self.world_mats(overrides)
        out = []
        for m in self.meshes:
            jm = np.stack([world[self.j['skins'][m['skin']]['joints'][k]] @ m['ibm'][k]
                           for k in range(len(m['joints']))])  # NJ x4x4
            if 'ph' not in m:
                m['ph'] = np.concatenate([m['pos'], np.ones((len(m['pos']), 1))], 1)
            # T[j] = JM_j @ pos for all verts (BLAS), posed = sum_j D[:,j]*T[j]
            T = (jm[:, :3, :].reshape(-1, 4) @ m['ph'].T).reshape(len(m['joints']), 3, -1)
            posed = np.einsum('vj,jiv->vi', m['D'], T)
            out.append(posed)
        return out

    def clip_overrides(self, anim, t):
        ov = {}
        cache = getattr(self, '_sampler_cache', None)
        if cache is None: cache = self._sampler_cache = {}
        for ch in anim['channels']:
            sm = anim['samplers'][ch['sampler']]
            key = (id(anim), ch['sampler'])
            if key not in cache:
                cache[key] = (accn(self.j, self.buf, sm['input']).ravel().astype(float),
                              accn(self.j, self.buf, sm['output']).astype(float))
            times, vals = cache[key]
            if t <= times[0]: v = vals[0]
            elif t >= times[-1]: v = vals[-1]
            else:
                i = int(np.searchsorted(times, t) - 1)
                if sm.get('interpolation') == 'STEP': v = vals[i]
                else:
                    f = (t - times[i]) / max(times[i+1] - times[i], 1e-9)
                    a, b = vals[i], vals[i+1]
                    if ch['target']['path'] == 'rotation' and np.dot(a, b) < 0: b = -b
                    v = a * (1-f) + b * f
                    if ch['target']['path'] == 'rotation': v = v / np.linalg.norm(v)
            ov.setdefault(ch['target']['node'], {})[ch['target']['path']] = v
        return ov

    def clip_span(self, anim):
        ts = [accn(self.j, self.buf, s['input']).ravel() for s in anim['samplers']]
        return float(max(t.max() for t in ts)) if ts else 0.0

def spike_stats(model, posed_list):
    tot = arm = 0; maxst = 0.0; per_mesh = {}
    for m, posed in zip(model.meshes, posed_list):
        tri = posed[m['idx']]
        e = np.stack([np.linalg.norm(tri[:,0]-tri[:,1],axis=1),
                      np.linalg.norm(tri[:,1]-tri[:,2],axis=1),
                      np.linalg.norm(tri[:,2]-tri[:,0],axis=1)], 1)
        st = e / np.maximum(m['bind_e'], 1e-9)
        bad = ((e > 0.02) & (st > 2.0)).any(1)
        tot += int(bad.sum()); arm += int((bad & m['arm_tri']).sum())
        big = e > 0.02
        if big.any(): maxst = max(maxst, float(st[big].max()))
        if bad.any(): per_mesh[m['name']] = int(bad.sum())
    return tot, arm, maxst, per_mesh

def hand_gaps(model, posed_list, bind_list):
    """worst posed-minus-bind min-distance between hand and forearm verts."""
    res = {}
    for side in 'LR':
        hp, fp, hb, fb = [], [], [], []
        for m, posed, bind in zip(model.meshes, posed_list, bind_list):
            key = f'gap_{side}'
            if key not in m:
                jn = m['joints']
                if f'hand.{side}' not in jn: m[key] = None
                else:
                    hw = m['D'][:, jn.index(f'hand.{side}')]
                    fw = np.zeros(len(hw))
                    for nm in (f'forearm.{side}', f'forearm_twist.{side}'):
                        if nm in jn: fw += m['D'][:, jn.index(nm)]
                    hi = np.where(hw > 0.8)[0]; fi = np.where((fw > 0.5) & (hw < 0.2))[0]
                    m[key] = (hi[::max(1, len(hi)//500)], fi[::max(1, len(fi)//500)])
            if m[key] is None: continue
            hi, fi = m[key]
            hp.append(posed[hi]); fp.append(posed[fi])
            hb.append(bind[hi]); fb.append(bind[fi])
        if not hp: continue
        hp, fp, hb, fb = [np.vstack(x) for x in (hp, fp, hb, fb)]
        if not len(hp) or not len(fp): continue
        hp, hb = hp[::max(1,len(hp)//700)], hb[::max(1,len(hb)//700)]
        fp, fb = fp[::max(1,len(fp)//700)], fb[::max(1,len(fb)//700)]
        def mind(a, b):
            d2 = (a*a).sum(1)[:,None] + (b*b).sum(1)[None] - 2*(a@b.T)
            return float(np.sqrt(max(d2.min(),0)))
        cache = getattr(model, '_bind_gap', None)
        if cache is None: cache = model._bind_gap = {}
        if side not in cache: cache[side] = mind(hb, fb)
        res[side] = (mind(hp, fp), cache[side])
    return res

# runtime procedural overlays (street/src.html crowd procs, w=1, worst phase)
# mirrors street/src.html CR_POSE after the 2026-12-19 neutral-idle re-aim
# (order matters: rotateX then rotateZ, as in the runtime)
PROCS = {
 'proc:cheer':  [('upper_arm.R',0,2.7),('upper_arm.R',2,-0.5),('upper_arm.L',0,2.7),('upper_arm.L',2,0.5),
                 ('forearm.R',0,0.3),('forearm.L',0,-0.1)],
 'proc:photo':  [('upper_arm.R',0,2.6),('upper_arm.R',2,-0.5),('forearm.R',0,0.1),
                 ('upper_arm.L',0,0.35),('upper_arm.L',2,-0.35),('forearm.L',0,0.7)],
 'proc:clap':   [('upper_arm.R',0,0.9),('upper_arm.L',0,0.9),('forearm.R',0,0.9),('forearm.L',0,0.9),
                 ('upper_arm.R',2,0.72),('upper_arm.L',2,-0.72)],
 'proc:sit':    [('upper_arm.R',0,0.3),('upper_arm.L',0,0.3),('forearm.R',0,0.9),('forearm.L',0,0.9),
                 ('upper_arm.R',2,0.32),('upper_arm.L',2,-0.32)],
 'proc:hold':   [('upper_arm.R',0,0.55),('upper_arm.R',2,0.58),('forearm.R',0,0.9),
                 ('upper_arm.L',0,0.55),('upper_arm.L',2,-0.58),('forearm.L',0,0.9)],
 'proc:aimCam': [('upper_arm.L',0,1.5),('upper_arm.L',2,-0.1),('forearm.L',0,0.7),
                 ('upper_arm.R',0,1.3),('upper_arm.R',2,0.25),('forearm.R',0,0.9)],
 'proc:radio':  [('upper_arm.R',0,1.15),('upper_arm.R',2,-0.3),('forearm.R',0,1.85)],
 'proc:reach':  [('upper_arm.R',0,1.0),('forearm.R',0,0.35)],
 'proc:waveX':  [('upper_arm.R',0,2.2),('forearm.R',0,0.3)],  # extreme raise probe
}

def audit(path, samples=13):
    model = Model(path)
    bind_list = [m['bind'] for m in model.meshes]
    bind_posed = model.pose({})
    bind_err = max(float(np.linalg.norm(p-b,axis=1).max())
                   for p, b in zip(bind_posed, bind_list)) if bind_list else 0
    rows = []
    idle_ov = None
    for anim in model.j.get('animations', []):
        span = model.clip_span(anim)
        worst = None; twist_max = 0.0; gap_worst = 0.0
        for si in range(samples):
            t = span * si / (samples-1) if span > 0 else 0
            ov = model.clip_overrides(anim, t)
            if anim['name'] == 'idle' and si == samples//2: idle_ov = ov
            posed = model.pose(ov)
            tot, arm, maxst, per_mesh = spike_stats(model, posed)
            for side in 'LR':
                tn = f'forearm_twist.{side}'
                if tn in model.name2node:
                    ni = model.name2node[tn]
                    bind_q = np.array(model.j['nodes'][ni].get('rotation',[0,0,0,1]),float)
                    q = ov.get(ni, {}).get('rotation', bind_q)
                    rel = qmul(q, np.array([-bind_q[0],-bind_q[1],-bind_q[2],bind_q[3]]))
                    twist_max = max(twist_max, math.degrees(2*math.acos(min(1,abs(rel[3])))))
            if worst is None or tot > worst['spikes']:
                worst = dict(clip=anim['name'], t=round(t,3), spikes=tot, arm_spikes=arm,
                             max_stretch=round(maxst,2), per_mesh=per_mesh)
                worst_posed = posed
        gaps = hand_gaps(model, worst_posed, bind_list)
        worst['twist_deg'] = round(twist_max,1)
        worst['hand_gap_delta'] = round(max([v[0]-v[1] for v in gaps.values()], default=0.0),4)
        rows.append(worst)
    # procedural overlays on idle
    if idle_ov is not None:
        base_loc = model.local_trs(idle_ov)
        for pname, ops in PROCS.items():
            ov = {k: dict(v) for k, v in idle_ov.items()}
            for bname, axis, ang in ops:
                if bname not in model.name2node: continue
                ni = model.name2node[bname]
                q = ov.get(ni, {}).get('rotation', base_loc[ni][1])
                ov.setdefault(ni, {})['rotation'] = qmul(q, axis_q(axis, ang))
            posed = model.pose(ov)
            tot, arm, maxst, per_mesh = spike_stats(model, posed)
            gaps = hand_gaps(model, posed, bind_list)
            rows.append(dict(clip=pname, t=0, spikes=tot, arm_spikes=arm,
                             max_stretch=round(maxst,2), per_mesh=per_mesh,
                             twist_deg=0, hand_gap_delta=round(
                                 max([v[0]-v[1] for v in gaps.values()], default=0.0),4)))
    # static weight cliffs in arm region
    cliffs = 0; cliff_max = 0.0; cliff_mesh = {}
    for m in model.meshes:
        e = np.unique(np.sort(np.vstack([m['idx'][:,[0,1]],m['idx'][:,[1,2]],m['idx'][:,[2,0]]]),1),axis=0)
        l1 = np.abs(m['D'][e[:,0]] - m['D'][e[:,1]]).sum(1)
        arm_e = (m['armw'][e] > 0.02).any(1)
        c = arm_e & (l1 > 1.0)
        cliffs += int(c.sum())
        if arm_e.any(): cliff_max = max(cliff_max, float(l1[arm_e].max()))
        if c.any(): cliff_mesh[m['name']] = int(c.sum())
    return dict(file=os.path.basename(path), path=path, bind_err=round(bind_err,5),
                tris=int(sum(len(m['idx']) for m in model.meshes)),
                cliffs=cliffs, cliff_max=round(cliff_max,2), cliff_mesh=cliff_mesh,
                rows=rows)

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--json')
    ap.add_argument('--samples', type=int, default=13)
    ap.add_argument('--max-bind-err', type=float, default=None,
                    help='fail (exit 1) if any bind_err exceeds this')
    ap.add_argument('--max-arm-spikes', type=int, default=None,
                    help='fail (exit 1) if any clip/proc arm_spikes exceeds this')
    ap.add_argument('files', nargs='+')
    a = ap.parse_args()
    out = []
    for f in a.files:
        r = audit(f, samples=a.samples); out.append(r)
        worst = sorted(r['rows'], key=lambda x: -x['spikes'])[:4]
        print(f"{r['file']:34s} tris={r['tris']:6d} bind_err={r['bind_err']:.4f} "
              f"cliffs={r['cliffs']} (maxL1 {r['cliff_max']})")
        for w in worst:
            print(f"   {w['clip']:14s} spikes={w['spikes']:4d} arm={w['arm_spikes']:4d} "
                  f"maxSt={w['max_stretch']:6.2f} twist={w['twist_deg']:5.1f} gapD={w['hand_gap_delta']:.4f} "
                  f"{dict(sorted(w['per_mesh'].items(), key=lambda kv:-kv[1])[:4])}")
    if a.json: json.dump(out, open(a.json,'w'), indent=1)
    bad = []
    for r in out:
        if a.max_bind_err is not None and r['bind_err'] > a.max_bind_err:
            bad.append(f"{r['file']}: bind_err {r['bind_err']} > {a.max_bind_err}")
        if a.max_arm_spikes is not None:
            w = max((row['arm_spikes'] for row in r['rows']), default=0)
            if w > a.max_arm_spikes:
                bad.append(f"{r['file']}: arm_spikes {w} > {a.max_arm_spikes}")
    for b in bad: print('GATE FAIL', b)
    sys.exit(1 if bad else 0)
