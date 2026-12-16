import bpy, sys
inb,out=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
arm=bpy.data.objects['Rig']
arm.animation_data.action=None
for t in arm.animation_data.nla_tracks: t.mute=False
bpy.context.scene.frame_set(0)
kw=dict(filepath=out,export_format='GLB',export_animation_mode='ACTIONS',export_image_format='JPEG',export_jpeg_quality=88,
        export_skins=True,export_animations=True,export_morph=False,export_cameras=False,export_lights=False)
try: bpy.ops.export_scene.gltf(**kw)
except TypeError as e:
    print('retry',e); kw.pop('export_jpeg_quality',None); bpy.ops.export_scene.gltf(**kw)
