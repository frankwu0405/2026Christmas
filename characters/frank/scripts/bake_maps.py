import bpy, sys, math, numpy as np
sys.path.insert(0,'/home/user/work/scripts')
inb,outnpz,R=sys.argv[-3],sys.argv[-2],int(sys.argv[-1])
bpy.ops.wm.open_mainfile(filepath=inb)
rig=bpy.data.objects['Rig']; rig.data.pose_position='REST'
o=bpy.data.objects['Frank']; m=o.data
print('obj mat',o.matrix_world, 'rig',rig.matrix_world)
# region ids
src=open('/home/user/work/scripts/paint_hi.py').read()
ns={}
ns['math']=math; exec(src[src.index('def lerp'):src.index('EYES=')], ns)
names=['hair','skin','jacket','sweater','jeans','cuff','shoe','sole','lace']
ca=m.color_attributes.new('Reg','FLOAT_COLOR','CORNER')
cnt={}
import numpy as np
lab=np.array([names.index(ns['region'](f.center,f.normal)) for f in m.polygons])
# smooth hair/skin labels on the head by neighbour voting
import bmesh
bm=bmesh.new(); bm.from_mesh(m); bm.faces.ensure_lookup_table()
nb=[list({g.index for v in f.verts for g in v.link_faces if g.index!=f.index}) for f in bm.faces]
cz=np.array([f.calc_center_median().z for f in bm.faces]); bm.free()
H,S=names.index('hair'),names.index('skin')
ear=np.array([ns['is_ear'](f.center) for f in m.polygons])
head=np.where((cz>0.69)&((lab==H)|(lab==S))&~ear)[0]
for it in range(int(__import__('os').environ.get('VOTE','6'))):
    new=lab.copy()
    for i in head:
        ns_=nb[i]; h=sum(1 for j in ns_ if lab[j]==H); s_=sum(1 for j in ns_ if lab[j]==S)
        if h>s_ and lab[i]==S: new[i]=H
        elif s_>h and lab[i]==H: new[i]=S
    ch=(new!=lab).sum(); lab=new; print('vote',it,ch)
for k,f in enumerate(m.polygons):
    r=names[lab[k]]; cnt[r]=cnt.get(r,0)+1
    v=(lab[k]+0.5)/16
    for li in f.loop_indices: ca.data[li].color=(v,v,v,1)
print(cnt)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.cycles.device='CPU'
mat=bpy.data.materials.new('B'); mat.use_nodes=True; nt=mat.node_tree
for nd in list(nt.nodes): nt.nodes.remove(nd)
out=nt.nodes.new('ShaderNodeOutputMaterial'); em=nt.nodes.new('ShaderNodeEmission')
geo=nt.nodes.new('ShaderNodeNewGeometry'); attr=nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name='Reg'
tex=nt.nodes.new('ShaderNodeTexImage'); nt.links.new(em.outputs[0],out.inputs[0])
m.materials.clear(); m.materials.append(mat)
img=bpy.data.images.new('bk',R,R,float_buffer=True,alpha=True); tex.image=img; nt.nodes.active=tex
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
sc.render.bake.use_selected_to_active=False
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
bake(attr.outputs['Color'],'reg')
sc.cycles.samples=24
bake(None,'ao','AO')
np.savez_compressed(outnpz,**res)
print('done')
