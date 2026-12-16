import numpy as np, sys
from PIL import Image
from scipy import ndimage
d=np.load('out/fd.npz'); C,N,th,vf,vb,mit,F=d['C'],d['N'],d['th'],d['vf'],d['vb'],d['mit'],d['F']
x,y,z=C.T; nx,ny,nz=N.T; ax=np.abs(x)
NAMES=['hair','skin','jacket','top','jeans','shoe','hand']
L=np.full(len(C),2,np.int8)  # jacket default
ref=np.asarray(Image.open('in/ref2.png').convert('RGB')).astype(np.float32)/255
refb=ndimage.uniform_filter(ref,(5,5,1))
S=2073
px=np.clip(876+S*x,0,1751).astype(int); py=np.clip(2237-S*z,0,2335).astype(int)
rc=refb[py,px]; r,g,b=rc.T; lum=rc@[0.299,0.587,0.114]
brown=(r-b>0.16)&(lum<0.62)          # hair colour in the picture
thin=th<0.045
neckr=np.hypot(x,y+0.035)
# legs and feet
legs=(z<0.375)&(ax<0.14)
L[legs]=4
L[z<0.118]=5
# hair: thin sheets above the hem, everything on the head that isn't face
# body proxy: elliptic torso + sleeve capsules; hair is what hangs outside it
def torso_d(x,y,z):
    a=np.interp(z,[0.36,0.45,0.55,0.60,0.66],[0.150,0.158,0.152,0.150,0.125])
    yc=np.interp(z,[0.36,0.45,0.55,0.66],[-0.055,-0.06,-0.065,-0.06]); b=np.interp(z,[0.36,0.42,0.5,0.55,0.66],[0.115,0.118,0.11,0.10,0.085])
    ztop=0.665-0.6*np.maximum(np.abs(x)-0.05,0)**2*4
    r=np.sqrt((x/a)**2+((y-yc)/b)**2)
    d=(r-1)*np.minimum(a,b)
    d=np.where(z>ztop,np.maximum(d,z-ztop),d)
    return np.where(z<0.36,9,d)
def cap_d(P,A,B,rad):
    A=np.array(A);B=np.array(B);ab=B-A;t=np.clip(((P-A)@ab)/(ab@ab),0,1)
    return np.linalg.norm(P-(A+t[:,None]*ab),axis=1)-rad
dist=torso_d(x,y,z)
for s_ in (1,-1):
    dist=np.minimum(dist,cap_d(C,(0.10*s_,-0.05,0.615),(0.239*s_,-0.056,0.422),0.072))
np.save('out/dist.npy',dist)
hairzone=(z>0.40)&(dist>0.012)
L[hairzone]=0
# front strands lying on the jacket: the picture shows hair and the surface is a thin sheet
# hem: the jacket's hem is a thin flap over the jeans
hem=(z>0.33)&(z<0.43)&(ax<0.17)
L[hem&(dist>-0.012)&(L!=0)]=2
L[hem&(dist<=-0.012)&(z<0.40)]=4
L[(z<0.388)&(ax<0.14)&(z>=0.118)]=4
L[(z>0.55)&(ax>0.105)&vf&brown&(dist>-0.006)]=0   # strands lying on the shoulders
head=z>0.695
L[head]=0
FACE_PLACEHOLDER=0
face_=None
_f=lambda: head&(ny<-0.25)&(ax<0.108)&(y<-0.02)&(((z<0.845)&(dist>-9))|((z<0.875)&(ax<0.09)&~thin&~brown))

neck=(z>0.60)&(z<=0.70)&~thin&(neckr<0.075)&(ax<0.065)
L[neck]=1
face=_f()&(ax<0.108)&(y<-0.02)&(((z<0.845)&((ax<0.08)|(~brown&~thin)))|((z<0.875)&(ax<0.09)&~thin&~brown))
L[face]=1
# collar: thin flaps close around the neck are jacket unless the picture shows hair there (front only)
coll=thin&(z>0.60)&(z<0.705)&(neckr<0.115)&(ax<0.125)
collj=coll&(neckr<0.105)
L[collj]=2
# knit top inside the collar V
topz=(z>0.6)&(z<0.665)&(ax<0.045)&(y<-0.05)&~thin&(ny<-0.3)
L[topz&(L==2)]=3
L[topz&(L==1)&(z<0.648)]=3
# majority vote among neighbours (faces sharing a vertex) for hair/skin/jacket
import scipy.sparse as sp
nf=len(F); rows=np.repeat(np.arange(nf),3); A=sp.csr_matrix((np.ones(nf*3),(rows,F.reshape(-1))))
FF=(A@A.T).tocsr()
for it in range(3):
    oh=np.zeros((nf,7)); oh[np.arange(nf),L]=1
    cnt=FF@oh
    best=cnt.argmax(1); frac=cnt.max(1)/cnt.sum(1)
    ch=np.isin(L,[0,1,2])&np.isin(best,[0,1,2])&(best!=L)&(frac>0.6)&(z>0.38)
    L[ch]=best[ch]; print('vote',it,ch.sum())
# hands
vm=mit[F].max(1)>0
L[vm]=6
np.save('out/labels0.npy',L)
for i,n in enumerate(NAMES): print(n,(L==i).sum())
