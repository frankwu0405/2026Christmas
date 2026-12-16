import bpy, sys, math
from mathutils import Vector
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Hi']; m=o.data
import bmesh
bm=bmesh.new(); bm.from_mesh(m)
def near(c): return c.y<-0.06 and ((0.025<abs(c.x)<0.1 and 0.775<c.z<0.812) or (abs(c.x)<0.03 and 0.70<c.z<0.72))
for it in range(2):
    es=set()
    for f in bm.faces:
        if near(f.calc_center_median()): es.update(f.edges)
    bmesh.ops.subdivide_edges(bm,edges=list(es),cuts=1,use_grid_fill=True)
bmesh.ops.triangulate(bm,faces=bm.faces[:])
bm.to_mesh(m); bm.free(); print('hi faces',len(m.polygons))
def hx(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return [(x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4) for x in c]
C=dict(hair=hx('3b2a22'),skin=hx('f4cfb4'),jacket=hx('262324'),sweater=hx('f1ede5'),jeans=hx('4d6d9a'),cuff=hx('6a89b3'),
  shoe=hx('202024'),sole=hx('f3f1ec'),eye=hx('2c1e18'),iris=hx('5a3a2a'),eyehi=hx('ffffff'),blush=hx('f3a493'),mouth=hx('d88c82'),lace=hx('ecebe6'))
def lerp(pts,z):
    if z<=pts[0][0]: return pts[0][1]
    for (z0,a),(z1,b) in zip(pts,pts[1:]):
        if z<=z1: return a+(b-a)*(z-z0)/(z1-z0)
    return pts[-1][1]
LP=[(0.40,-0.025),(0.56,-0.027),(0.60,-0.037),(0.64,-0.045)]
RP=[(0.40,0.032),(0.48,0.028),(0.56,0.022),(0.60,0.032),(0.64,0.04)]
def skull(y,z):
    zs=[0.75,0.77,0.79,0.81]; A=[0.112,0.116,0.120,0.124]; B=[0.089,0.104,0.109,0.116]
    zc=min(max(z,0.75),0.81); a=lerp(list(zip(zs,A)),zc); b=lerp(list(zip(zs,B)),zc)
    return a+(b-a)*y/0.08
def is_ear(p):
    x,y,z=p; ax=abs(x)
    return 0.733<z<0.818 and -0.005<y<0.08 and ax>0.10 and ax>skull(y,z)+0.006
def region(p,n):
    x,y,z=p; ax=abs(x)
    if z<0.075 and ax<0.13:
        if z<0.021: return 'sole'
        if y<-0.06 and z<0.038: return 'sole'
        xc=0.075 if x>0 else -0.075
        if abs(x-xc)<0.014 and -0.06<y<0.0 and 0.035<z<0.075 and n.z>0.35: return 'lace'
        return 'shoe'
    t=(ax-0.228)*0.588+(0.40-z)*0.81
    if ax>0.15 and z<0.47 and t>0.012: return 'skin'
    if z<0.358 and ax<0.13:
        return 'cuff' if z<0.108 else 'jeans'
    if z<0.655:
        if ax<0.13 and z>0.36 and y<-0.035 and lerp(LP,z)<x<lerp(RP,z): return 'sweater'
        r=math.hypot(x,y-0.01)
        if z>0.612 and r<0.058 and y<-0.01: return 'sweater'
        return 'jacket'
    if z<0.676 and y>-0.03 and math.hypot(x,y-0.015)>0.064: return 'jacket'   # back collar rim
    if z<0.69: return 'skin'
    # head
    if is_ear(p): return 'skin'   # ears
    if -0.045<y<0.045 and ax>0.09 and z>0.808: return 'hair'
    if y<-0.02:
        return 'hair' if z>0.822+0.6*x*x-max(0,ax-0.09)*0.9 else 'skin'
    zb=0.795-min(max((y-0.0)/0.035,0),1)*0.10
    return 'hair' if z>zb else 'skin'
EYES=[(-0.0625,0.7925),(0.0625,0.7925)]
def mix(a,b,k): return [a[i]*(1-k)+b[i]*k for i in range(3)]
def detail(p,base,n):
    x,y,z=p
    if base!='skin' or y>-0.07 or z<0.69: return C[base]
    for ex,ez in EYES:
        dx=(x-ex)/0.0285; dz=(z-ez)/(0.0115 if z>ez else 0.0095)
        if dx*dx+dz*dz<1.0:
            s=1 if ex>0 else -1
            for hx_,hz_,hr in ((ex-0.008*s,0.7965,0.0045),(ex+0.007*s,0.789,0.0021)):
                if (x-hx_)**2+(z-hz_)**2<hr*hr: return C['eyehi']
            di=math.hypot((x-ex)/0.017,(z-ez)/0.0125)
            return C['eye'] if di>1 else mix(C['eye'],C['iris'],0.35*(1-di))
    if abs(x)<0.016 and 0.706<z<0.716:
        k=0.55*(1-abs(x)/0.016); return mix(C['skin'],C['mouth'],k)
    for ex,ez in EYES:
        d=((x-ex*1.3)/0.024)**2+((z-0.758)/0.014)**2
        if d<1: return mix(C['skin'],C['blush'],0.5*(1-d))
    return C['skin']
ca=m.color_attributes.new('Col','FLOAT_COLOR','CORNER')
for f in m.polygons:
    r=region(f.center,f.normal)
    for li in f.loop_indices:
        c=detail(m.vertices[m.loops[li].vertex_index].co,r,f.normal) if r=='skin' else C[r]
        ca.data[li].color=(c[0],c[1],c[2],1)   # values are sRGB-coded; emission bake uses them raw
m.color_attributes.active_color=ca
mat=bpy.data.materials.new('HiMat'); mat.use_nodes=True; nt=mat.node_tree
for nd in list(nt.nodes): nt.nodes.remove(nd)
out=nt.nodes.new('ShaderNodeOutputMaterial'); em=nt.nodes.new('ShaderNodeEmission'); vc=nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Col'
nt.links.new(vc.outputs[0],em.inputs[0]); nt.links.new(em.outputs[0],out.inputs[0])
m.materials.clear(); m.materials.append(mat)
bpy.ops.wm.save_as_mainfile(filepath=outb)
