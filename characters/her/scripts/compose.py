import numpy as np, math, os
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
R=2048
M=np.load('out/maps.npz')
pos=M['pos'][...,:3]; nrm=M['nrm'][...,:3]; ao=M['ao'][...,0]
valid=M['pos'][...,3]>0.5
idx=np.where(valid)
P=pos[idx]; Nn=nrm[idx]; AO=ao[idx]
x,y,z=P.T; nx,ny,nz=Nn.T; ax=np.abs(x)
HC=np.load('out/HC.npy'); LAB=np.load(os.environ.get('LAB','out/labels2.npy'))
HN=np.load('out/HN.npy')
dd,ii=cKDTree(HC).query(P,k=12,workers=-1)
agree=(HN[ii]*Nn[:,None,:]).sum(-1)
score=dd+0.02*(agree<0.2)+0.01*(1-np.clip(agree,0,1))
lab=LAB[ii[np.arange(len(P)),np.argmin(score,1)]]
HAIR,SKIN,JACK,TOP,JEANS,SHOE,HAND=range(7)
DIST=np.load('out/dist.npy'); fi=ii[np.arange(len(P)),np.argmin(score,1)]
if len(DIST)==len(HC):
    off=(lab==JACK)&(DIST[fi]>float(os.environ.get('OFFD','0.014')))&(z>0.43)&(z<0.70)&~((ax<0.10)&(z>0.60))
    print('jacket texels off the body -> hair',int(off.sum())); lab[off]=HAIR
else: print('dist size mismatch',len(DIST),len(HC))
if os.environ.get('HEADSPLIT','1')=='1':
    import sys; sys.path.insert(0,'scripts'); import headsplit
    lab,_hs=headsplit.split(P,lab,HAIR,SKIN,JACK,HAND)
ref=np.asarray(Image.open('in/ref2.png').convert('RGB')).astype(np.float32)/255
H,W=ref.shape[:2]
px=876+2073*x; py=2237-2073*z
def samp(img,sx,sy):
    h,wd=img.shape[:2]; sx=np.clip(sx,0,wd-1.001); sy=np.clip(sy,0,h-1.001)
    x0=sx.astype(int); y0=sy.astype(int); fx=(sx-x0)[:,None]; fy=(sy-y0)[:,None]
    return (img[y0,x0]*(1-fx)*(1-fy)+img[y0,x0+1]*fx*(1-fy)+img[y0+1,x0]*(1-fx)*fy+img[y0+1,x0+1]*fx*fy)
rng=np.random.default_rng(3)
def vnoise(u,v,scale,seed=0):
    g=np.random.default_rng(seed).random((257,257)).astype(np.float32)
    g=ndimage.gaussian_filter(g,1.0,mode='wrap')
    return samp(np.dstack([g]*1),(u*scale)%256,(v*scale)%256)[:,0]
col=np.zeros((len(x),3),np.float32)
shade=(0.62+0.38*AO)
# ---------- depth buffer for front visibility
dh=np.full((H//2+2,W//2+2),9.0,np.float32)
iy=np.clip((py/2).astype(int),0,H//2+1); ix=np.clip((px/2).astype(int),0,W//2+1)
np.minimum.at(dh,(iy,ix),y)
dh=ndimage.minimum_filter(dh,3)
vis=y<=dh[iy,ix]+0.006
front=samp(ref,px,py)
lum=front@np.array([0.299,0.587,0.114])
# ---------- skin (face, neck, ears, mittens)
SK=np.array([244,210,190])/255
sk=np.isin(lab,[SKIN,HAND])
col[sk]=SK*(0.80+0.20*AO[sk])[:,None]*(0.95+0.05*np.clip(-ny[sk],0,1))[:,None]
fh=(lab==SKIN)&(z>0.836)&(ax<0.11)
zw=0.836+0.005*np.sin(x[fh]*180)
tt=np.clip((z[fh]-zw)/0.012,0,1)[:,None]**1.5
col[fh]=col[fh]*(1-0.35*tt)+np.array([200,150,128])/255*0.35*tt
FP=np.asarray(Image.open(os.environ.get('FACE','out/face_paint_soft.png'))).astype(np.float32)/255
fs=(lab==SKIN)&(z>0.70)&(ny<-0.1)&(ax<0.12)
fp=samp(FP,px[fs],py[fs]); a=fp[:,3:4]*np.clip((-ny[fs]-0.1)/0.25,0,1)[:,None]
col[fs]=col[fs]*(1-a)+fp[:,:3]*a
# ---------- hair: painted auburn with soft strand streaks, lighter warm ends
hr=lab==HAIR
th=np.arctan2(x[hr],(y[hr]+0.03))
zz=z[hr]
s1=np.sin(th*21+4*np.sin(zz*31)+1.3); s2=np.sin(th*47+7*np.sin(zz*23+0.7)); s3=np.sin(th*9-zz*8)
st=0.5+0.5*(0.5*s1+0.3*s2+0.2*s3)
DARK=np.array([90,54,40])/255; MID=np.array([128,80,60])/255; LITE=np.array([170,118,92])/255
c=DARK[None]*(1-st[:,None])+MID[None]*st[:,None]
tip=np.clip((0.66-zz)/0.22,0,1)
c=c*(1-0.45*tip[:,None])+LITE[None]*(0.45*tip[:,None])
spec=np.clip(nz[hr],0,1)**3*0.12          # soft sheen on top surfaces
c=c+spec[:,None]*np.array([0.9,0.75,0.65])
col[hr]=c*(0.55+0.45*AO[hr])[:,None]*(0.9+0.1*np.clip(-ny[hr],-1,1))[:,None]
# ---------- jacket: front projected from the picture where it shows cream sherpa, sherpa tile elsewhere
jk=lab==JACK
TILE=ref[940:1090,960:1110].copy()          # clean sherpa on the chest
lowf=ndimage.gaussian_filter(TILE,(18,18,0),mode='mirror')
TILE=np.clip(TILE/np.maximum(lowf,1e-3)*np.median(TILE.reshape(-1,3),0),0,1)[8:-8,8:-8]
tw=TILE.shape[1]; thh=TILE.shape[0]
def tsamp(u,v):
    u=u*2073; v=v*2073
    uu=np.abs((u%(2*tw))-tw); vv=np.abs((v%(2*thh))-thh)
    return samp(TILE,np.clip(tw-uu,0,tw-1.01),np.clip(thh-vv,0,thh-1.01))
wx=np.abs(nx)**4; wy=np.abs(ny)**4; wz=np.abs(nz)**4; ws=wx+wy+wz+1e-6
tile=(tsamp(y,-z)*wx[:,None]+tsamp(x,-z)*wy[:,None]+tsamp(x,y)*wz[:,None])/ws[:,None]
JC=np.median(TILE.reshape(-1,3),0)
tile=JC+(tile-JC)*0.6
ua=np.where(np.abs(nx)>np.abs(ny),y,x)*2073
bg=np.array([0.86,0.88,0.90])
cream=((front[:,0]-front[:,2])<0.09)&(lum>0.50)&(np.abs(front-bg).sum(1)>0.07)
# take the broad light and shadow (hair shadows, folds) out of the picture so only the zip, seams and pile show
RL=ref@np.array([0.299,0.587,0.114])
CM=((ref[...,0]-ref[...,2])<0.09)&(RL>0.50)&(np.abs(ref-bg).sum(-1)>0.07)
num=ndimage.gaussian_filter(RL*CM,22); den=ndimage.gaussian_filter(CM.astype(np.float32),22)
broad=num/np.maximum(den,1e-3)
gain=samp(np.dstack([broad]),px,py)[:,0]
front=np.clip(front*(np.median(lum[cream]) if cream.any() else 0.8)/np.maximum(gain,0.3)[:,None],0,1)
f=np.clip((-ny-0.25)/0.3,0,1)*vis*cream
f=f.astype(np.float32)*float(os.environ.get('PROJ',1))
# ribbed cuffs and hem band, painted
W0=np.array([0.239,-0.056,0.422]); D=np.array([0.510,-0.04,-0.859])
sg=np.sign(x)
tarm=(x*sg-W0[0])*D[0]+(y-W0[1])*D[1]+(z-W0[2])*D[2]
cuff=jk&(ax>0.17)&(tarm>-0.034)
hem=jk&(z<0.418)&(ax<0.19)
thx=np.arctan2(x,y+0.04)
rib=0.86+0.14*np.abs(np.sin(thx*70))
cc=np.where(cuff[:,None],1,0)
# around-arm angle for cuffs
q=np.stack([x*sg-W0[0],y-W0[1],z-W0[2]],1); q=q-np.outer(q@D,D)
e1=np.cross(D,[0,1,0]); e1/=np.linalg.norm(e1); e2=np.cross(D,e1)
arm_ang=np.arctan2(q@e2,q@e1)
ribc=0.86+0.14*np.abs(np.sin(arm_ang*14))
RIB=JC*0.96
col[jk]=JC if os.environ.get("FLATJ") else tile[jk]
col[hem]=RIB*rib[hem,None]
col[cuff]=RIB*ribc[cuff,None]
pass  # no baked shading on the jacket: the bake normals flip on some patches
col[jk]=col[jk]*(1-f[jk,None])+front[jk]*f[jk,None]
# ---------- knit top inside the collar
tp=lab==TOP
KN=np.array([219,210,196])/255
col[tp]=KN*(0.9+0.1*np.abs(np.sin(x[tp]*900)))[:,None]*(0.8+0.2*AO[tp])[:,None]
# ---------- jeans: soft black denim
jn=lab==JEANS
JN=np.array([42,42,40])/255
dn=vnoise(x[jn]*9+y[jn]*6,z[jn]*9,40,1)
col[jn]=JN*(0.92+0.16*dn)[:,None]*(0.7+0.3*AO[jn])[:,None]*(0.92+0.12*nz[jn].clip(-1,1))[:,None]
# ---------- shoes: clean painted high tops (black canvas, white toe cap, sole and laces, star patch inside)
def patch_img(n=128):
    im=Image.new('RGB',(n,n),(51,51,54)); d=ImageDraw.Draw(im); c=n/2
    d.ellipse((2,2,n-3,n-3),fill=(236,232,222)); d.ellipse((10,10,n-11,n-11),outline=(150,150,150),width=3)
    pts=[]
    for k in range(10):
        a_=-math.pi/2+k*math.pi/5; rr=n*0.30 if k%2==0 else n*0.12
        pts.append((c+rr*math.cos(a_),c+rr*math.sin(a_)))
    d.polygon(pts,fill=(38,52,120)); return np.asarray(im).astype(np.float32)/255
PATCH=patch_img()
shoes=(lab==SHOE)
sx,sy,sz=x[shoes],y[shoes],z[shoes]; snx,sny,snz=nx[shoes],ny[shoes],nz[shoes]
sgn=np.sign(sx); xl=sx-sgn*0.062
BLK=np.array([0.17,0.17,0.18]); WHT=np.array([0.93,0.91,0.86]); LACE=np.array([0.97,0.97,0.95]); DRK=np.array([0.09,0.09,0.10])
c=np.tile(BLK,(len(sx),1))
SOLE=float(os.environ.get('SOLE',0.034))
sole=sz<SOLE
c[sole]=WHT
c[sole&(sz<0.007)]=WHT*0.75
c[sole&(sz>SOLE*0.55)&(sz<SOLE*0.55+0.0035)&(sy>-0.09)]=DRK*1.4
capb=float(os.environ.get('CAPB',-0.118))-5*xl**2
cap=(sy<capb)&(sz<0.065)
c[cap]=WHT
c[(np.abs(sy-capb)<0.0025)&(sz<0.065)&(sz>SOLE)]=DRK
c[(np.abs(sz-SOLE)<0.0014)&~cap]=DRK*1.5
LX=float(os.environ.get('LX',0.019))
# front surface of each shoe per height: laces only on the outermost front layer
zb=np.clip(((sz-0.03)/0.004).astype(int),0,30); side=(sgn>0).astype(int)
yfront=np.full((2,31),9.0)
cen=np.abs(xl)<0.012
np.minimum.at(yfront,(side[cen],zb[cen]),sy[cen])
yfront=np.minimum.accumulate(yfront[:,::-1],axis=1)[:,::-1]*0+yfront
lz=(np.abs(xl)<LX+0.006)&(sz>0.058)&(sz<0.116)&~cap&(sy<yfront[side,zb]+0.010)&(sny<0.2)
v=(sz-0.35*sy)/0.0135
for d1 in (v+xl/0.04, v-xl/0.04):
    m_=lz&(np.abs(xl)<LX)&(np.abs((d1%1.0)-0.5)<0.13)
    c[m_]=LACE
fr=(v%1.0)
ey=lz&(np.abs(np.abs(xl)-(LX+0.0035))<0.0028)&(np.abs(fr-0.5)<0.22)
c[ey]=np.array([0.72,0.72,0.70])
inner=(xl*sgn<-0.022)&(np.abs(snx)>0.5)
pu=(sy+0.02)/0.034+0.5; pv=(0.085-sz)/0.034+0.5
pin=inner&(pu>0)&(pu<1)&(pv>0)&(pv<1)&(((pu-0.5)**2+(pv-0.5)**2)<0.25)
pu2=np.where(sgn>0,1-pu,pu)
c[pin]=samp(PATCH,(pu2[pin]*127),(pv[pin]*127))
c*=((0.62+0.38*AO[shoes])*(0.88+0.14*snz))[:,None]
col[shoes]=c
img=np.zeros((R,R,3),np.float32); img[idx]=col
dist,(iy2,ix2)=ndimage.distance_transform_edt(~valid,return_indices=True)
img=img[iy2,ix2]
Image.fromarray((np.clip(img,0,1)*255+0.5).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save(os.environ.get('OUT','out/her_tex.png'))
if os.environ.get('DEBUG'):
    PAL=np.array([[1,0,0],[1,.8,.6],[.2,.8,.2],[0,0,1],[.3,.3,.3],[1,1,0],[1,0,1]],np.float32)
    img=np.zeros((R,R,3),np.float32); img[idx]=PAL[lab]; img=img[iy2,ix2]
    Image.fromarray((img*255).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save('out/labtex.png')
print('labels',np.bincount(lab,minlength=7),'projected',int((f>0.5).sum()))
if os.environ.get('PROBE'):
    px0,pz0=[float(v) for v in os.environ['PROBE'].split(',')]
    m=(np.abs(x-px0)<0.015)&(np.abs(z-pz0)<0.015)&(ny<-0.3)
    print('n',m.sum(),'labs',np.bincount(lab[m],minlength=7),'f mean',f[m].mean(),'vis',vis[m].mean(),'cream',cream[m].mean())
    print('col mean',col[m].mean(0),'front',front[m].mean(0),'AO',AO[m].mean(),'min col',col[m].min(0))
if os.environ.get('FDBG'):
    img=np.zeros((R,R,3),np.float32); img[idx]=np.stack([f,vis.astype(np.float32),cream.astype(np.float32)],1); img=img[iy2,ix2]
    Image.fromarray((img*255).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save('out/fdbg.png')
if os.environ.get('PROBE2'):
    for pz0 in [0.58,0.60,0.62,0.64]:
      for px0 in [0.07,0.09,0.11,0.13]:
        m=(np.abs(x-px0)<0.006)&(np.abs(z-pz0)<0.006)&(lab==JACK)
        if m.sum()==0: continue
        yy=y[m]; fm=m.copy(); fm[m]=yy<yy.min()+0.01
        print(px0,pz0,int(fm.sum()),'col',np.round(col[fm].mean(0),2),'tile',np.round(tile[fm].mean(0),2),'AO',round(float(AO[fm].mean()),2),'nz',round(float(nz[fm].mean()),2),'ua',np.round(ua[fm].mean(),0))
