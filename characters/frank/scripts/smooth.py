import bpy, sys
inb,outb,mode=sys.argv[-3],sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Hi']; bpy.context.view_layer.objects.active=o
for nm in ('custom_normal','sharp_edge','sharp_face'):
    a=o.data.attributes.get(nm)
    if a: o.data.attributes.remove(a)
for p in o.data.polygons: p.use_smooth=True
if mode=='lap':
    md=o.modifiers.new('s','LAPLACIANSMOOTH'); md.lambda_factor=0.6; md.iterations=3; md.use_volume_preserve=True; md.use_normalized=True
elif mode=='std':
    md=o.modifiers.new('s','SMOOTH'); md.factor=0.5; md.iterations=4
if mode!='none': bpy.ops.object.modifier_apply(modifier='s')
bpy.ops.wm.save_as_mainfile(filepath=outb)
