import bpy, sys, math
from mathutils import Quaternion, Vector
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
arm=bpy.data.objects['Rig']; sc=bpy.context.scene; sc.render.fps=24
X,Y,Z=Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))
D=math.radians
for pb in arm.pose.bones: pb.rotation_mode='QUATERNION'
def rq(rots):
    q=Quaternion()
    for ax,ang in rots: q=Quaternion(ax,D(ang))@q
    return q
def base():
    return {'upper_arm.L':[(Y,10)],'upper_arm.R':[(Y,-10)],'forearm.L':[(X,-8)],'forearm.R':[(X,-8)]}
def merge(*ds):
    out={}
    for d in ds:
        for k,v in d.items(): out.setdefault(k,[]).extend(v)
    return out
def key(frame,pose,hips=(0,0,0)):
    for pb in arm.pose.bones:
        B=pb.bone.matrix_local.to_quaternion()
        R=rq(pose.get(pb.name,[]))
        pb.rotation_quaternion=B.inverted()@R@B
        pb.keyframe_insert('rotation_quaternion',frame=frame)
        if pb.name=='hips':
            pb.location=B.inverted()@Vector(hips)
            pb.keyframe_insert('location',frame=frame)
def clip(name,frames,keys):
    act=bpy.data.actions.new(name); act.use_fake_user=True
    arm.animation_data_create(); arm.animation_data.action=act
    for f,pose,hips in keys: key(f,pose,hips)
    tr=arm.animation_data.nla_tracks.new(); tr.name=name
    st=tr.strips.new(name,1,act); tr.mute=True
    arm.animation_data.action=None
    return act
# IDLE 0..48
def idle(t):
    s=math.sin(t*2*math.pi)
    return merge(base(),{'spine':[(X,1.5*s)],'chest':[(X,1.5*s)],'head':[(Y,2*math.sin(t*2*math.pi+1)),(X,-1*s)],
        'upper_arm.L':[(Y,-2*s)],'upper_arm.R':[(Y,2*s)]}),(0,0,0.002*s)
clip('idle',48,[(f,)+idle(f/48) for f in (0,12,24,36,48)])
# WALK 0..24 in place
def legs(lt,ls,lf,rt,rs,rf):
    return {'thigh.L':[(X,lt)],'shin.L':[(X,ls)],'foot.L':[(X,lf)],'thigh.R':[(X,rt)],'shin.R':[(X,rs)],'foot.R':[(X,rf)]}
def walkpose(ph):  # ph 0: L contact front
    poses={0:(legs(-24,6,12,18,14,-8),18,-0.010,6),
           6:(legs(-2,6,-2,-12,48,-20),0,0.008,0),
           12:(legs(18,14,-8,-24,6,12),-18,-0.010,-6),
           18:(legs(-12,48,-20,-2,6,-2),0,0.008,0),}
    lg,a,h,tw=poses[ph]
    return merge(base(),lg,{'upper_arm.L':[(X,a)],'upper_arm.R':[(X,-a)],'forearm.L':[(X,-12)],'forearm.R':[(X,-12)],
        'chest':[(X,4),(Z,tw)],'hips':[(Z,-tw*0.6)],'head':[(Z,-tw*0.5)]}),(0,0,h)
clip('walk',24,[(f,)+walkpose(f%24) for f in (0,6,12,18,24)])
# WAVE 0..48 (right hand)
def wave(f):
    if f==0 or f==48: return base(),(0,0,0)
    sw={8:0,14:1,20:-1,26:1,32:-1,38:1,42:0}[f]
    return merge(base(),{'shoulder.R':[(Y,12)],'upper_arm.R':[(X,-12),(Y,88)],'forearm.R':[(Y,42+16*sw)],'hand.R':[(Y,10*sw)],
        'head':[(Y,-6),(X,-3)],'chest':[(Y,-3)],'upper_arm.L':[(Y,4)]}),(0,0,0)
clip('wave',48,[(f,)+wave(f) for f in (0,8,14,20,26,32,38,42,48)])
# JUMP 0..30
crouch=lambda d,arms: (merge(base(),legs(-35*d,60*d,-25*d,-35*d,60*d,-25*d),{'spine':[(X,10*d)],'chest':[(X,6*d)],'head':[(X,-8*d)],
    'upper_arm.L':[(X,30*d)],'upper_arm.R':[(X,30*d)]},arms),(0,-0.04*d,-0.042*d))
up_arms={'upper_arm.L':[(Y,-105)],'upper_arm.R':[(Y,105)],'forearm.L':[(Y,-15)],'forearm.R':[(Y,15)]}
clip('jump',30,[
 (0,base(),(0,0,0)),
 (6,)+crouch(1,{}),
 (9,merge(base(),legs(5,0,10,5,0,10),{'upper_arm.L':[(Y,-60)],'upper_arm.R':[(Y,60)],'spine':[(X,-3)]}),(0,0,0.03)),
 (15,merge(base(),legs(-30,55,-10,-30,55,-10),up_arms,{'head':[(X,-6)]}),(0,0,0.16)),
 (21,merge(base(),legs(-8,10,0,-8,10,0),{'upper_arm.L':[(Y,-40)],'upper_arm.R':[(Y,40)]}),(0,0,0.0)),
 (24,)+crouch(0.7,{}),
 (30,base(),(0,0,0))])
for a in bpy.data.actions: print(a.name, a.frame_range[:])
arm.animation_data.action=bpy.data.actions['idle']
if bpy.data.actions['idle'].slots: arm.animation_data.action_slot=bpy.data.actions['idle'].slots[0]
bpy.ops.wm.save_as_mainfile(filepath=outb)
