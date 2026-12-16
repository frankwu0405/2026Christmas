import bpy, sys
src, outblend, target = sys.argv[-3], sys.argv[-2], int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
o=[x for x in bpy.data.objects if x.type=='MESH'][0]; o.name='Milo'; o.data.name='Milo'
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
m=o.data; zs=[v.co.z for v in m.vertices]; zmin=min(zs); s=1.0/(max(zs)-zmin)
for v in m.vertices: v.co.z-=zmin; v.co*=s
m.update()
mod=o.modifiers.new('dec','DECIMATE'); mod.ratio=target/len(m.polygons)
bpy.ops.object.modifier_apply(modifier='dec')
import bmesh
bm=bmesh.new(); bm.from_mesh(o.data)
nm=[e for e in bm.edges if not e.is_manifold]
print('faces',len(o.data.polygons),'verts',len(o.data.vertices),'nonmanifold edges',len(nm), 'loose parts?')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
parts=[x for x in bpy.data.objects if x.type=='MESH']
print('parts',len(parts),[len(p.data.vertices) for p in parts][:20])
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active=bpy.data.objects['Milo']; bpy.ops.object.join()
bpy.ops.object.shade_smooth()
bpy.ops.wm.save_as_mainfile(filepath=outblend)
