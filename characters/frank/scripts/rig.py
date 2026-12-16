import bpy, sys
from mathutils import Vector
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
mesh=bpy.data.objects['Milo']
arm_d=bpy.data.armatures.new('Rig'); arm=bpy.data.objects.new('Rig',arm_d)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
eb=arm_d.edit_bones
def B(name,h,t,parent=None,conn=False,roll=0):
    b=eb.new(name); b.head=Vector(h); b.tail=Vector(t); b.roll=roll
    if parent: b.parent=eb[parent]; b.use_connect=conn
    return b
Y=0.02
B('hips',(0,Y,0.37),(0,Y,0.45))
B('spine',(0,Y,0.45),(0,Y,0.53),'hips',True)
B('chest',(0,Y,0.53),(0,Y,0.62),'spine',True)
B('neck',(0,Y,0.62),(0,Y,0.685),'chest',True)
B('head',(0,Y,0.685),(0,Y,0.98),'neck',True)
for s,k in (('L',1),('R',-1)):
    B('shoulder.'+s,(0.025*k,Y,0.6),(0.11*k,0.02,0.585),'chest')
    B('upper_arm.'+s,(0.11*k,0.02,0.585),(0.17*k,0.025,0.48),'shoulder.'+s,True)
    B('forearm.'+s,(0.17*k,0.025,0.48),(0.228*k,0.015,0.40),'upper_arm.'+s,True)
    B('hand.'+s,(0.228*k,0.015,0.40),(0.275*k,0.015,0.335),'forearm.'+s,True)
    B('thigh.'+s,(0.065*k,0.025,0.36),(0.064*k,0.025,0.215),'hips')
    B('shin.'+s,(0.064*k,0.025,0.215),(0.064*k,0.03,0.07),'thigh.'+s,True)
    B('foot.'+s,(0.064*k,0.03,0.07),(0.07*k,-0.06,0.02),'shin.'+s,True)
# consistent rolls: point local Z forward-ish
bpy.ops.armature.select_all(action='SELECT')
bpy.ops.armature.calculate_roll(type='GLOBAL_NEG_Y')
bpy.ops.object.mode_set(mode='OBJECT')
mesh.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active=arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
vg=mesh.vertex_groups
empty=[g.name for g in vg if not any(g.index in [x.group for x in v.groups] for v in mesh.data.vertices[:0])]
unw=sum(1 for v in mesh.data.vertices if not v.groups)
print('vertex groups',len(vg),'unweighted verts',unw)
bpy.ops.wm.save_as_mainfile(filepath=outb)
