import numpy as np
from PIL import Image
r=np.asarray(Image.open('in/ref.png').convert('RGB')).astype(int)
m=np.asarray(Image.open('out/front_full.png').convert('RGB')).astype(int)
bg=np.array([209,214,218])
rm=(np.abs(r-bg).sum(2)>40)
mm=(m.sum(2)>40)
def segs(row):
    d=np.diff(np.r_[0,row.astype(int),0]); s=np.where(d==1)[0]; e=np.where(d==-1)[0]
    return [(a,b) for a,b in zip(s,e) if b-a>4]
for y in range(150,2240,40):
    print(y,'R',segs(rm[y]),' M',segs(mm[y]))
