import numpy as np, sys, os, math
STYLE=os.environ.get('STYLE','sparkle')
from PIL import Image
from scipy import ndimage
R=2048
M=np.load('out/maps.npz')
pos=M['pos'][...,:3]; nrm=M['nrm'][...,:3]; reg=M['reg'][...,0]; ao=M['ao'][...,0]
valid=reg>0.01
rid=np.clip((reg*16).astype(int),0,8)
names=['hair','skin','jacket','sweater','jeans','cuff','shoe','sole','lace']
ref=np.asarray(Image.open('in/ref.png').convert('RGB')).astype(np.float32)/255
H,W=ref.shape[:2]
x,y,z=pos[...,0],pos[...,1],pos[...,2]
px=876+x*2000; py=2199-z*2000
# ---- depth buffer (half res) for front visibility
idx=np.where(valid)
dh=np.full((H//2+2,W//2+2),9.0,np.float32)
iy=np.clip((py[idx]/2).astype(int),0,H//2+1); ix=np.clip((px[idx]/2).astype(int),0,W//2+1)
np.minimum.at(dh,(iy,ix),y[idx])
dh=ndimage.minimum_filter(dh,3)
vis=np.zeros_like(valid); vis[idx]=y[idx]<=dh[iy,ix]+0.006
# ---- TPS model px -> ref px
L=[l.split() for l in open('scripts/landmarks.txt') if l.strip() and not l.startswith('#')]
P=np.array([[float(a) for a in l[:2]] for l in L])/1000; Q=np.array([[float(a) for a in l[2:4]] for l in L])/1000
def U(r2): return np.where(r2>0,0.5*r2*np.log(r2+1e-20),0)
n=len(P); K=U(((P[:,None]-P[None])**2).sum(-1))+np.eye(n)*1e-4
A=np.zeros((n+3,n+3)); A[:n,:n]=K; A[:n,n]=1; A[:n,n+1:]=P; A[n,:n]=1; A[n+1:,:n]=P.T
b=np.zeros((n+3,2)); b[:n]=Q; w=np.linalg.solve(A,b)
def tps(qx,qy):
    q=np.stack([qx,qy],-1)/1000; out=w[n]+q@w[n+1:]
    for i in range(0,n):
        out=out+U(((q-P[i])**2).sum(-1))[:,None]*w[i]
    return out*1000
rq=tps(px[idx],py[idx])
def samp(img,sx,sy):
    h,wd=img.shape[:2]; sx=np.clip(sx,0,wd-1.001); sy=np.clip(sy,0,h-1.001)
    x0=sx.astype(int); y0=sy.astype(int); fx=(sx-x0)[:,None]; fy=(sy-y0)[:,None]
    return (img[y0,x0]*(1-fx)*(1-fy)+img[y0,x0+1]*fx*(1-fy)+img[y0+1,x0]*(1-fx)*fy+img[y0+1,x0+1]*fx*fy)
front=samp(ref,rq[:,0],rq[:,1])
bg=np.array([209,214,218])/255
bgd=np.abs(front-bg).sum(1)
ny=nrm[...,1][idx]
f=np.clip((-ny-0.3)/0.3,0,1)*vis[idx]*np.clip((bgd-0.06)/0.08,0,1)
inside=(rq[:,0]>2)&(rq[:,0]<W-3)&(rq[:,1]>2)&(rq[:,1]<H-3); f*=inside
r0=rid[idx]
lum=front@np.array([0.299,0.587,0.114])
f*=np.where(r0==names.index('hair'),np.clip((0.42-lum)/0.08,0,1)*np.clip((0.15-(front[:,0]-front[:,2]))/0.04,0,1),1.0)
f*=np.where(r0==names.index('skin'),0.0,1.0)
# ---- region tiles (mirrored repeat, triplanar-ish pick)
T={'sweater':(850,1300,910,1360),
 'jeans':(700,1650,800,1750),'cuff':(700,1942,780,1962)}
FLAT={'hair':0,'jacket':0,'shoe':(762,2040,790,2060),'sole':(690,2128,760,2140),'lace':(712,2052,728,2060)}
nx,nz=nrm[...,0][idx],nrm[...,2][idx]
ua=np.where(np.abs(nx)>np.abs(ny),y[idx],x[idx])*2000; va=-z[idx]*2000
tile=np.zeros((len(ua),3),np.float32); r=rid[idx]
for k,(a,b_,c,d) in T.items():
    sel=r==names.index(k); crop=ref[b_:d,a:c]; cw,ch=c-a,d-b_
    u=np.abs(((ua[sel])%(2*cw))-cw); v=np.abs(((va[sel])%(2*ch))-ch)
    # avoid full-mirror seam on hair streaks: fine
    tile[sel]=samp(crop,np.clip(cw-u,0,cw-1.01),np.clip(ch-v,0,ch-1.01))
for k,bx in FLAT.items():
    sel=r==names.index(k); good=sel&(f>0.9)
    if good.sum()>200: c=np.median(front[good],0)
    else: a,b_,c2,d=bx; c=ref[b_:d,a:c2].reshape(-1,3).mean(0)
    print(k,(c*255).astype(int)); tile[sel]=c*(0.86+0.16*nz[sel])[:,None]
    if k=='jacket': JC=c
    if k=='hair': HC=c
aoi=ao[idx]; tile*= (0.6+0.4*aoi)[:,None]
sk=r==names.index('skin')
SK=np.array([246,215,195])/255.0
tile[sk]=SK*(0.8+0.2*aoi[sk])[:,None]*(0.94+0.06*np.clip(-ny[sk],0,1))[:,None]
FP=np.asarray(Image.open(f'out/face_paint_{STYLE}.png')).astype(np.float32)/255
fs=sk&(z[idx]>0.69)&(ny<-0.1)
fp=samp(FP,px[idx][fs],py[idx][fs]); a=fp[:,3:4]*np.clip((-ny[fs]-0.1)/0.25,0,1)[:,None]
tile[fs]=tile[fs]*(1-a)+fp[:,:3]*a
# neck skin that sits inside the collar: swap the picture's shaded skin for the clean skin colour
zz=z[idx]; xx=x[idx]
neck=(zz>0.6)&(np.abs(xx)<0.085)&((front[:,0]-front[:,2])>0.16)&(lum>0.3)&(f>0)
tile[neck]=SK*(0.8+0.2*aoi[neck])[:,None]; f[neck]=0

# ---- per-texel clean-up at the nape and collar (smooth edges instead of per-face zigzags)
yy=y[idx]; axx=np.abs(xx)
def lerpv(zs,vs,q): return np.interp(q,zs,vs)
zc=np.clip(zz,0.75,0.81)
sk_a=lerpv([0.75,0.77,0.79,0.81],[0.112,0.116,0.120,0.124],zc); sk_b=lerpv([0.75,0.77,0.79,0.81],[0.089,0.104,0.109,0.116],zc)
ear=(zz>0.733)&(zz<0.818)&(yy>-0.005)&(yy<0.08)&(axx>0.10)&(axx>sk_a+(sk_b-sk_a)*yy/0.08+0.006)
headback=(zz>0.69)&(yy>-0.005)&np.isin(r,[names.index('hair'),names.index('skin')])&~ear
ang=np.arctan2(xx,yy)
zb=0.795-np.clip(yy/0.035,0,1)*0.088+0.004*np.sin(ang*13)+0.002*np.sin(ang*29+1.3)
hairm=headback&(zz>zb); skinm=headback&(zz<=zb)
tile[hairm]=HC*(0.86+0.16*nz[hairm])[:,None]*(0.6+0.4*aoi[hairm])[:,None]
tile[skinm]=SK*(0.8+0.2*aoi[skinm])[:,None]*(0.94+0.06*np.clip(-ny[skinm],0,1))[:,None]
f[headback&(yy>0.0)]=0
rc=np.hypot(xx,yy-0.012)
band=(zz>0.64)&(zz<0.688)&(yy>-0.03)&~np.isin(r,[names.index('sweater')])
nr=(nx*xx+ny*(yy-0.012))/np.maximum(rc,1e-6)
coll=band&(rc>0.045)&((nz>0.45)|(nr<-0.3))
tile[coll]=JC*(0.86+0.16*nz[coll])[:,None]*(0.6+0.4*aoi[coll])[:,None]; f[coll]=0
neckb=band&~coll&(rc<0.07)
neckf=(zz>0.648)&(zz<0.69)&(yy<=-0.03)&(np.hypot(xx,yy-0.012)<0.078)&(r!=names.index('hair'))&(nr>0.2)
neckb=neckb|neckf|((r==names.index('sweater'))&(zz>0.627)&(np.hypot(xx,yy-0.012)<0.078)&((nr>0.2)|(nz>0.3)))
lap=((zz>0.645)&(zz<0.675)&(yy<=-0.03)&(r==names.index('skin'))&(nr<-0.15)&~neckb) | (neck&(r==names.index('jacket'))&((nr<-0.1)|(rc>0.062))&~neckb)
tile[lap]=JC*(0.86+0.16*nz[lap])[:,None]*(0.6+0.4*aoi[lap])[:,None]; f[lap]=0
tile[neckb]=SK*(0.8+0.2*aoi[neckb])[:,None]; f[neckb]=0

# ---- shoes: painted clean instead of projected (black canvas high-tops, white toe cap and sole, white laces)
from PIL import ImageDraw
def patch_img(n=128):
    im=Image.new('RGB',(n,n),(51,51,54)); d=ImageDraw.Draw(im); c=n/2
    d.ellipse((2,2,n-3,n-3),fill=(236,232,222)); d.ellipse((10,10,n-11,n-11),outline=(150,150,150),width=3)
    pts=[]
    for k in range(10):
        a=-math.pi/2+k*math.pi/5; rr=n*0.30 if k%2==0 else n*0.12
        pts.append((c+rr*math.cos(a),c+rr*math.sin(a)))
    d.polygon(pts,fill=(38,52,120)); return np.asarray(im).astype(np.float32)/255
PATCH=patch_img()
shoes=np.isin(r,[names.index('shoe'),names.index('sole'),names.index('lace')])
sx,sy,sz=xx[shoes],y[idx][shoes],zz[shoes]
snx,sny,snz=nx[shoes],ny[shoes],nz[shoes]
sgn=np.sign(sx); xl=sx-sgn*0.079
BLK=np.array([0.20,0.20,0.215]); WHT=np.array([0.93,0.91,0.86]); LACE=np.array([0.97,0.97,0.95]); DRK=np.array([0.10,0.10,0.11])
c=np.tile(BLK,(len(sx),1))
sole=sz<0.022
c[sole]=WHT
c[sole&(sz<0.004)]=WHT*0.78
c[sole&(sz>0.0135)&(sz<0.0168)&(sy>-0.05)]=DRK          # side stripe
capb=-0.058-5*xl**2
cap=(sy<capb)&(sz<0.047)
c[cap]=WHT
c[(np.abs(sy-capb)<0.0022)&(sz<0.047)&(sz>0.02)]=DRK      # line around the toe cap
c[(np.abs(sz-0.022)<0.0012)&~cap]=DRK*1.5                # seam above the sole
# laces: criss-cross bars up the tongue, with eyelets beside them
lz=(np.abs(xl)<0.026)&(sz>0.034)&~cap&((sny<-0.25)|(snz>0.3))&(sy<0.0)
v=(sy+sz)/0.0115
for d1 in (v+xl/0.05, v-xl/0.05+0.5):
    m=lz&(np.abs(xl)<0.0205)&(np.abs((d1%1.0)-0.5)<0.15)
    c[m]=LACE
fr=v-np.floor(v)
ey=lz&(np.abs(np.abs(xl)-0.0235)<0.0028)&(np.abs(fr-0.5)<0.26)
c[ey]=np.array([0.72,0.72,0.70])
# round ankle patch on the inner side
inner=(xl*sgn<-0.035)&(np.abs(snx)>0.5)
pu=(sy-0.030)/0.026+0.5; pv=(0.052-sz)/0.026+0.5
pin=inner&(pu>0)&(pu<1)&(pv>0)&(pv<1)&(((pu-0.5)**2+(pv-0.5)**2)<0.25)
pu2=np.where(sgn>0,1-pu,pu)
c[pin]=samp(PATCH,(pu2[pin]*127),(pv[pin]*127))
sao=ao[idx][shoes]
c*=((0.62+0.38*sao)*(0.88+0.14*snz))[:,None]
tile[shoes]=c; f[shoes]=0
f[r==names.index('cuff')]=0   # cuff: denim tile only, no projected laces
col=front*f[:,None]+tile*(1-f[:,None])
img=np.zeros((R,R,3),np.float32); img[idx]=col
# dilate
dist,(iy2,ix2)=ndimage.distance_transform_edt(~valid,return_indices=True)
img=img[iy2,ix2]
Image.fromarray((np.clip(img,0,1)*255+0.5).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save(f'out/proj_tex_{STYLE}.png')
fm=np.zeros((R,R),np.float32); fm[idx]=f
Image.fromarray((fm*255).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save('out/proj_mask.png')
print('front texels',(f>0.5).sum(),'of',len(f))
