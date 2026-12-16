import sys
from PIL import Image
out=sys.argv[1]; cols=int(sys.argv[2]); fs=sys.argv[3:]
ims=[Image.open(f).convert('RGB') for f in fs]; W,H=ims[0].size
rows=(len(ims)+cols-1)//cols; c=Image.new('RGB',(W*cols,H*rows),'white')
for i,im in enumerate(ims): c.paste(im,((i%cols)*W,(i//cols)*H))
c.save(out)
