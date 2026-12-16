import bpy, bmesh, sys, numpy as np
from mathutils import Vector
inb,lab,outb=sys.argv[-3],sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Her']; m=o.data; L=np.load(lab)
bm=bmesh.new(); bm.from_mesh(m); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
skinv=set()
for f in bm.faces:
    if L[f.index]==1:
        for v in f.verts: skinv.add(v.index)
def w(v):
    x,y,z=v.co
    if y>-0.05 or (v.normal.y>-0.3 and not (0.80<z<0.84 and abs(x)<0.09)): return 0
    if v.index not in skinv and not (z<0.85 and abs(x)<0.1 and z>0.80): return 0
    e=max(0,1-max(abs(abs(x)-0.056)/0.05, abs(z-0.828)/0.032))
    mo=max(0,1-max(abs(x)/0.065, abs(z-0.745)/0.02))
    return min(1,max(e,mo)*1.8)
W={v.index:w(v) for v in bm.verts}
sel=[v for v in bm.verts if W[v.index]>0]
print('verts',len(sel))
for it in range(140):
    new={}
    for v in sel:
        nb=[e.other_vert(v).co for e in v.link_edges]
        avg=sum(nb,Vector())/len(nb)
        new[v]=v.co.lerp(avg,0.5*W[v.index])
    for v,c in new.items(): v.co=c
bm.to_mesh(m); bm.free(); m.update()
bpy.ops.wm.save_as_mainfile(filepath=outb)
