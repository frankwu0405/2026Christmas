#!/usr/bin/env python3
"""Source-GLB mesh fixes for NPC staff/crowd models (2026-12-19 inspection).

Operates on outfits/modeled/frank_<role>_3d.glb in place (plain, uncompressed
GLBs; staff street/chars copies are re-packed afterwards with gltfpack -cc -kn,
crowd copies rebuilt with tools/build_crowd.py):

  cinema, vendor   UniversalBody hand weights are diluted (0 verts >0.5 to
                   hand.L/R, wrist rotation cannot move the hand). Transfer
                   all skin weights by nearest vertex from the photographer
                   UniversalBody (same 14,437-tri body, healthy hand weights);
                   forearm_twist weight folds into forearm (cinema/vendor
                   rigs have no twist bones).
  bartender,
  businessman      UniversalBody is the truncated 32,605-tri variant: legs are
                   stretched pillar/spike tris, feet missing (ymin=0.030).
                   Replace it with the barista UniversalBody (59,812 tris,
                   same 21-joint rig) minus hand-weighted triangles (both
                   roles carry a separate undecimated Hands mesh), feet
                   recoloured dark (barista cream sneakers -> dress shoes).

Run: python3 tools/fix_npc_mesh.py   (numpy only)
Idempotent-ish: re-running cinema/vendor transfer is a no-op in effect;
bartender/businessman graft re-applies from the same donor.
"""
import struct, json, os
import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DT = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
CT = {'uint8': 5121, 'uint16': 5123, 'uint32': 5125, 'float32': 5126}
TY = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}


def load(path):
    d = open(path, 'rb').read()
    ln = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + ln])
    off = 20 + ln
    bln = struct.unpack('<I', d[off:off + 4])[0]
    return j, d[off + 8:off + 8 + bln]


def acc(j, buf, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    dt = np.dtype(DT[a['componentType']])
    n = NC[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', dt.itemsize * n)
    raw = np.frombuffer(buf, dtype=np.uint8, count=a['count'] * stride,
                        offset=start).reshape(a['count'], stride)
    return raw[:, :dt.itemsize * n].copy().view(dt).reshape(a['count'], n)


def prim(j, name):
    for nd in j['nodes']:
        if nd.get('name') == name and 'mesh' in nd:
            return nd, j['meshes'][nd['mesh']]['primitives'][0]
    raise KeyError(name)


def attrs(j, buf, name):
    nd, p = prim(j, name)
    return ({k: acc(j, buf, v) for k, v in p['attributes'].items()},
            acc(j, buf, p['indices']).ravel(), p, nd)


def joint_names(j, nd):
    return [j['nodes'][x].get('name') for x in j['skins'][nd['skin']]['joints']]


class Editor:
    """Append new accessors/bufferViews, then compact the buffer to only
    referenced views on save."""
    def __init__(self, j, buf):
        self.j, self.buf = j, bytearray(buf)

    def add_accessor(self, arr):
        arr = np.ascontiguousarray(arr)
        while len(self.buf) % 4:
            self.buf.append(0)
        off = len(self.buf)
        self.buf += arr.tobytes()
        self.j['bufferViews'].append(
            {'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes})
        a = {'bufferView': len(self.j['bufferViews']) - 1,
             'componentType': CT[arr.dtype.name], 'count': len(arr),
             'type': TY[arr.shape[1] if arr.ndim > 1 else 1]}
        if arr.ndim > 1 and arr.shape[1] == 3 and arr.dtype.name == 'f4':
            a['min'] = arr.min(0).tolist()
            a['max'] = arr.max(0).tolist()
        self.j['accessors'].append(a)
        return len(self.j['accessors']) - 1

    def save(self, path):
        j = self.j
        # prune accessors no longer referenced (replaced UB attributes)
        used_acc = set()
        for m in j['meshes']:
            for p in m['primitives']:
                used_acc.update(p['attributes'].values())
                if 'indices' in p: used_acc.add(p['indices'])
                for t in p.get('targets', []): used_acc.update(t.values())
        for a in j.get('animations', []):
            for sm in a['samplers']:
                used_acc.add(sm['input']); used_acc.add(sm['output'])
        for sk in j.get('skins', []):
            if 'inverseBindMatrices' in sk: used_acc.add(sk['inverseBindMatrices'])
        remap = {old: i for i, old in enumerate(sorted(used_acc))}
        j['accessors'] = [j['accessors'][o] for o in sorted(used_acc)]
        for m in j['meshes']:
            for p in m['primitives']:
                p['attributes'] = {k: remap[v] for k, v in p['attributes'].items()}
                if 'indices' in p: p['indices'] = remap[p['indices']]
                for t in p.get('targets', []):
                    for k in t: t[k] = remap[t[k]]
        for a in j.get('animations', []):
            for sm in a['samplers']:
                sm['input'] = remap[sm['input']]; sm['output'] = remap[sm['output']]
        for sk in j.get('skins', []):
            if 'inverseBindMatrices' in sk:
                sk['inverseBindMatrices'] = remap[sk['inverseBindMatrices']]
        used = []
        for a in j['accessors']:
            if 'bufferView' in a and a['bufferView'] not in used:
                used.append(a['bufferView'])
        for im in j.get('images', []):
            if 'bufferView' in im and im['bufferView'] not in used:
                used.append(im['bufferView'])
        remap, newbuf = {}, bytearray()
        for old in used:
            bv = j['bufferViews'][old]
            while len(newbuf) % 4:
                newbuf.append(0)
            remap[old] = len(remap)
            start = bv.get('byteOffset', 0)
            data = bytes(self.buf[start:start + bv['byteLength']])
            bv['byteOffset'] = len(newbuf)
            newbuf += data
        j['bufferViews'] = [j['bufferViews'][o] for o in used]
        for a in j['accessors']:
            if 'bufferView' in a:
                a['bufferView'] = remap[a['bufferView']]
        for im in j.get('images', []):
            if 'bufferView' in im:
                im['bufferView'] = remap[im['bufferView']]
        j['buffers'][0]['byteLength'] = len(newbuf)
        js = json.dumps(j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        newbuf += b'\0' * (-len(newbuf) % 4)
        out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(newbuf))
        out += struct.pack('<I4s', len(js), b'JSON') + js
        out += struct.pack('<I4s', len(newbuf), b'BIN\0') + bytes(newbuf)
        open(path, 'wb').write(out)


def src(role):
    return os.path.join(REPO, 'outfits/modeled', f'frank_{role}_3d.glb')


def hand_counts(j, buf, name='UniversalBody'):
    a, idx, p, nd = attrs(j, buf, name)
    joints = joint_names(j, nd)
    res = {}
    for hn in ('hand.L', 'hand.R'):
        hi = joints.index(hn)
        w = np.where(a['JOINTS_0'] == hi, a['WEIGHTS_0'], 0).max(1)
        res[hn] = (int((w > 0.5).sum()), round(float(w.sum()), 1))
    return res


def fix_hand_weights(role):
    dj, dbuf = load(src('photographer'))
    da, _, _, dnd = attrs(dj, dbuf, 'UniversalBody')
    djoints = joint_names(dj, dnd)
    path = src(role)
    j, buf = load(path)
    a, idx, p, nd = attrs(j, buf, 'UniversalBody')
    joints = joint_names(j, nd)
    print(role, 'hand weights before', hand_counts(j, buf))
    # nearest donor vertex (chunked brute force; ~8.6k x 8.5k)
    pos, dpos = a['POSITION'], da['POSITION']
    nn = np.empty(len(pos), dtype=np.int64)
    for s in range(0, len(pos), 512):
        d = ((pos[s:s + 512, None, :] - dpos[None]) ** 2).sum(-1)
        nn[s:s + 512] = d.argmin(1)
    print(role, 'NN max dist', float(np.linalg.norm(pos - dpos[nn], axis=1).max()))
    # donor weights per joint name; twist folds into forearm
    wmap = {}
    for k, jn in enumerate(djoints):
        w = np.where(da['JOINTS_0'] == k, da['WEIGHTS_0'], 0).max(1)[nn]
        tgt = jn.replace('forearm_twist', 'forearm')
        wmap[tgt] = wmap.get(tgt, 0) + w
    W = np.stack([wmap.get(jn, np.zeros(len(pos))) for jn in joints], 1)
    W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
    top = np.argsort(-W, axis=1)[:, :4]
    weights = np.take_along_axis(W, top, 1).astype(np.float32)
    weights /= weights.sum(1, keepdims=True)
    ed = Editor(j, buf)
    p['attributes']['JOINTS_0'] = ed.add_accessor(top.astype(np.uint8))
    p['attributes']['WEIGHTS_0'] = ed.add_accessor(weights)
    ed.save(path)
    j2, buf2 = load(path)
    print(role, 'hand weights after ', hand_counts(j2, buf2))


def graft_body(role):
    dj, dbuf = load(src('barista'))
    da, didx, _, dnd = attrs(dj, dbuf, 'UniversalBody')
    djoints = joint_names(dj, dnd)
    path = src(role)
    j, buf = load(path)
    a, idx, p, nd = attrs(j, buf, 'UniversalBody')
    joints = joint_names(j, nd)
    assert djoints == joints, (djoints, joints)
    print(role, 'UB before tris', len(idx) // 3,
          'ymin', float(a['POSITION'][:, 1].min()))
    hw = np.zeros(len(da['POSITION']))
    for hn in ('hand.L', 'hand.R'):
        hi = djoints.index(hn)
        hw = np.maximum(hw, np.where(da['JOINTS_0'] == hi, da['WEIGHTS_0'], 0).max(1))
    tri = didx.reshape(-1, 3)
    tri = tri[~(hw[tri] > 0.5).any(1)]           # separate Hands mesh covers hands
    used, inv = np.unique(tri, return_inverse=True)
    col = da['COLOR_0'][used].copy()
    pos = da['POSITION'][used]
    col[pos[:, 1] < 0.062] = (0.055, 0.038, 0.028)  # dark dress shoes
    ed = Editor(j, buf)
    p['attributes']['POSITION'] = ed.add_accessor(pos.astype(np.float32))
    p['attributes']['NORMAL'] = ed.add_accessor(da['NORMAL'][used].astype(np.float32))
    p['attributes']['COLOR_0'] = ed.add_accessor(col.astype(np.float32))
    p['attributes']['JOINTS_0'] = ed.add_accessor(da['JOINTS_0'][used].astype(np.uint8))
    p['attributes']['WEIGHTS_0'] = ed.add_accessor(da['WEIGHTS_0'][used].astype(np.float32))
    p['indices'] = ed.add_accessor(inv.reshape(-1).astype(np.uint32))
    ed.save(path)
    j2, buf2 = load(path)
    a2, idx2, _, _ = attrs(j2, buf2, 'UniversalBody')
    tri2 = a2['POSITION'][idx2.reshape(-1, 3)]
    e = np.stack([np.linalg.norm(tri2[:, 0] - tri2[:, 1], axis=1),
                  np.linalg.norm(tri2[:, 1] - tri2[:, 2], axis=1),
                  np.linalg.norm(tri2[:, 2] - tri2[:, 0], axis=1)], 1)
    print(role, 'UB after tris', len(idx2) // 3, 'ymin',
          float(a2['POSITION'][:, 1].min()),
          'verts y<.035', int((a2['POSITION'][:, 1] < 0.035).sum()),
          'maxedge', round(float(e.max()), 3),
          'spikes', int(((e.max(1) > 0.09) &
                         (e.max(1) / np.maximum(e.min(1), 1e-9) > 18)).sum()))


if __name__ == '__main__':
    for r in ('cinema', 'vendor'):
        fix_hand_weights(r)
    for r in ('bartender', 'businessman'):
        graft_body(r)
