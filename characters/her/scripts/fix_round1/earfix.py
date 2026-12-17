# Remove the painted hair strand from her left ear: 3D-aware fill from surrounding skin, halo replaced, gutters padded.
import numpy as np, sys
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree
src, out = sys.argv[1], sys.argv[2]
M=np.load('/tmp/fix/her_map.npz'); POS=M['POS']; T=M['T']; cov=T>=0
a=np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
mask=np.load('/tmp/fix/strandmask.npy')
lum=a.mean(-1)
mp=POS[mask]; mt=cKDTree(mp)
# region around the strand (3D), covered texels
idx=np.argwhere(cov); P=POS[cov]
d,_=mt.query(P,distance_upper_bound=.02); D=np.full(cov.shape,np.inf,np.float32); D[cov]=d
skin=cov&~mask&(a[...,0]>150)&(a[...,0]-a[...,2]>8)
fill=mask|(cov&(D<.0028)&(lum>90))           # strand + its pale halo
srcm=skin&(D>.0035)&(D<.014)
print('fill',fill.sum(),'sources',srcm.sum())
st=cKDTree(POS[srcm]); sc=a[srcm]
fp=POS[fill]; dd,ii=st.query(fp,k=48)
w=1/np.maximum(dd,1e-4)**2; c=(sc[ii]*w[...,None]).sum(1)/w.sum(1,keepdims=True)
# grain: match local texture noise
rng=np.random.default_rng(7); hp=a-ndimage.uniform_filter(a,(5,5,1)); sd=hp[srcm].std(0)
c=c+rng.normal(0,1,(len(c),1))*min(sd.mean()*.2,1.2)
b=a.copy(); b[fill]=c
# soft edge: blend a 1.5mm outer ring
ring=cov&~fill&(D<.0045); t=((D[ring]-.0028)/(.0045-.0028))[:,None]
rp=POS[ring]; dd,ii=st.query(rp,k=48); w=1/np.maximum(dd,1e-4)**2; rc=(sc[ii]*w[...,None]).sum(1)/w.sum(1,keepdims=True)
b[ring]=rc*(1-t)+a[ring]*t
# pad gutters next to changed texels with nearest covered colour
ch=fill|ring; near=ndimage.binary_dilation(ch,iterations=4)&~cov
_,(iy,ix)=ndimage.distance_transform_edt(~cov,return_indices=True)
b[near]=b[iy[near],ix[near]]
Image.fromarray(np.clip(b,0,255).astype(np.uint8)).save(out)
np.save('/tmp/fix/earchanged.npy',ch|near)
