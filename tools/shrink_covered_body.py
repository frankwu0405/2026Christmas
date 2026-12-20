#!/usr/bin/env python3
"""Round-22 staff arm-mesh: shrink covered UniversalBody verts inward.

Staff copies (street/chars/<role>.glb) are gltfpack repacks of the modeled
sources with no crowd underlayer pass, so the skin body still shreds
through sleeves where the two shells' weights diverge in a pose (waiter
tray arm). This pre-repack step shrinks UniversalBody verts that sit under
a garment shell (nearest garment vert < 10mm, roughly parallel normals,
body not already deep inside) inward along their normals by up to 7mm
with edge-dilated falloff. Exposed skin (forearm below cuff, neck) has no
near parallel garment vert and is untouched. Positions only; same-size
in-place edit on a COPY -- sources stay clean for the crowd build, which
has its own underlayer pass in build_crowd.py.

Round-23: also offset over-layer shells (apron/straps/trim/cuff/belt/vest)
outward along their normals in the same copy. Source shells are modelled
coincident with the garment under them, so decimation-free staff still
shred at layer boundaries (barista apron sides, waiter vest armhole);
crowd build fixes the same layering via classify() offsets, staff had
none. Amounts are small (1.0-2.0mm at model height 1.0; first pass at
0.6-1.6mm left waiter vest fringe, raised after viewing renders) so straps and
apron panels sit proud without floating.

Run: python3 tools/shrink_covered_body.py in.glb out.glb
Then: gltfpack -cc -kn -i out.glb -o street/chars/<role>.glb
"""
import os, struct, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import load, acc
from fix_inside_out import write_acc

COVER = ('sleeve', 'jacket', 'blazer', 'flannel', 'hoodie', 'sweater',
         'coat', 'vest', 'apron', 'trouser', 'uniform', 'polo', 'shirt',
         'tee', 'turtleneck', 'striped_shirt')
SKIP = ('collar', 'cuff', 'hem', 'piping', 'placket', 'button', 'pocket',
        'lapel', 'strap', 'yoke')
# round23 over-layer outward offsets (first match wins, metres at h=1.0)
# +0.0008 vs armmesh branch on garment over-layers: main fix_arm_shells
# moved outer-garment source shells +0.8mm after the branch point.
# sleeve_hem/cuff unchanged (sleeve shells already +1.0mm in source);
# vest exact unchanged (outer shell, already +0.8mm in source).
OFFSET = (('bib_apron', 0.0026), ('waist_apron', 0.0026),
          ('apron_strap', 0.0028), ('apron_edge', 0.0028), ('apron_', 0.0026),
          ('gold_stripe', 0.0018), ('piping', 0.0028), ('vest_edge', 0.0028),
          ('_trim', 0.0024), ('sleeve_hem', 0.0016), ('sleeve_cuff', 0.0016),
          ('_cuff', 0.0024), ('belt', 0.0022), ('strap', 0.0026))
OFFSET_EXACT = {'vest': 0.0016}


def shrink(src, dst):
    j, buf0 = load(src)
    buf = bytearray(buf0)
    garment_pos, garment_nrm = [], []
    body = None
    offsets = []  # (prim, pos, nrm, amount, name) round23 over-layers
    for nd in j['nodes']:
        if 'mesh' not in nd:
            continue
        name = (nd.get('name') or '').lower()
        for pr in j['meshes'][nd['mesh']]['primitives']:
            if 'POSITION' not in pr['attributes'] or 'NORMAL' not in pr['attributes']:
                continue
            pos = acc(j, buf0, pr['attributes']['POSITION']).astype(float)
            nrm = acc(j, buf0, pr['attributes']['NORMAL']).astype(float)
            if nd.get('name') == 'UniversalBody':
                body = (pr, pos, nrm)
            if nd.get('name') != 'UniversalBody' and not name.startswith('prop_'):
                amt = OFFSET_EXACT.get(name.split('.')[0])
                if amt is None:
                    amt = next((a for k, a in OFFSET if k in name), None)
                if amt and 'buckle' not in name and 'bow' not in name \
                        and 'tail' not in name:
                    offsets.append((pr, pos, nrm, amt, name))
            if (nd.get('name') != 'UniversalBody'
                  and any(k in name for k in COVER)
                  and not any(k in name for k in SKIP)
                  and not name.startswith('prop_')):
                garment_pos.append(pos)
                garment_nrm.append(nrm)
    if body is None or not garment_pos:
        open(dst, 'wb').write(open(src, 'rb').read())
        print(os.path.basename(src), 'no body/garment, copied')
        return
    pr, pos, nrm = body
    G = np.vstack(garment_pos)
    GN = np.vstack(garment_nrm)
    GN /= np.maximum(np.linalg.norm(GN, axis=1, keepdims=True), 1e-9)
    n = nrm / np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    dist, idx = cKDTree(G).query(pos)
    parallel = np.einsum('ij,ij->i', n, GN[idx]) > 0.45
    outside = np.einsum('ij,ij->i', pos - G[idx], GN[idx]) > -0.002
    covered = (dist < 0.010) & parallel & outside
    # dilate over body edges for a cliff-free falloff
    tri = acc(j, buf0, pr['indices']).ravel().astype(np.int64).reshape(-1, 3)
    edges = np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    strength = covered.astype(float)
    for _ in range(2):
        nxt = strength.copy()
        np.maximum.at(nxt, edges[:, 0], strength[edges[:, 1]] * 0.55)
        np.maximum.at(nxt, edges[:, 1], strength[edges[:, 0]] * 0.55)
        strength = nxt
    new_pos = pos - n * (0.007 * strength)[:, None]
    write_acc(j, buf, pr['attributes']['POSITION'], new_pos)
    for opr, opos, onrm, amt, oname in offsets:
        on = onrm / np.maximum(np.linalg.norm(onrm, axis=1, keepdims=True), 1e-9)
        write_acc(j, buf, opr['attributes']['POSITION'], opos + on * amt)
    if offsets:
        print(os.path.basename(src), 'offset over-layers:',
              [(nm, amt) for _, _, _, amt, nm in offsets])
    data = open(src, 'rb').read()
    ln = struct.unpack('<I', data[12:16])[0]
    off = 20 + ln
    bln = struct.unpack('<I', data[off:off + 4])[0]
    with open(dst, 'wb') as f:
        f.write(data[:off + 8])
        f.write(bytes(buf))
        f.write(data[off + 8 + bln:])
    print(os.path.basename(src), f'covered {int(covered.sum())}/{len(pos)} UB verts shrunk')


if __name__ == '__main__':
    shrink(sys.argv[1], sys.argv[2])
