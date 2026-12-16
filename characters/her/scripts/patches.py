import numpy as np, sys
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
d=np.load('out/fd.npz'); F,N,C=d['F'],d['N'],d['C']
ang=float(sys.argv[1]) if len(sys.argv)>1 else 50
nf=len(F)
E=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); fi=np.tile(np.arange(nf),3)
E=np.sort(E,1); key=E[:,0].astype(np.int64)*10**7+E[:,1]
o=np.argsort(key); ks=key[o]; fs=fi[o]
same=ks[1:]==ks[:-1]
a=fs[:-1][same]; b=fs[1:][same]
cosang=(N[a]*N[b]).sum(1)
keep=cosang>np.cos(np.radians(ang))
g=coo_matrix((np.ones(keep.sum()),(a[keep],b[keep])),shape=(nf,nf))
n,lab=connected_components(g,directed=False)
sz=np.bincount(lab)
print('patches',n,'largest',np.sort(sz)[::-1][:15])
np.save('out/patch.npy',lab)
np.savez('out/adj.npz',a=a,b=b,cos=cosang)
