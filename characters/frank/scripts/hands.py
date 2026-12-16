import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Frank']; m=o.data
names=[g.name for g in o.vertex_groups]; print([n for n in names if 'hand' in n or 'forearm' in n])
bm=bmesh.new(); bm.from_mesh(m)
dl=bm.verts.layers.deform.verify()
def ishand(c):
    ax=abs(c.x); t=(ax-0.228)*0.588+(0.40-c.z)*0.81
    return ax>0.15 and c.z<0.47 and t>0.016
dv=[v for v in bm.verts if ishand(v.co)]; print('delete',len(dv))
bmesh.ops.delete(bm,geom=dv,context='VERTS')
def ell(center,ax_d,ax_y,ax_p,d,s,gi):
    # basis: d (along hand), y, p = d x y
    dd=Vector(d).normalized(); yy=Vector((0,1,0)); pp=dd.cross(yy).normalized()
    R=Matrix(((pp.x*ax_p,yy.x*ax_y,dd.x*ax_d,center[0]),(pp.y*ax_p,yy.y*ax_y,dd.y*ax_d,center[1]),(pp.z*ax_p,yy.z*ax_y,dd.z*ax_d,center[2]),(0,0,0,1)))
    r=bmesh.ops.create_uvsphere(bm,u_segments=32,v_segments=20,radius=1.0,matrix=R)
    for v in r['verts']:
        v[dl].clear(); v[dl][gi]=1.0
    return r['verts']
for s,side in ((1,'L'),(-1,'R')):
    gi=names.index('hand.'+side)
    d=(0.586*s,0,-0.81)
    W=Vector((0.232*s,0.015,0.395))
    D=Vector(d)
    ell(W+D*0.038,0.043,0.033,0.025,d,s,gi)          # mitten
    ell(W+D*0.004,0.022,0.034,0.030,d,s,gi)          # wrist plug inside sleeve
    ell(W+D*0.026+Vector((0.002*s,-0.024,0)),0.019,0.014,0.013,(0.35*s,-0.55,-0.75),s,gi)  # thumb
bmesh.ops.triangulate(bm,faces=bm.faces[:])
bm.to_mesh(m); bm.free(); m.update()
for p in m.polygons: p.use_smooth=True
print('verts',len(m.vertices),'tris',len(m.polygons))
bpy.ops.wm.save_as_mainfile(filepath=outb)
