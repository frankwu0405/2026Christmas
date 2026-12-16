import sys
from PIL import Image, ImageDraw
x0,y0,x1,y1,out=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
sc=float(sys.argv[6]) if len(sys.argv)>6 else 1.0
ims=[]
for f in ['in/ref.png','out/front_full.png']:
    im=Image.open(f).convert('RGB').crop((x0,y0,x1,y1)); d=ImageDraw.Draw(im)
    for x in range((x0//50+1)*50,x1,50):
        d.line([(x-x0,0),(x-x0,y1-y0)],fill=(255,0,0) if x%100==0 else (255,170,170))
        if x%100==0: d.text((x-x0+2,2),str(x),fill=(255,0,0))
    for y in range((y0//50+1)*50,y1,50):
        d.line([(0,y-y0),(x1-x0,y-y0)],fill=(0,0,255) if y%100==0 else (170,170,255))
        if y%100==0: d.text((2,y-y0+2),str(y),fill=(0,0,255))
    ims.append(im.resize((int((x1-x0)*sc),int((y1-y0)*sc))))
w,h=ims[0].size; c=Image.new('RGB',(w*2+10,h),(255,255,255)); c.paste(ims[0],(0,0)); c.paste(ims[1],(w+10,0)); c.save(out)
