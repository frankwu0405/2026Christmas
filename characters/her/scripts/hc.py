import bpy, sys, numpy as np
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2])
m=bpy.data.objects['Her'].data
C=np.empty(len(m.polygons)*3,np.float32); m.polygons.foreach_get('center',C); np.save(sys.argv[-1],C.reshape(-1,3))
N=np.empty(len(m.polygons)*3,np.float32); m.polygons.foreach_get('normal',N); np.save(sys.argv[-1].replace('HC','HN'),N.reshape(-1,3))
