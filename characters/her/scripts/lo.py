import bpy, sys, numpy as np, xatlas, time
inb,outb,target=sys.argv[-3],sys.argv[-2],int(sys.argv[-1])
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Her']; bpy.context.view_layer.objects.active=o; o.select_set(True)
mod=o.modifiers.new('dec','DECIMATE'); mod.ratio=target/len(o.data.polygons); mod.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier='dec')
m=o.data
for a in list(m.attributes):
    if a.name=='mitten': m.attributes.remove(a)
nv=len(m.vertices); nf=len(m.polygons)
print('after dec',nv,nf, 'nontri',sum(1 for p in m.polygons if len(p.vertices)!=3))
V=np.empty(nv*3,np.float32); m.vertices.foreach_get('co',V); V=V.reshape(-1,3)
F=np.empty(nf*3,np.int32); m.polygons.foreach_get('vertices',F); F=F.reshape(-1,3)
t=time.time()
atlas=xatlas.Atlas(); atlas.add_mesh(V,F)
co=xatlas.ChartOptions(); co.max_iterations=2
po=xatlas.PackOptions(); po.resolution=2048; po.padding=3; po.bilinear=True; po.blockAlign=True
atlas.generate(co,po)
vmap,idx,uv=atlas[0]
print('xatlas',time.time()-t,'charts',atlas.chart_count,'util',atlas.utilization)
assert (vmap[idx].reshape(-1)==F.reshape(-1)).all()
ls=np.empty(nf,np.int32); m.polygons.foreach_get('loop_start',ls)
out=np.zeros((len(m.loops),2),np.float32)
order=(ls[:,None]+np.arange(3)[None]).reshape(-1)
out[order]=uv[idx].reshape(-1,2)
while m.uv_layers: m.uv_layers.remove(m.uv_layers[0])
ul=m.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv',out.reshape(-1))
for p in m.polygons: p.use_smooth=True
bpy.ops.wm.save_as_mainfile(filepath=outb)
