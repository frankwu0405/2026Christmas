import sys
from PIL import Image, ImageDraw
# ortho_scale 1.2 over width 600 => 500 px/unit; camera center z=0.5 at y=350; x=0 at 300
for f in sys.argv[1:]:
    im=Image.open(f).convert('RGB'); d=ImageDraw.Draw(im)
    for i in range(0,21):
        z=i*0.05; y=350-(z-0.5)*583.33
        d.line([(0,y),(600,y)],fill=(255,0,0) if i%2==0 else (255,180,180))
        if i%2==0: d.text((2,y-10),f'{z:.1f}',fill=(255,0,0))
    for i in range(-6,7):
        x=300+i*0.05*583.33
        d.line([(x,0),(x,700)],fill=(0,0,255) if i%2==0 else (180,180,255))
        if i%2==0: d.text((x+2,690),f'{i*0.05:.1f}',fill=(0,0,255))
    im.save(f.replace('.png','_g.png'))
