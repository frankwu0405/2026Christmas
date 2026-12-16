# region growing segmentation test on hi-res mesh
import bpy, sys, bmesh, math, heapq
from mathutils import Vector, kdtree
a=sys.argv[sys.argv.index('--')+1:]
inb,outb,thr=a[0],a[1],float(a[2])
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Hi']; m=o.data
bm=bmesh.new(); bm.from_mesh(m); bm.faces.ensure_lookup_table()
kd=kdtree.KDTree(len(bm.faces))
for f in bm.faces: kd.insert(f.calc_center_median(),f.index)
kd.balance()
cos_thr=math.cos(math.radians(thr))
def grow(seed, bound, conc_only=True):
    _,i,_=kd.find(Vector(seed)); out={i}; st=[i]
    while st:
        f=bm.faces[st.pop()]
        for e in f.edges:
            if len(e.link_faces)!=2: continue
            g=e.link_faces[0] if e.link_faces[1]==f else e.link_faces[1]
            if g.index in out: continue
            c=g.calc_center_median()
            if not bound(c): continue
            if f.normal.dot(g.normal)<cos_thr: continue
            out.add(g.index); st.append(g.index)
    return out
face=grow((0,-0.16,0.76), lambda c: c.z>0.66 and c.z<0.9)
print('face',len(face))
sweater=grow((0,-0.10,0.50), lambda c: 0.36<c.z<0.67 and abs(c.x)<0.11 and c.y<0.05)
print('sweater',len(sweater))
col=m.color_attributes.new('Seg','BYTE_COLOR','CORNER')
for f in m.polygons:
    c=(1,0.7,0.6,1) if f.index in face else ((1,1,1,1) if f.index in sweater else (0.3,0.3,0.3,1))
    for li in f.loop_indices: col.data[li].color=c
m.color_attributes.active_color=col
bpy.ops.wm.save_as_mainfile(filepath=outb)
