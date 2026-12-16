import bpy, sys, numpy as np
bpy.ops.wm.open_mainfile(filepath=sys.argv[-1])
m=bpy.data.objects['Her'].data; n=len(m.vertices)
V=np.empty(n*3,np.float32); m.vertices.foreach_get('co',V); V=V.reshape(-1,3)
np.save('out/V.npy',V)
A=V[(V[:,0]>0.19)&(V[:,2]<0.56)&(V[:,2]>0.25)]
tip=A[np.argmax(A[:,0]-A[:,2])]; print('tip',tip)
c=A.mean(0); u,s,vt=np.linalg.svd(A-c); d=vt[0]; d=d if d[0]>0 else -d; print('axis',d,'c',c)
t=(A-c)@d
for tt in np.arange(t.min(),t.max(),0.01):
    sel=A[(t>tt)&(t<tt+0.01)]
    if len(sel)<5: continue
    q=sel-c-np.outer((sel-c)@d,d); r=np.linalg.norm(q,axis=1)
    cen=sel.mean(0)
    print(round(tt,3),len(sel),'r',round(r.max(),3),'cen',cen.round(3), 'ymin/max',sel[:,1].min().round(3),sel[:,1].max().round(3))
