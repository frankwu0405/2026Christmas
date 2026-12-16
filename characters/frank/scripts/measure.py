import bpy, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[-1])
o=bpy.data.objects['Milo']; V=[v.co.copy() for v in o.data.vertices]
def cen(f):
    s=[v for v in V if f(v)]
    if not s: return None
    n=len(s); return tuple(round(sum(v[i] for v in s)/n,3) for i in range(3))+(n,)
print('ARM L slices (x>0.12)')
for z0 in [0.62,0.6,0.58,0.55,0.52,0.49,0.46,0.43,0.40,0.38,0.36,0.34,0.32]:
    print(z0, cen(lambda v: v.x>0.12 and abs(v.z-z0)<0.01 and not (v.x<0.17 and z0>0.45 and False)))
print('ARM R slices (x<-0.12)')
for z0 in [0.55,0.49,0.43,0.40,0.36,0.32]:
    print(z0, cen(lambda v: v.x<-0.12 and abs(v.z-z0)<0.01))
print('LEG L')
for z0 in [0.36,0.3,0.22,0.15,0.08,0.04,0.01]:
    print(z0, cen(lambda v: v.x>0.0 and abs(v.z-z0)<0.01), min((v.y for v in V if v.x>0 and abs(v.z-z0)<0.01),default=None), max((v.y for v in V if v.x>0 and abs(v.z-z0)<0.01),default=None))
print('TORSO/HEAD')
for z0 in [0.42,0.5,0.58,0.63,0.66,0.69,0.75,0.8,0.9]:
    s=[v for v in V if abs(v.z-z0)<0.005 and abs(v.x)<0.12]
    print(z0, round(min(v.x for v in s),3),round(max(v.x for v in s),3), round(min(v.y for v in s),3),round(max(v.y for v in s),3))
