# Repaint her shoes cleanly in the same design as Frank's: cream rubber sole with a thin black side stripe and
# cream top edge, cream toe cap, black canvas upper (Frank's canvas grain), white criss-cross laces up the front.
# No ankle patch or brand marks. Painted per texel from its 3D position, anti-aliased, feathered into the leggings.
import numpy as np, sys
from PIL import Image
from scipy import ndimage
src,out=sys.argv[1],sys.argv[2]
H=np.load('/tmp/fix/her_map.npz'); POS=H['POS']; T=H['T']; cov=T>=0
V=np.fromfile('/tmp/fix/her.pos',np.float32).reshape(-1,3); I=np.fromfile('/tmp/fix/her.idx',np.uint32).reshape(-1,3)
FN=np.cross(V[I[:,1]]-V[I[:,0]],V[I[:,2]]-V[I[:,0]]); FN/=np.linalg.norm(FN,axis=1,keepdims=True)+1e-12
a=np.asarray(Image.open(src).convert('RGB')).astype(np.float32); b=a.copy()
fr=np.asarray(Image.open('/tmp/ch/frank.jpg').convert('RGB')).astype(np.float32)
Fm=np.load('/tmp/fix/frank_map.npz'); fP=Fm['POS']; fl=fr.mean(-1)
canvas=fr[(Fm['T']>=0)&(fP[...,1]<.06)&(fP[...,1]>.03)&(fl<70)]           # Frank's canvas texels, for grain
rng=np.random.default_rng(3)
CREAM=np.array([214,209,196.]); EDGE=np.array([196,191,180.]); STRIPE=np.array([30,30,32.]); LACE=np.array([232,229,220.]); LACESH=np.array([150,147,140.])
TOP,FEA=.120,.008
def ss(e0,e1,x): t=np.clip((x-e0)/(e1-e0),0,1); return t*t*(3-2*t)
px=.0007   # about one texel on her shoes, for anti-aliasing
changed=np.zeros(cov.shape,bool)
for sg in (1,-1):
    m=cov&(POS[...,1]<TOP+FEA)&(np.sign(POS[...,0])==sg)
    yx=np.argwhere(m); p=POS[m]; n=FN[T[m]]
    x,y,z=p[:,0]*sg,p[:,1],p[:,2]
    sole=p[p[:,1]<.03]; x0,x1=sole[:,0].min()*sg,sole[:,0].max()*sg
    if x0>x1: x0,x1=x1,x0
    z0,z1=sole[:,2].min(),sole[:,2].max(); xc=(x0+x1)/2; u=(z-z0)/(z1-z0)
    base=np.median(canvas,0)*.85
    col=np.tile(base,(len(p),1))                                       # black canvas, Frank's colour
    # sole bands (side wall): cream, black stripe, cream top edge
    wall=1-ss(.031-px,.031+px,y)
    stripe=ss(.0175-px,.0175+px,y)*(1-ss(.0215-px,.0215+px,y))*(1-ss(.86,.90,u))
    sole_c=CREAM*(1-stripe[:,None])+STRIPE*stripe[:,None]
    sole_c=np.where((y<.005)[:,None],EDGE,sole_c)
    col=col*(1-wall[:,None])+sole_c*wall[:,None]
    # toe cap: rounded cream cap on the front of the toe
    capd=(z-(z1-.026))-np.maximum(0,y-.031)*0.9-np.abs(x-xc)*.25
    cap=ss(-px,px,capd)*(1-ss(.046-px,.046+px,y))
    col=col*(1-cap[:,None])+CREAM*cap[:,None]
    # laces: up the instep, facing up/forward, near the centre line, above the cap
    fr_=(n[:,1]*.6+n[:,2]*.8)>.35
    bins=np.arange(0,TOP+.02,.004); xcs=np.array([np.median(x[fr_&(y>=b0)&(y<b0+.004)]) if (fr_&(y>=b0)&(y<b0+.004)).sum()>20 else np.nan for b0 in bins])
    ok_=~np.isnan(xcs); xcy=np.interp(y,bins[ok_]+.002,xcs[ok_])
    l=x-xcy; front=(n[:,1]*.6+n[:,2]*sg*0+n[:,2]*.8)
    s=.856*(y-.037)-.517*(z-.125)
    zone=ss(.30,.45,front)*(1-ss(.0145-px,.0145+px,np.abs(l)))*ss(.043,.047,y)*(1-ss(.094,.098,y))*(1-cap)
    P=.0165; d1=np.mod((s+.47*l)/P,1); d2=np.mod((s-.47*l)/P,1)
    def bar(d): w=px/P; return ss(0,w,d)*(1-ss(.27,.27+w,d))
    lace=np.maximum(bar(d1),bar(d2))
    edgeshade=ss(.010,.0145,np.abs(l))                                 # laces dip into eyelets at the sides
    lc=LACE*(1-edgeshade[:,None])+LACESH*edgeshade[:,None]
    k=(lace*zone)[:,None]; col=col*(1-k)+lc*k
    # eyelets: small dark rings at the lace edges
    f=np.clip((TOP+FEA-y)/FEA,0,1)[:,None]
    old=a[yx[:,0],yx[:,1]]; b[yx[:,0],yx[:,1]]=col*f+old*(1-f); changed[yx[:,0],yx[:,1]]=True
near=ndimage.binary_dilation(changed,iterations=4)&~cov
_,(iy,ix)=ndimage.distance_transform_edt(~cov,return_indices=True); b[near]=b[iy[near],ix[near]]
Image.fromarray(np.clip(b,0,255).astype(np.uint8)).save(out); print('repainted',changed.sum())
