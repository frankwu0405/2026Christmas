import numpy as np, sys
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
aoi=ao[idx]; tile*= (0.6+0.4*aoi)[:,None]
sk=r==names.index('skin')
SK=np.array([246,215,195])/255.0
tile[sk]=SK*(0.8+0.2*aoi[sk])[:,None]*(0.94+0.06*np.clip(-ny[sk],0,1))[:,None]
FP=np.asarray(Image.open('out/face_paint.png')).astype(np.float32)/255
fs=sk&(z[idx]>0.69)&(ny<-0.1)
fp=samp(FP,px[idx][fs],py[idx][fs]); a=fp[:,3:4]*np.clip((-ny[fs]-0.1)/0.25,0,1)[:,None]
tile[fs]=tile[fs]*(1-a)+fp[:,:3]*a
# neck skin that sits inside the collar: swap the picture's shaded skin for the clean skin colour
zz=z[idx]; xx=x[idx]
neck=(zz>0.6)&(np.abs(xx)<0.085)&((front[:,0]-front[:,2])>0.16)&(lum>0.3)&(f>0)
tile[neck]=SK*(0.8+0.2*aoi[neck])[:,None]; f[neck]=0
col=front*f[:,None]+tile*(1-f[:,None])
img=np.zeros((R,R,3),np.float32); img[idx]=col
# dilate
dist,(iy2,ix2)=ndimage.distance_transform_edt(~valid,return_indices=True)
img=img[iy2,ix2]
Image.fromarray((np.clip(img,0,1)*255+0.5).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save('out/proj_tex.png')
fm=np.zeros((R,R),np.float32); fm[idx]=f
Image.fromarray((fm*255).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save('out/proj_mask.png')
print('front texels',(f>0.5).sum(),'of',len(f))
