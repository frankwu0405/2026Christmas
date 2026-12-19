#!/usr/bin/env python3
"""Shipped-GLB audit gate for NPC crowd/staff models.

The spike metric alone cannot see faceted decimated arms (bind edges
already 4-7 cm, collapse/faceting score zero), so this gate also reports,
per shipped file: weight cliffs, arm bind-edge p95, arm tris collapsing
to <35% bind area in cheer, idle hand position and walk hand travel
(neutral-pose proof). Run on gltfpack-unpacked shipped files:

  for f in street/chars/crowd/*.glb; do
    gltfpack -kv -kn -vpf -vtf -i $f -o /tmp/unpacked/$(basename $f); done
  python3 tools/audit_shipped.py /tmp/unpacked/*.glb
"""
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from audit_arms import Model, audit, PROCS, qmul, axis_q


def extra(path):
    m = Model(path)
    # arm bind-edge p95 + idle/walk hand proof
    edges = []
    for mesh in m.meshes:
        if mesh['name'].startswith('prop_'):
            continue
        e = mesh['bind_e'][mesh['arm_tri']]
        if len(e):
            edges.append(e.ravel())
    p95 = float(np.percentile(np.concatenate(edges), 95)) if edges else 0.0
    hands = {}
    for clip in ('idle', 'walk'):
        anim = next((a for a in m.j.get('animations', [])
                     if a['name'] == clip), None)
        if anim is None:
            continue
        span = min(m.clip_span(anim), 1.0) if clip == 'walk' \
            else m.clip_span(anim)
        pos = {s: [] for s in 'LR'}
        for f in np.linspace(0, 1, 9):
            w = m.world_mats(m.clip_overrides(anim, span * f))
            for s in 'LR':
                ni = m.name2node.get(f'hand.{s}')
                if ni is not None:
                    pos[s].append(w[ni][:3, 3])
        hands[clip] = {s: {'mean': [round(float(x), 3) for x in
                                     np.mean(pos[s], 0)],
                           'ztravel': round(float(np.ptp(
                               np.array(pos[s])[:, 2])), 3)}
                       for s in 'LR' if pos[s]}
    # cheer collapse: arm tris under 35% of bind area
    collapse = None
    anim = next((a for a in m.j.get('animations', [])
                 if a['name'] == 'idle'), None)
    if anim is not None:
        ov = m.clip_overrides(anim, m.clip_span(anim) / 2)
        base = m.local_trs(ov)
        ov = {k: dict(v) for k, v in ov.items()}
        for bname, axis, ang in PROCS['proc:cheer']:
            if bname not in m.name2node:
                continue
            ni = m.name2node[bname]
            q = ov.get(ni, {}).get('rotation', base[ni][1])
            ov.setdefault(ni, {})['rotation'] = qmul(q, axis_q(axis, ang))
        collapse = 0
        for mesh, posed in zip(m.meshes, m.pose(ov)):
            if mesh['name'].startswith('prop_'):
                continue
            def area(p):
                t = p[mesh['idx']]
                return 0.5 * np.linalg.norm(
                    np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1)
            ratio = area(posed) / np.maximum(area(mesh['bind']), 1e-12)
            collapse += int(((ratio < 0.35) & mesh['arm_tri']).sum())
    return {'arm_bind_edge_p95': round(p95, 4), 'hands': hands,
            'cheer_collapse_tris': collapse}


if __name__ == '__main__':
    out = []
    for f in sys.argv[1:]:
        r = audit(f)
        r.update(extra(f))
        out.append(r)
        worst = sorted(r['rows'], key=lambda x: -x['spikes'])[:3]
        idle = r['hands'].get('idle', {})
        walk = r['hands'].get('walk', {})
        print(f"{r['file']:24s} tris={r['tris']:6d} cliffs={r['cliffs']:4d} "
              f"bindEdgeP95={r['arm_bind_edge_p95']:.3f} "
              f"cheerCollapse={r['cheer_collapse_tris']} "
              f"idleHands L{idle.get('L', {}).get('mean')} "
              f"R{idle.get('R', {}).get('mean')} "
              f"walkZ L{walk.get('L', {}).get('ztravel')} "
              f"R{walk.get('R', {}).get('ztravel')}")
        for w in worst:
            print(f"   {w['clip']:14s} spikes={w['spikes']:4d} "
                  f"arm={w['arm_spikes']:4d} maxSt={w['max_stretch']:.2f}")
    if os.environ.get('AUDIT_JSON'):
        json.dump(out, open(os.environ['AUDIT_JSON'], 'w'), indent=1)
