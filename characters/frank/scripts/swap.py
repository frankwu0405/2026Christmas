import bpy, sys
animb,hib,outb=sys.argv[-3:]
bpy.ops.wm.open_mainfile(filepath=animb)
with bpy.data.libraries.load(hib) as (s,d): d.objects=['Hi']
F=d.objects[0]; bpy.context.scene.collection.objects.link(F); F.name='Frank'; F.data.name='Frank'
old=bpy.data.objects['Milo']; rig=bpy.data.objects['Rig']
for g in old.vertex_groups: F.vertex_groups.new(name=g.name)
bpy.ops.object.select_all(action='DESELECT'); F.select_set(True); bpy.context.view_layer.objects.active=F
# make sure old mesh is at rest
for md in old.modifiers:
    if md.type=='ARMATURE': md.show_viewport=False
dt=F.modifiers.new('dt','DATA_TRANSFER'); dt.object=old; dt.use_vert_data=True
dt.data_types_verts={'VGROUP_WEIGHTS'}; dt.vert_mapping='POLYINTERP_NEAREST'
dt.layers_vgroup_select_src='ALL'; dt.layers_vgroup_select_dst='NAME'
bpy.ops.object.modifier_apply(modifier='dt')
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
bpy.ops.object.vertex_group_limit_total(limit=4)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
am=F.modifiers.new('Armature','ARMATURE'); am.object=rig; F.parent=rig
bpy.data.objects.remove(old)
F.data.materials.clear()
# UV
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.003, area_weight=0.0)
bpy.ops.object.mode_set(mode='OBJECT')
print('verts',len(F.data.vertices),'unweighted',sum(1 for v in F.data.vertices if not v.groups))
bpy.ops.wm.save_as_mainfile(filepath=outb)
