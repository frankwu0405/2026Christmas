import numpy as np, sys
from PIL import Image
from scipy import ndimage
col=np.asarray(Image.open('/tmp/v/le0/x.png').convert('RGB')).astype(int)
uv=np.asarray(Image.open('/tmp/v/uv/x.png').convert('RGB')).astype(int)
lum=col.sum(-1)/3
def tex(p):
    r,g,b=uv[p[:,0],p[:,1]].T
    return np.stack([((g&31)<<6)|(b>>2),(r<<3)|(g>>5)],1)
ps=[]
for (y0,y1,x0,x1) in [(300,385,660,735),(412,445,185,240)]:
    yy,xx=np.mgrid[y0:y1,x0:x1]; m=lum[y0:y1,x0:x1]<(80 if x0>600 else 45); ps.append(np.stack([yy[m],xx[m]],1))
p=np.concatenate(ps); p=p[uv[p[:,0],p[:,1]].sum(1)>0]
S=np.unique(tex(p),axis=0)
M=np.load('/tmp/fix/her_map.npz'); POS=M['POS']; T=M['T']
a=np.asarray(Image.open('/tmp/ch/her_wh.jpg').convert('RGB')).astype(int); tl=a.sum(-1)/3
cen=np.nanmedian(POS[S[:,0],S[:,1]],0); print('centroid',cen)
R=float(sys.argv[1]) if len(sys.argv)>1 else .035
d=np.linalg.norm(POS-cen,axis=-1); near=(T>=0)&(d<R)
dark=near&(tl<int(sys.argv[2]) if len(sys.argv)>2 else near&(tl<110))
lab,n=ndimage.label(dark,structure=np.ones((3,3)))
ids=np.unique(lab[S[:,0],S[:,1]]); ids=ids[ids>0]
ids=np.array([i for i in ids if np.nanmedian(POS[lab==i][:,0])<.13])
mask=np.isin(lab,ids)
for i in ids:
    w=lab==i; c=np.nanmedian(POS[w],0); print('comp',i,w.sum(),c.round(3))
print('seeds',len(S),'components',len(ids),'mask',mask.sum())
np.save('/tmp/fix/strandmask.npy',mask)
b=a.astype(np.uint8).copy(); b[mask]=[255,0,0]; b[near&~mask&(tl<110)]=[0,0,255]
Image.fromarray(b).save('/tmp/fix/mark.png')
