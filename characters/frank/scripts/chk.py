import bpy, sys, bmesh
bpy.ops.wm.open_mainfile(filepath=sys.argv[-1])
m=bpy.data.objects['Milo'].data
print('attrs',[a.name for a in m.attributes])
sf=m.attributes.get('sharp_face'); print('sharp faces', sum(1 for d in sf.data if d.value) if sf else None)
se=m.attributes.get('sharp_edge'); print('sharp edges', sum(1 for d in se.data if d.value) if se else None)
bm=bmesh.new(); bm.from_mesh(m); uv=bm.loops.layers.uv.active
seam=0
for e in bm.edges:
    if len(e.link_loops)==2:
        l1,l2=e.link_loops
        if (l1[uv].uv-l2.link_loop_next[uv].uv).length>1e-5: seam+=1
print('uv seam edges',seam,'of',len(bm.edges))
