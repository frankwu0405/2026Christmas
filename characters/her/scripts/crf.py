import numpy as np, sys
from scipy.sparse import coo_matrix
from PIL import Image
from scipy import ndimage
d=np.load('out/fd.npz'); C,vf=d['C'],d['vf']
A=np.load('out/adj.npz'); a,b,cs=A['a'],A['b'],A['cos']
L=np.load('out/labels0.npy'); nf=len(L)
x,y,z=C.T
K=3  # hair, skin, jacket
mov=np.isin(L,[0,1,2])
U=np.full((nf,K),np.log(0.15)); 
for k in range(K): U[L==k,k]=np.log(0.7)
# picture evidence on front-visible faces of the upper body (not the face, which is handled by geometry)
ref=np.asarray(Image.open('in/ref2.png').convert('RGB')).astype(np.float32)/255
refb=ndimage.uniform_filter(ref,(7,7,1)); S=2073
px=np.clip(876+S*x,0,1751).astype(int); py=np.clip(2237-S*z,0,2335).astype(int)
rc=refb[py,px]; lum=rc@[0.299,0.587,0.114]; brown=(rc[:,0]-rc[:,2]>0.16)&(lum<0.62); cream=(lum>0.68)&(rc[:,0]-rc[:,2]<0.12)
dist=np.load('out/dist.npy'); neckr=np.hypot(x,y+0.035)
ev=vf&(z>0.42)&(z<0.70)&mov&(L!=1)&(dist>-0.004)&(neckr>0.108)
W=float(sys.argv[1]) if len(sys.argv)>1 else 1.0
U[ev&brown,0]+=W; U[ev&cream,2]+=W
sig=float(sys.argv[2]) if len(sys.argv)>2 else 0.04
w=np.exp(-(1-cs)/sig)
G=coo_matrix((np.r_[w,w],(np.r_[a,b],np.r_[b,a])),shape=(nf,nf)).tocsr()
deg=np.asarray(G.sum(1)).ravel()+1e-9
Q=np.exp(U-U.max(1,keepdims=True)); Q/=Q.sum(1,keepdims=True)
beta=float(sys.argv[3]) if len(sys.argv)>3 else 4.0
for it in range(40):
    M=(G@Q)/deg[:,None]
    Z=U+beta*M; Q=np.exp(Z-Z.max(1,keepdims=True)); Q/=Q.sum(1,keepdims=True)
new=Q.argmax(1)
L2=L.copy(); L2[mov]=new[mov]
print('changed',(L2!=L).sum(),[(k,(L2==k).sum()) for k in range(7)])
np.save('out/labels1.npy',L2)
