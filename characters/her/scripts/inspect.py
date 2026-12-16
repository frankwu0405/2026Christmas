import bpy, sys, math, bmesh
from mathutils import Vector
src,outp=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
objs=[x for x in bpy.data.objects]; print('objects',[(x.name,x.type) for x in objs])
o=[x for x in objs if x.type=='MESH'][0]
print('materials',[m.name for m in o.data.materials], 'images',[i.name for i in bpy.data.images], 'uv',[u.name for u in o.data.uv_layers],'colattr',[c.name for c in o.data.color_attributes])
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
m=o.data
import numpy as np
V=np.array([v.co[:] for v in m.vertices]); print('verts',len(V),'faces',len(m.polygons),'bbox',V.min(0),V.max(0))
zmin=V[:,2].min(); s=1/(V[:,2].max()-zmin)
for v in m.vertices: v.co.z-=zmin; v.co*=s
m.update()
bm=bmesh.new(); bm.from_mesh(m)
print('nonmanifold edges',sum(1 for e in bm.edges if not e.is_manifold),'boundary',sum(1 for e in bm.edges if e.is_boundary))
import collections
# loose parts
bm.verts.ensure_lookup_table()
seen=set(); parts=[]
for v in bm.verts:
    if v.index in seen: continue
    st=[v]; seen.add(v.index); n=0
    while st:
        a=st.pop(); n+=1
        for e in a.link_edges:
            b=e.other_vert(a)
            if b.index not in seen: seen.add(b.index); st.append(b)
    parts.append(n)
print('parts',sorted(parts,reverse=True)[:10])
V=np.array([v.co[:] for v in m.vertices])
for z in (0.9,0.8,0.7,0.6,0.55,0.5,0.45,0.4,0.3,0.15,0.05):
    sl=V[np.abs(V[:,2]-z)<0.004]
    print('z',z,'x',sl[:,0].min().round(3),sl[:,0].max().round(3),'y',sl[:,1].min().round(3),sl[:,1].max().round(3))
bpy.ops.wm.save_as_mainfile(filepath=outp)
