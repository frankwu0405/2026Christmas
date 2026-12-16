import bpy, sys
rigb,hib,outb,texpath=sys.argv[-4:]
bpy.ops.wm.open_mainfile(filepath=rigb)
with bpy.data.libraries.load(hib) as (src,dst): dst.objects=['Hi']
hi=dst.objects[0]; bpy.context.scene.collection.objects.link(hi)
lo=bpy.data.objects['Milo']
for nm in ('custom_normal','sharp_edge','sharp_face'):
    a=lo.data.attributes.get(nm)
    if a: lo.data.attributes.remove(a)
for p_ in lo.data.polygons: p_.use_smooth=True
bpy.ops.object.select_all(action='DESELECT')
lo.select_set(True); bpy.context.view_layer.objects.active=lo
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.4, island_margin=0.004)
bpy.ops.object.mode_set(mode='OBJECT')
img=bpy.data.images.new('MiloTex',2048,2048)
mat=bpy.data.materials.new('MiloMat'); mat.use_nodes=True; nt=mat.node_tree
bs=nt.nodes['Principled BSDF']; tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=img
nt.links.new(tx.outputs['Color'],bs.inputs['Base Color'])
bs.inputs['Roughness'].default_value=0.72
nt.nodes.active=tx
lo.data.materials.clear(); lo.data.materials.append(mat)
for a in list(lo.data.color_attributes): lo.data.color_attributes.remove(a)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.cycles.device='CPU'
hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active=lo
bk=sc.render.bake; bk.use_selected_to_active=True; bk.cage_extrusion=0.008; bk.max_ray_distance=0.03; bk.margin=8
bpy.ops.object.bake(type='EMIT')
img.filepath_raw=texpath; img.file_format='PNG'; img.save()
bpy.data.objects.remove(hi)
img.filepath=texpath; img.pack()
bpy.ops.wm.save_as_mainfile(filepath=outb)
print('baked')
