import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=sys.argv[-1])
for o in bpy.data.objects:
    print(o.name, o.type, tuple(round(v,3) for v in o.dimensions), o.location[:], o.rotation_euler[:], o.scale[:])
    if o.type=='MESH':
        m=o.data; print(' verts',len(m.vertices),'faces',len(m.polygons),'uv',len(m.uv_layers),'colattr',len(m.color_attributes),'mats',[s.material and s.material.name for s in o.material_slots])
        import mathutils
        ws=[o.matrix_world@v.co for v in m.vertices]
        for i in range(3): print(' axis',i,min(w[i] for w in ws),max(w[i] for w in ws))
