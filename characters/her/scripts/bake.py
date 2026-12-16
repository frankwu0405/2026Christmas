import bpy, sys, numpy as np
inb,outnpz,R=sys.argv[-3],sys.argv[-2],int(sys.argv[-1])
bpy.ops.wm.open_mainfile(filepath=inb)
bpy.data.objects['Rig'].data.pose_position='REST'
o=bpy.data.objects['Her']; m=o.data
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.cycles.device='CPU'
mat=bpy.data.materials.new('B'); mat.use_nodes=True; nt=mat.node_tree
for nd in list(nt.nodes): nt.nodes.remove(nd)
out=nt.nodes.new('ShaderNodeOutputMaterial'); em=nt.nodes.new('ShaderNodeEmission')
geo=nt.nodes.new('ShaderNodeNewGeometry'); tex=nt.nodes.new('ShaderNodeTexImage'); nt.links.new(em.outputs[0],out.inputs[0])
m.materials.clear(); m.materials.append(mat)
img=bpy.data.images.new('bk',R,R,float_buffer=True,alpha=True); tex.image=img; nt.nodes.active=tex
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
res={}
def bake(sock,key,typ='EMIT'):
    if sock is not None:
        for l in list(em.inputs[0].links): nt.links.remove(l)
        nt.links.new(sock,em.inputs[0])
    img.pixels.foreach_set(np.zeros(R*R*4,np.float32))
    bpy.ops.object.bake(type=typ,margin=0,use_clear=False)
    a=np.empty(R*R*4,np.float32); img.pixels.foreach_get(a); res[key]=a.reshape(R,R,4)
bake(geo.outputs['Position'],'pos')
bake(geo.outputs['Normal'],'nrm')
sc.cycles.samples=32
bake(None,'ao','AO')
np.savez_compressed(outnpz,**res); print('done')
