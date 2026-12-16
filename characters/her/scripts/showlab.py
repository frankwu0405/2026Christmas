# usage: showlab.py -- blend labels.npy outprefix views scale cz [res] [cx]
import bpy, sys, numpy as np, math, os
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); L=np.load(a[1])
o=bpy.data.objects['Her']; m=o.data
P=np.array([[0.45,0.22,0.12],[0.98,0.78,0.70],[0.92,0.90,0.82],[0.6,0.85,0.95],[0.15,0.15,0.2],[0.9,0.2,0.2],[1,0.6,0.9]],np.float32)
ca=m.color_attributes.new('Lab','BYTE_COLOR','CORNER')
col=np.repeat(np.c_[P[L],np.ones(len(L))],3,axis=0)
ca.data.foreach_set('color',col.reshape(-1).astype(np.float32))
m.color_attributes.active_color=ca
sc=bpy.context.scene; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light='STUDIO'; sc.display.shading.color_type='VERTEX'
res=int(a[6]) if len(a)>6 else 700; sc.render.resolution_x=res; sc.render.resolution_y=res
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=float(a[4])
co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
cz=float(a[5]); cx=float(a[7]) if len(a)>7 else 0
for v in a[3].split(','):
    ang={'front':0,'side':90,'back':180,'3q':35,'left':-90,'3qb':145,'3qbl':-145}[v]; r=math.radians(ang)
    co.location=Vector((cx*math.cos(r)+3*math.sin(r),-3*math.cos(r)+cx*math.sin(r),cz)); co.rotation_euler=(math.radians(90),0,r)
    sc.render.filepath=f'{a[2]}_{v}.png'; bpy.ops.render.render(write_still=True)
