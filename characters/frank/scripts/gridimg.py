import sys
from PIL import Image, ImageDraw
f,cx,cz,scale,step=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4]),float(sys.argv[5])
im=Image.open(f).convert('RGB'); d=ImageDraw.Draw(im); s=600/scale
n=int(scale/2/step)+1
for i in range(-n,n+1):
    x=300+i*step*s; d.line([(x,0),(x,600)],fill=(0,0,255) if i%2==0 else (150,150,255))
    if i%2==0: d.text((x+2,2),f'{cx+i*step:.2f}',fill=(0,0,255))
    y=300-i*step*s; d.line([(0,y),(600,y)],fill=(255,0,0) if i%2==0 else (255,160,160))
    if i%2==0: d.text((2,y-10),f'{cz+i*step:.2f}',fill=(255,0,0))
im.save(f.replace('.png','_g.png'))
