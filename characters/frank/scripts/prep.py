import bpy, sys, bmesh, math
from mathutils import Vector
src, outblend = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
o=[x for x in bpy.data.objects if x.type=='MESH'][0]
o.name='Milo'
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
m=o.data
zs=[v.co.z for v in m.vertices]; zmin=min(zs); h=max(zs)-zmin
s=1.0/h
for v in m.vertices:
    v.co.z-=zmin; v.co*=s
m.update()
# decimate
mod=o.modifiers.new('dec','DECIMATE'); mod.ratio=24000/len(m.polygons)
bpy.ops.object.modifier_apply(modifier='dec')
print('faces',len(o.data.polygons),'verts',len(o.data.vertices))
bpy.ops.object.shade_smooth()
bpy.ops.wm.save_as_mainfile(filepath=outblend)
