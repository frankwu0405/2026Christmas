# usage: blender-py render.py blend out_prefix views(comma: front,side,back,3q) [frame] [action]
import bpy, sys, math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
blend,prefix,views=a[0],a[1],a[2].split(',')
frame=int(a[3]) if len(a)>3 else None
action=a[4] if len(a)>4 else None
bpy.ops.wm.open_mainfile(filepath=blend)
sc=bpy.context.scene
if action:
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
    arm.animation_data_create(); arm.animation_data.action=bpy.data.actions[action]
    if hasattr(arm.animation_data,'action_slot') and bpy.data.actions[action].slots:
        arm.animation_data.action_slot=bpy.data.actions[action].slots[0]
if frame is not None: sc.frame_set(frame)
sc.render.engine='BLENDER_WORKBENCH'
sc.display.shading.light=__import__('os').environ.get('LIGHT','STUDIO')
sc.display.shading.color_type=a[5] if len(a)>5 else 'TEXTURE'
sc.render.resolution_x=600; sc.render.resolution_y=700
sc.render.film_transparent=False
w=bpy.data.worlds.new('w') if not sc.world else sc.world
sc.world=w
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=1.2
co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
for v in views:
    ang={'front':0,'side':90,'back':180,'3q':35,'left':-90}[v]
    r=math.radians(ang)
    # front = camera at -Y looking +Y
    co.location=Vector((3*math.sin(r),-3*math.cos(r),0.5))
    co.rotation_euler=(math.radians(90),0,r)
    sc.render.filepath=f'{prefix}_{v}.png'
    bpy.ops.render.render(write_still=True)
