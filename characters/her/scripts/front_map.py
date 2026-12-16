import bpy, sys, math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
blend,out,S,X0,Z0=a[0],a[1],float(a[2]),float(a[3]),float(a[4]); ct=a[5] if len(a)>5 else 'SINGLE'
bpy.ops.wm.open_mainfile(filepath=blend)
sc=bpy.context.scene; W,H=1752,2336
sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light='FLAT' if ct=='FLAT' else 'STUDIO'
sc.display.shading.color_type='SINGLE' if ct=='FLAT' else ct
sc.render.resolution_x=W; sc.render.resolution_y=H; sc.render.film_transparent=True
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=H/S; cam.sensor_fit='VERTICAL'
co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
# image centre (W/2,H/2) corresponds to x=(W/2-X0)/S, z=(Z0-H/2)/S
co.location=Vector(((W/2-X0)/S,-3,(Z0-H/2)/S)); co.rotation_euler=(math.radians(90),0,0)
sc.render.filepath=out; bpy.ops.render.render(write_still=True)
