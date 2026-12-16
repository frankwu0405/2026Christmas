import bpy, sys, math
from mathutils import Vector
inb,outb=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Milo']; m=o.data
def hx(h): h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]; return [ (x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4) for x in c]+[1.0]
C=dict(hair=hx('3a2a22'),skin=hx('f3cdb2'),jacket=hx('232022'),sweater=hx('f2eee6'),jeans=hx('4f6f9c'),cuff=hx('6d8bb4'),
       shoe=hx('1e1e22'),sole=hx('f4f2ee'),eye=hx('2a1d18'),eyehi=hx('ffffff'),blush=hx('f2a99a'),mouth=hx('d98f85'),chain=hx('b9bcc2'),lace=hx('e8e6e2'))
EYES=[(-0.063,0.791),(0.063,0.791)]
def region(p,n):
    x,y,z=p; ax=abs(x)
    # shoes
    if z<0.078 and ax<0.13:
        if z<0.02: return 'sole'
        if y<-0.055 and z<0.04: return 'sole'   # rubber toe cap
        return 'shoe'
    # hands: beyond wrist along arm
    t=(ax-0.228)*0.588+(0.40-z)*0.81  # projection onto wrist->tip dir
    if ax>0.15 and z<0.47 and t>-0.005: return 'skin'
    # legs
    if z<0.36 and ax<0.13:
        if z<0.108: return 'cuff'
        return 'jeans'
    # torso / arms
    if z<0.615:
        if ax<0.13 and z>0.375 and n.y<0.2 and y<-0.02:
            w=0.038+ (z-0.38)*0.08
            if -w-0.005<x<w: return 'sweater'
        return 'jacket'
    # collar / neck
    if z<0.655:
        if ax<0.075 and n.z>-0.3: return 'sweater'
        return 'jacket'
    if z<0.685: return 'skin'
    # head
    if z>0.875: return 'hair'
    if y>0.045 and z>0.70: return 'hair'
    if ax>0.128 and 0.74<z<0.84 and y>-0.03: return 'skin' #ears
    if ax>0.1 and z>0.80 and y>-0.08: return 'hair'
    if z>0.845 and y<-0.09: return 'hair'
    if y>0.0 and z>0.80: return 'hair'
    return 'skin'
def face_detail(p,n,base):
    x,y,z=p
    if base!='skin' or y>-0.06 or n.y>-0.2: return C[base]
    for ex,ez in EYES:
        dx=(x-ex)/0.03; dz=(z-ez)/0.019
        if dx*dx+dz*dz<1.0:
            hxp=(x-(ex+0.012*(1 if ex>0 else -1)*-1))/0.008; hz=(z-(ez+0.006))/0.007
            if hxp*hxp+hz*hz<1: return C['eyehi']
            return C['eye']
    for ex,ez in EYES:
        d=((x-ex*1.25)/0.022)**2+((z-(ez-0.04))/0.012)**2
        if d<1: 
            k=0.45*(1-d)
            return [C['skin'][i]*(1-k)+C['blush'][i]*k for i in range(3)]+[1]
    return C['skin']
if 'Col' in m.color_attributes: m.color_attributes.remove(m.color_attributes['Col'])
ca=m.color_attributes.new('Col','BYTE_COLOR','CORNER')
counts={}
for f in m.polygons:
    p=f.center; r=region(p,f.normal); counts[r]=counts.get(r,0)+1
    for li in f.loop_indices:
        vp=m.vertices[m.loops[li].vertex_index].co
        col=face_detail(vp,f.normal,r) if r=='skin' and p.z>0.7 else C[r]
        ca.data[li].color=col
m.color_attributes.active_color=ca; m.attributes.default_color_name='Col'
print(counts)
mat=bpy.data.materials.get('MiloMat') or bpy.data.materials.new('MiloMat'); mat.use_nodes=True
nt=mat.node_tree; bs=nt.nodes.get('Principled BSDF')
attr=nt.nodes.new('ShaderNodeVertexColor'); attr.layer_name='Col'
nt.links.new(attr.outputs['Color'],bs.inputs['Base Color'])
bs.inputs['Roughness'].default_value=0.75
o.data.materials.clear(); o.data.materials.append(mat)
bpy.ops.wm.save_as_mainfile(filepath=outb)
