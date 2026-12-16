import bpy, sys
src,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
o=[x for x in bpy.data.objects if x.type=='MESH'][0]; o.name='Hi'; o.data.name='Hi'
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
m=o.data; zs=[v.co.z for v in m.vertices]; zmin=min(zs); s=1.0/(max(zs)-zmin)
for v in m.vertices: v.co.z-=zmin; v.co*=s
m.update(); bpy.ops.object.shade_smooth()
bpy.ops.wm.save_as_mainfile(filepath=outb)
