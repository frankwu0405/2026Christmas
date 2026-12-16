import bpy, sys, numpy as np
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2])
m=bpy.data.objects['Her'].data; n=len(m.vertices)
V=np.empty(n*3,np.float32); m.vertices.foreach_get('co',V); np.save(sys.argv[-1],V.reshape(-1,3))
