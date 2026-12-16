import bpy, sys, math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
for _o in bpy.data.objects:
    if _o.type=='ARMATURE': _o.data.pose_position='REST'
sc=bpy.context.scene; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light='STUDIO'; sc.display.shading.color_type='SINGLE'
sc.display.shading.single_color=(1,1,1); sc.render.film_transparent=False
sc.render.resolution_x=1752; sc.render.resolution_y=2336
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=float(a[2])
co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(float(a[3]),-3,float(a[4])); co.rotation_euler=(math.radians(90),0,0)
sc.render.filepath=a[1]; bpy.ops.render.render(write_still=True)
