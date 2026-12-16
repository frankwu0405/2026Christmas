import bpy, sys, math
from mathutils import Vector
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2])
o=bpy.data.objects['Frank']; m=o.data
xs=[v.co for v in m.vertices if v.co.x>0.15 and v.co.z<0.43]
import statistics
print('n',len(xs))
for zc in [0.42,0.40,0.38,0.36,0.34,0.32,0.30,0.29]:
    s=[c for c in xs if abs(c.z-zc)<0.005]
    if s: print(zc, 'x %.3f..%.3f y %.3f..%.3f'%(min(c.x for c in s),max(c.x for c in s),min(c.y for c in s),max(c.y for c in s)))
print('minz',min(c.z for c in xs))
