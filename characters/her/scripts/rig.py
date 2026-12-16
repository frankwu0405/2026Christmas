import bpy, sys, numpy as np
from mathutils import Vector
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
inb,hib,labf,outb=sys.argv[-4:]
# hi-res face centres for label lookup
bpy.ops.wm.open_mainfile(filepath=hib)
hm=bpy.data.objects['Her'].data
HC=np.empty(len(hm.polygons)*3,np.float32); hm.polygons.foreach_get('center',HC); HC=HC.reshape(-1,3)
LAB=np.load(labf)
bpy.ops.wm.open_mainfile(filepath=inb)
mesh=bpy.data.objects['Her']; m=mesh.data
arm_d=bpy.data.armatures.new('Rig'); arm=bpy.data.objects.new('Rig',arm_d)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
eb=arm_d.edit_bones
def B(name,h,t,parent=None,conn=False):
    b=eb.new(name); b.head=Vector(h); b.tail=Vector(t)
    if parent: b.parent=eb[parent]; b.use_connect=conn
Yc=-0.037
B('hips',(0,Yc,0.36),(0,Yc,0.44))
B('spine',(0,Yc,0.44),(0,Yc,0.52),'hips',True)
B('chest',(0,Yc,0.52),(0,Yc,0.61),'spine',True)
B('neck',(0,Yc,0.61),(0,Yc,0.68),'chest',True)
B('head',(0,Yc,0.68),(0,Yc,0.98),'neck',True)
for s,k in (('L',1),('R',-1)):
    B('shoulder.'+s,(0.025*k,-0.045,0.60),(0.115*k,-0.05,0.595),'chest')
    B('upper_arm.'+s,(0.115*k,-0.05,0.595),(0.180*k,-0.052,0.51),'shoulder.'+s,True)
    B('forearm.'+s,(0.180*k,-0.052,0.51),(0.236*k,-0.056,0.428),'upper_arm.'+s,True)
    B('hand.'+s,(0.236*k,-0.056,0.428),(0.278*k,-0.058,0.358),'forearm.'+s,True)
    B('thigh.'+s,(0.054*k,-0.035,0.355),(0.052*k,-0.033,0.205),'hips')
    B('shin.'+s,(0.052*k,-0.033,0.205),(0.053*k,-0.030,0.085),'thigh.'+s,True)
    B('foot.'+s,(0.053*k,-0.030,0.085),(0.058*k,-0.13,0.02),'shin.'+s,True)
bpy.ops.armature.select_all(action='SELECT')
bpy.ops.armature.calculate_roll(type='GLOBAL_NEG_Y')
bpy.ops.object.mode_set(mode='OBJECT')
mesh.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active=arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
nv=len(m.vertices)
V=np.empty(nv*3,np.float32); m.vertices.foreach_get('co',V); V=V.reshape(-1,3)
vl=LAB[cKDTree(HC).query(V)[1]]
names=[g.name for g in mesh.vertex_groups]
G=np.zeros((nv,len(names)),np.float32)
for v in m.vertices:
    for g in v.groups: G[v.index,g.group]=g.weight
print('unweighted before',int((G.sum(1)==0).sum()))
gi={n:i for i,n in enumerate(names)}
# components -> mitten islands
E=np.empty(len(m.edges)*2,np.int32); m.edges.foreach_get('vertices',E); E=E.reshape(-1,2)
A=coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),shape=(nv,nv))
nc,comp=connected_components(A,directed=False)
sizes=np.bincount(comp); big=np.argmax(sizes)
for c in range(nc):
    if c==big: continue
    idx=np.where(comp==c)[0]; cen=V[idx].mean(0)
    if abs(cen[0])>0.2 and cen[2]<0.46:
        G[idx]=0; G[idx,gi['hand.L' if cen[0]>0 else 'hand.R']]=1
    else: print('other island',len(idx),cen.round(3))
print('islands',nc,sizes[np.argsort(-sizes)][:8])
# hair: only head / neck / chest / spine
x,y,z=V.T
hair=(vl==0)
keep=[gi[n] for n in ('head','neck','chest','spine')]
wh=np.clip((z-0.52)/0.20,0,1)**1.2
H=np.zeros((nv,len(names)),np.float32)
H[:,gi['head']]=wh
low=1-wh
H[:,gi['chest']]=low*np.clip((z-0.44)/0.10,0,1)
H[:,gi['spine']]=low*(1-np.clip((z-0.44)/0.10,0,1))
# blend near the scalp so hair/skin boundary does not tear: hair verts above 0.68 keep auto weights mixed
G[hair]=H[hair]
# smooth hair weights a few steps over the mesh graph so hair/jacket seams match
deg=np.asarray(A.sum(0)).ravel()+np.asarray(A.sum(1)).ravel()
S=(A+A.T).tocsr()
for it in range(6):
    Gn=(S@G)/np.maximum(S.sum(1),1)
    G[hair]=0.5*G[hair]+0.5*Gn[hair]
    G[hair][:, [i for i in range(len(names)) if i not in keep]]=0
mask=np.zeros(len(names),bool); mask[keep]=True
G[np.ix_(hair,~mask)]=0
# jacket and knit top never follow the legs
legs=[gi[n] for n in names if n.split('.')[0] in ('thigh','shin','foot')]
jk=np.isin(vl,[2,3])
lw=G[np.ix_(jk,legs)].sum(1)
G[np.ix_(jk,legs)]=0
G[jk,gi['hips']]+=lw
# waist band: fade leg influence out above the hip joints (hem underside stays with the hips)
f=np.clip((0.37-z)/0.04,0,1)
band=(f<1)&(np.abs(x)<0.17)
lw2=G[np.ix_(band,legs)]
G[band,gi['hips']]+=(lw2*(1-f[band,None])).sum(1)
G[np.ix_(band,legs)]=lw2*f[band,None]
G/=np.maximum(G.sum(1,keepdims=True),1e-6)
print('jacket verts moved off legs',int((lw>1e-3).sum()))
print('hair verts',int(hair.sum()),'unweighted after',int((G.sum(1)==0).sum()))
for g in mesh.vertex_groups:
    j=g.index; col=G[:,j]
    g.remove(list(range(nv)))
    nz=np.where(col>1e-3)[0]
    for w in np.unique(np.round(col[nz],3)):
        ids=nz[np.round(col[nz],3)==w]; g.add(ids.tolist(),float(w),'REPLACE')
np.save('out/vlab_lo.npy',vl)
bpy.ops.wm.save_as_mainfile(filepath=outb)
