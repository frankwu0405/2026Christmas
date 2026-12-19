#!/usr/bin/env python3
"""Neutral idle/walk arm poses for NPC roles (2026-12-19 mesh fix).

Root cause (npc-root visual audit): every role's idle AND walk clip carried
its occupation arm pose (vendor/giftclerk cupped hands, bartender/security
zombie forearms, chef stirring, streetwearclerk left arm horizontal), so
NPCs walked holding nothing and every procedural overlay (cheer/photo/
clap/hold) compounded from a cupped base.

Fix: transplant the pianist's arm rotation tracks -- the one role whose
idle is arms-hanging neutral (hands at (+-0.194, 0.384, -0.004)) and whose
walk already swings (hand fore-aft travel ~0.138, like hero Frank) -- into
idle+walk of every other role. All roles share the same rig rest pose and
arm bone lengths (verified: rest rotations identical except forearm_twist
presence), so the tracks transplant 1:1. Occupation clips are untouched:
the occupation pose now appears only in the occupation clip, which is also
the only state where crPropOn() shows the baked prop.

Per-role exceptions (prop legitimately in hand outside the occupation):
  businessman L  briefcase is visible in idle/walk/wave (crPropOn); his L
                 arm already hangs at his side holding it, keep its tracks.
  performer wave L  guitar stays visible through wave/bow/chat.
Wave's non-waving L arm is also neutralised (it was cupped/stirring while
the R arm waved), except the two exceptions above.
Photographer/security/student/hipster/streetwearclerk props (camera,
flashlight+radio, cup, garment) end up carried at the side in idle/walk,
which is how people actually carry them between job beats; aimCam/radio
procedural overlays were re-aimed from neutral in street/src.html.

Operates in place on outfits/modeled/frank_<role>_3d.glb. Idempotent.
After running: rebuild crowd (tools/build_crowd.py) and re-pack staff
street/chars/*.glb from the sources with gltfpack -cc -kn.
Run: python3 tools/neutralize_idle_walk.py [role ...]
"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_npc_mesh import Editor, load, acc, REPO

ARM_BONES = ['shoulder', 'upper_arm', 'forearm', 'forearm_twist', 'hand']
ROLES = ['barista', 'bartender', 'bobavendor', 'businessman', 'chef',
         'cinema', 'fashionclerk', 'giftclerk', 'hipster', 'performer',
         'photographer', 'security', 'streetwearclerk', 'student',
         'vendor', 'waiter']
# (role, clip) -> sides to keep as authored
KEEP = {('businessman', 'idle'): 'L', ('businessman', 'walk'): 'L',
        ('businessman', 'wave'): 'L', ('performer', 'wave'): 'L'}


def track(j, buf, clip, bone):
    """(times, quats) rotation track of bone in clip, or None."""
    name2node = {n.get('name'): i for i, n in enumerate(j['nodes'])}
    anim = next(a for a in j['animations'] if a['name'] == clip)
    for ch in anim['channels']:
        if (ch['target']['path'] == 'rotation'
                and ch['target']['node'] == name2node.get(bone)):
            sm = anim['samplers'][ch['sampler']]
            return (acc(j, buf, sm['input']).ravel().astype(float),
                    acc(j, buf, sm['output']).astype(float))
    return None


def sample(times, quats, t):
    if t <= times[0]:
        return quats[0]
    if t >= times[-1]:
        return quats[-1]
    i = int(np.searchsorted(times, t) - 1)
    f = (t - times[i]) / max(times[i + 1] - times[i], 1e-9)
    a, b = quats[i], quats[i + 1]
    if np.dot(a, b) < 0:
        b = -b
    q = a * (1 - f) + b * f
    return q / np.linalg.norm(q)


def main(roles):
    pj, pbuf = load(os.path.join(REPO, 'outfits/modeled/frank_pianist_3d.glb'))
    neutral = {}
    for clip in ('idle', 'walk'):
        for side in 'LR':
            for bone in ARM_BONES:
                neutral[(clip, f'{bone}.{side}')] = track(
                    pj, pbuf, clip, f'{bone}.{side}')
    for role in roles:
        path = os.path.join(REPO, 'outfits/modeled', f'frank_{role}_3d.glb')
        j, buf = load(path)
        name2node = {n.get('name'): i for i, n in enumerate(j['nodes'])}
        ed = Editor(j, buf)
        changed = 0
        for clip in ('idle', 'walk', 'wave'):
            anim = next((a for a in j['animations'] if a['name'] == clip), None)
            if anim is None:
                continue
            sides = 'L' if clip == 'wave' else 'LR'  # wave: R arm is the wave
            keep = KEEP.get((role, clip), '')
            for ch in anim['channels']:
                if ch['target']['path'] != 'rotation':
                    continue
                bone = j['nodes'][ch['target']['node']].get('name') or ''
                base, _, side = bone.rpartition('.')
                if base not in ARM_BONES or side not in sides or side in keep:
                    continue
                src = neutral[('idle' if clip == 'wave' else clip, bone)]
                if src is None:
                    continue  # role has no forearm_twist bones
                sm = anim['samplers'][ch['sampler']]
                # copy source times too: some roles key walk arms with only
                # 2 constant keys (chef), resampling those would freeze the
                # swing. Clip spans match across roles (idle/wave 2 s, walk 1 s).
                sm['input'] = ed.add_accessor(src[0].astype(np.float32))
                sm['output'] = ed.add_accessor(src[1].astype(np.float32))
                changed += 1
        j.setdefault('extras', {})['neutralIdleWalk'] = 'pianist-tracks-v1'
        ed.save(path)
        print(f'{role}: {changed} arm rotation tracks neutralised')


if __name__ == '__main__':
    main(sys.argv[1:] or ROLES)
