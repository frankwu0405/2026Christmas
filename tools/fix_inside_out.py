#!/usr/bin/env python3
"""Round-22 NPC arm-mesh root fix: inside-out garment shells.

Frank 2026-12-20: "the mesh of the npcs arm? Most of them are like this all
the time" -- skin panels/streaks down navy sleeves, torn white/green patches
on striped shirts, speckled forearms, in idle as much as in action clips.

Root cause (measured, signed volume): the sleeve shells in 13 of 16 crowd
role sources (outfits/modeled/frank_<role>_3d.glb) are modelled INSIDE-OUT
-- negative signed volume, winding and vertex normals pointing into the arm
(businessman jacket_sleeve_L/R -0.00041, security uniform_sleeve -0.0012,
student hoodie_sleeve -0.0010, ...; only giftclerk/barista/photographer
sleeves are correct). Consequences in the shipped crowd build:
  * crowdMat is FrontSide, so the sleeve's outer wall is backface-culled;
    the navy shape behind the arm is the far inner wall and the skin arm
    reads as sitting OUTSIDE its sleeve (Frank's navy screenshot exactly).
  * build_crowd offset_verts(+0.0014..0.0020) inflates along vertex
    normals, i.e. shrinks an inside-out sleeve further into the arm.
  * inverted normals shade the far wall wrong, adding to the torn read.
Staff copies are DoubleSide at runtime, so staff sleeves render, but with
inverted lighting normals.

Fix at the source so crowd rebuilds, staff repacks and any future build
inherit it: for every mesh primitive whose signed volume is clearly
negative (closed-ish shell, >=40 tris, vol < -2e-5 at ~1.0 model height;
round23 lowered 100->40: photographer tee_sleeve_L/R are 96 tris,
vol -0.00079, frac_out 0.00 and were missed in round22, as were
bobavendor apron_strap_1/-1 at 96 tris vol -0.00013),
reverse each triangle's winding and negate NORMAL. Positions, UVs, weights,
colours and clips untouched; edit is same-size in place. Open trim shells
(piping/placket, |vol| ~1e-5) are left alone. Idempotent: a second run
finds no negative volumes. Heroes (frank/sydney) are never touched.

Run: python3 tools/fix_inside_out.py [file.glb ...]
Default: outfits/modeled/frank_*_3d.glb (includes pianist).
Then rebuild crowd (tools/build_crowd.py) and repack staff
(gltfpack -cc -kn) -- see street/NPC_MESH.md round-22 addendum.
"""
import glob, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import load, acc, DT, NC

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def accessor_span(j, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    dt = np.dtype(DT[a['componentType']])
    n = NC[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', dt.itemsize * n)
    return a, dt, n, start, stride


def write_acc(j, buf, i, values):
    a, dt, n, start, stride = accessor_span(j, i)
    raw = values.astype(dt).tobytes()
    if stride == dt.itemsize * n:
        buf[start:start + len(raw)] = raw
    else:
        rows = np.frombuffer(raw, dtype=np.uint8).reshape(a['count'], dt.itemsize * n)
        for r in range(a['count']):
            buf[start + r * stride:start + r * stride + dt.itemsize * n] = rows[r].tobytes()


def fix(path):
    j, buf0 = load(path)
    buf = bytearray(buf0)
    flipped = []
    for nd in j['nodes']:
        if 'mesh' not in nd:
            continue
        for pr in j['meshes'][nd['mesh']]['primitives']:
            if 'indices' not in pr or 'POSITION' not in pr['attributes']:
                continue
            pos = acc(j, buf0, pr['attributes']['POSITION']).astype(float)
            idx = acc(j, buf0, pr['indices']).ravel().astype(np.int64).reshape(-1, 3)
            if len(idx) < 40:
                continue
            tri = pos[idx]
            vol = np.einsum('ij,ij->i', tri[:, 0],
                            np.cross(tri[:, 1], tri[:, 2])).sum() / 6.0
            if vol >= -2e-5:
                continue
            write_acc(j, buf, pr['indices'], idx[:, ::-1].ravel())
            if 'NORMAL' in pr['attributes']:
                nrm = acc(j, buf0, pr['attributes']['NORMAL']).astype(float)
                write_acc(j, buf, pr['attributes']['NORMAL'], -nrm)
            flipped.append((nd.get('name') or '?', len(idx), round(float(vol), 5)))
    if flipped:
        data = open(path, 'rb').read()
        ln = struct.unpack('<I', data[12:16])[0]
        off = 20 + ln
        bln = struct.unpack('<I', data[off:off + 4])[0]
        assert bln == len(buf), (bln, len(buf))
        with open(path, 'wb') as f:
            f.write(data[:off + 8])
            f.write(bytes(buf))
            f.write(data[off + 8 + bln:])
    print(os.path.basename(path), 'flipped', flipped or '-')
    return flipped


if __name__ == '__main__':
    files = sys.argv[1:] or sorted(
        glob.glob(os.path.join(REPO, 'outfits/modeled/frank_*_3d.glb')))
    for f in files:
        fix(f)
