# Flattens the sculpted eye lids and lip lines so the painted face sits on a smooth surface.
import bpy, bmesh, sys, math
from mathutils import Vector
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Frank']; m=o.data
bm=bmesh.new(); bm.from_mesh(m); bm.verts.ensure_lookup_table()
def w(v):
    x,y,z=v.co
    if v.normal.y>-0.35 or y>-0.06: return 0
    # eye band
    e=max(0,1-max(abs(abs(x)-0.064)/0.06, abs(z-0.792)/0.035))
    # mouth band
    mo=max(0,1-max(abs(x)/0.05, abs(z-0.712)/0.018))
    return min(1,max(e,mo)*1.6)
W={v.index:w(v) for v in bm.verts}
sel=[v for v in bm.verts if W[v.index]>0]
print('verts',len(sel))
for it in range(60):
    new={}
    for v in sel:
        nb=[e.other_vert(v).co for e in v.link_edges]
        avg=sum(nb,Vector())/len(nb)
        new[v]=v.co.lerp(avg,0.5*W[v.index])
    for v,c in new.items(): v.co=c
bm.to_mesh(m); bm.free(); m.update()
bpy.ops.wm.save_as_mainfile(filepath=outb)
