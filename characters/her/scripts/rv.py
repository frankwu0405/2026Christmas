# usage: rv.py -- blend outprefix views scale cz [res] [colortype] [frame] [action]
import bpy, sys, math, os
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
blend,prefix,views=a[0],a[1],a[2].split(',')
scale=float(a[3]); cz=float(a[4]); res=int(a[5]) if len(a)>5 else 800
ct=a[6] if len(a)>6 else 'SINGLE'
frame=int(a[7]) if len(a)>7 else None; action=a[8] if len(a)>8 else None
bpy.ops.wm.open_mainfile(filepath=blend)
sc=bpy.context.scene
if action:
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
    arm.animation_data_create(); 
    for t in arm.animation_data.nla_tracks: t.mute=True
    arm.animation_data.action=bpy.data.actions[action]
    if bpy.data.actions[action].slots: arm.animation_data.action_slot=bpy.data.actions[action].slots[0]
if frame is not None: sc.frame_set(frame)
sc.render.engine='BLENDER_WORKBENCH'
sc.display.shading.light=os.environ.get('LIGHT','STUDIO'); sc.display.shading.color_type=ct
sc.display.shading.show_cavity=os.environ.get('CAV','0')=='1'
sc.render.resolution_x=res; sc.render.resolution_y=res
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=scale
co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
cx=float(os.environ.get('CX','0'))
for v in views:
    ang={'front':0,'side':90,'back':180,'3q':35,'left':-90,'3qb':145,'top':0}[v]
    r=math.radians(ang)
    co.location=Vector((cx*math.cos(r)+3*math.sin(r),-3*math.cos(r)+cx*math.sin(r),cz))
    co.rotation_euler=(math.radians(90),0,r)
    if v=='top': co.location=Vector((cx,0,3)); co.rotation_euler=(0,0,0)
    sc.render.filepath=f'{prefix}_{v}.png'
    bpy.ops.render.render(write_still=True)
