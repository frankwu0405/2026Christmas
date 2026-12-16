import bpy, sys, numpy as np
src,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
o=[x for x in bpy.data.objects if x.type=='MESH'][0]; o.name='Her'; o.data.name='Her'
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
m=o.data; n=len(m.vertices)
V=np.empty(n*3,np.float32); m.vertices.foreach_get('co',V); V=V.reshape(-1,3)
zmin=V[:,2].min(); s=1/(V[:,2].max()-zmin)
cx=(V[:,0].max()+V[:,0].min())/2
V[:,2]-=zmin; V[:,0]-=cx; V*=s
m.vertices.foreach_set('co',V.reshape(-1)); m.update()
for nm in ('custom_normal','sharp_edge','sharp_face'):
    a=m.attributes.get(nm)
    if a: m.attributes.remove(a)
for p in m.polygons: p.use_smooth=True
md=o.modifiers.new('s','LAPLACIANSMOOTH'); md.lambda_factor=0.5; md.iterations=2; md.use_volume_preserve=True; md.use_normalized=True
bpy.ops.object.modifier_apply(modifier='s')
print('verts',len(m.vertices),'faces',len(m.polygons))
bpy.ops.wm.save_as_mainfile(filepath=outb)
