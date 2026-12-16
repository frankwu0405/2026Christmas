import bpy, sys, numpy as np, time
from mathutils import Vector
from mathutils.bvhtree import BVHTree
inb,out=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Her']; m=o.data
nf=len(m.polygons); nv=len(m.vertices)
C=np.empty(nf*3,np.float32); m.polygons.foreach_get('center',C); C=C.reshape(-1,3)
N=np.empty(nf*3,np.float32); m.polygons.foreach_get('normal',N); N=N.reshape(-1,3)
F=np.empty(nf*3,np.int32); m.polygons.foreach_get('vertices',F); F=F.reshape(-1,3)
V=np.empty(nv*3,np.float32); m.vertices.foreach_get('co',V); V=V.reshape(-1,3)
mit=np.zeros(nv,np.int32)
if 'mitten' in m.attributes: m.attributes['mitten'].data.foreach_get('value',mit)
bvh=BVHTree.FromPolygons([tuple(v) for v in V],[tuple(f) for f in F])
t=time.time()
def vis(d):
    d=Vector(d); r=np.zeros(nf,bool)
    for i in range(nf):
        c=Vector(C[i]); n=Vector(N[i])
        if n.dot(d)<=0.0: continue
        h=bvh.ray_cast(c+d*1e-4+n*2e-5,d,5.0)
        r[i]=h[0] is None
    return r
vf=vis((0,-1,0)); print('front',vf.sum(),time.time()-t)
vb=vis((0,1,0)); print('back',vb.sum(),time.time()-t)
th=np.full(nf,9.0,np.float32)
for i in range(nf):
    n=Vector(N[i]); c=Vector(C[i])
    h=bvh.ray_cast(c-n*1e-4,-n,1.0)
    if h[0] is not None: th[i]=h[3]
print('thick',time.time()-t)
np.savez_compressed(out,C=C,N=N,F=F,V=V,vf=vf,vb=vb,th=th,mit=mit)
