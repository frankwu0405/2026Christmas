import bpy, bmesh, sys, numpy as np
from mathutils import Vector, Matrix
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Her']; m=o.data
bm=bmesh.new(); bm.from_mesh(m)
D0=Vector((0.510,-0.04,-0.859)).normalized()
def side(s):
    W=Vector((0.239*s,-0.056,0.422)); D=Vector((D0.x*s,D0.y,D0.z))
    return W,D
dele=[]
for v in bm.verts:
    c=v.co
    if c.z>0.45 or abs(c.x)<0.19: continue
    s=1 if c.x>0 else -1; W,D=side(s); q=c-W; t=q.dot(D)
    if t>0.004 and (q-D*t).length<0.075: dele.append(v)
print('delete',len(dele))
bmesh.ops.delete(bm,geom=dele,context='VERTS')
cl=bm.verts.layers.int.new('mitten')
def ell(center,ad,ay,ap,d):
    dd=Vector(d).normalized(); yy=Vector((0,1,0)); yy=(yy-dd*yy.dot(dd)).normalized(); pp=dd.cross(yy).normalized()
    R=Matrix(((pp.x*ap,yy.x*ay,dd.x*ad,center[0]),(pp.y*ap,yy.y*ay,dd.y*ad,center[1]),(pp.z*ap,yy.z*ay,dd.z*ad,center[2]),(0,0,0,1)))
    r=bmesh.ops.create_uvsphere(bm,u_segments=32,v_segments=20,radius=1.0,matrix=R)
    for v in r['verts']: v[cl]=1
for s in (1,-1):
    W,D=side(s)
    ell(W+D*0.034+Vector((0,0.002,0)),0.045,0.030,0.022,D)      # mitten
    ell(W+D*0.003,0.016,0.030,0.028,D)                          # wrist plug inside the cuff
    ell(W+D*0.020+Vector((0.004*s,-0.026,0)),0.018,0.013,0.012,Vector((0.30*s,-0.6,-0.74)))  # thumb
bmesh.ops.triangulate(bm,faces=bm.faces[:])
bm.to_mesh(m); bm.free(); m.update()
for p in m.polygons: p.use_smooth=True
print('verts',len(m.vertices),'tris',len(m.polygons))
bpy.ops.wm.save_as_mainfile(filepath=outb)
