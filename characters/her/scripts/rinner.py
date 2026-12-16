# innermost surface radius around the head centre, as an equirect map (theta from front, elevation)
import bpy, sys, numpy as np, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2])
o=bpy.data.objects['Her']; dg=bpy.context.evaluated_depsgraph_get()
bvh=BVHTree.FromObject(o,dg)
C=Vector((0,-0.03,0.80)); W,H=720,360
R=np.full((H,W),9.0,np.float32)
for j in range(H):
    el=-math.pi/2+(j+0.5)/H*math.pi
    for i in range(W):
        th=-math.pi+(i+0.5)/W*2*math.pi    # th=0 -> front (-y)
        d=Vector((math.sin(th)*math.cos(el),-math.cos(th)*math.cos(el),math.sin(el)))
        h=bvh.ray_cast(C,d,1.0)
        if h[0] is not None: R[j,i]=(h[0]-C).length
np.save(sys.argv[-1],R); print('done',np.percentile(R[R<9],[5,50,95]))
