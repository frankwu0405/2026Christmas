import bpy, sys, math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
sc=bpy.context.scene; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light=__import__('os').environ.get('LIGHT','STUDIO'); sc.display.shading.color_type=a[5] if len(a)>5 else 'TEXTURE'
sc.render.resolution_x=600; sc.render.resolution_y=600
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=float(a[3])
co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
cz=float(a[2])
for v in a[4].split(','):
    r=math.radians({'front':0,'side':90,'3q':35,'back':180,'left':-90}[v])
    co.location=Vector((3*math.sin(r),-3*math.cos(r),cz)); co.rotation_euler=(math.radians(90),0,r)
    sc.render.filepath=f'{a[1]}_{v}.png'; bpy.ops.render.render(write_still=True)
