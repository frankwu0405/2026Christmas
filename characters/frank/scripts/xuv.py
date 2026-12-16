import bpy, sys, numpy as np, xatlas, time
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Frank']; m=o.data
nv=len(m.vertices); nf=len(m.polygons)
V=np.empty(nv*3,np.float32); m.vertices.foreach_get('co',V); V=V.reshape(-1,3)
F=np.empty(nf*3,np.int32); m.polygons.foreach_get('vertices',F); F=F.reshape(-1,3)
t=time.time()
atlas=xatlas.Atlas(); atlas.add_mesh(V,F)
co=xatlas.ChartOptions(); co.max_iterations=2
po=xatlas.PackOptions(); po.resolution=2048; po.padding=3; po.bilinear=True; po.blockAlign=True
atlas.generate(co,po)
vmap,idx,uv=atlas[0]
print('xatlas',time.time()-t,'charts',atlas.chart_count,'util',atlas.utilization)
# idx rows correspond to input faces in order
loopuv=uv[idx].reshape(-1,2)
# loops of triangle polygons are in face order with loop_start
ls=np.empty(nf,np.int32); m.polygons.foreach_get('loop_start',ls)
lv=np.empty(nf*3,np.int32); m.loops.foreach_get('vertex_index',lv)
# xatlas keeps winding: idx[i] maps to F[i] order; check
assert (vmap[idx].reshape(-1)==F.reshape(-1)).all()
out=np.zeros((len(m.loops),2),np.float32)
order=(ls[:,None]+np.arange(3)[None]).reshape(-1)
out[order]=loopuv
while m.uv_layers: m.uv_layers.remove(m.uv_layers[0])
ul=m.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv',out.reshape(-1))
bpy.ops.wm.save_as_mainfile(filepath=outb)
