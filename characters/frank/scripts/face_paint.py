# Paints a cute face in model-front pixel space (px=876+2000x, py=2199-2000z). Output RGBA 1752x2336.
# usage: python3 face_paint.py sparkle|bead|soft
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import math, sys, os
STYLE=sys.argv[1] if len(sys.argv)>1 else 'sparkle'
NAME=os.environ.get('NAME',STYLE)
E=lambda k,d: float(os.environ.get(k,d))
# proportion knobs (soft style); defaults reproduce round 4
EXL,EXR=E('EXL',752),E('EXR',1000); ECY=E('ECY',652); ERX=E('ERX',57); ERY=E('ERY',34); IRR=E('IRR',31)
BLY=E('BLY',722); MY=E('MY',772); MHW=E('MHW',22); MDEP=E('MDEP',7); BYS=E('BYS',572)
S=4; X0,Y0,X1,Y1=600,450,1160,950
W,H=(X1-X0)*S,(Y1-Y0)*S
def P(x,y): return ((x-X0)*S,(y-Y0)*S)
def layer(c=(0,0,0)): return Image.new('RGBA',(W,H),c+(0,))
def hexc(h,a=255): h=h.lstrip('#'); return tuple(int(h[i:i+2],16) for i in (0,2,4))+(a,)
def ell(d,cx,cy,rx,ry,**k):
    a,b=P(cx-rx,cy-ry); c,e=P(cx+rx,cy+ry); d.ellipse((a,b,c,e),**k)
def clipto(img,mask):
    img.putalpha(ImageChops.multiply(img.split()[3],mask)); return img
def blur(img,r): return img.filter(ImageFilter.GaussianBlur(r*S))
EX=(EXL,EXR)       # eye centres x (left of image, right of image)
out=layer()
# ---- blush
bl=layer((243,150,130)); d=ImageDraw.Draw(bl)
for cx in (EX[0]-40,EX[1]+40): ell(d,cx,BLY,44,22,fill=hexc('f39682',120))
out=Image.alpha_composite(out,blur(bl,11))
# ---- brows (soft, short, sit just under the fringe)
BY={'sparkle':568,'bead':574,'soft':BYS}[STYLE]
br=layer((94,64,51)); d=ImageDraw.Draw(br)
for cx,sgn in zip(EX,(-1,1)):
    pts=[P(cx+t*62,BY-8*math.cos(t*math.pi)+sgn*t*5) for t in [i/20-0.5 for i in range(21)]]
    w={'sparkle':8,'bead':7,'soft':9}[STYLE]
    d.line(pts,fill=hexc('6e4b3c',215),width=w*S,joint='curve')
    for p in (pts[0],pts[-1]): d.ellipse((p[0]-w/2*S,p[1]-w/2*S,p[0]+w/2*S,p[1]+w/2*S),fill=hexc('6e4b3c',215))
out=Image.alpha_composite(out,blur(br,1.3))
# ---- eyes
for cx,sgn in zip(EX,(-1,1)):
    if STYLE=='sparkle':
        cy,rx,ry=648,50,60
        mask=Image.new('L',(W,H),0); ell(ImageDraw.Draw(mask),cx,cy,rx,ry,fill=255)
        e=layer((40,22,15)); d=ImageDraw.Draw(e); ell(d,cx,cy,rx,ry,fill=hexc('28160f'))
        g=layer((150,88,56)); dg=ImageDraw.Draw(g); ell(dg,cx,cy+ry*0.45,rx*0.85,ry*0.55,fill=hexc('96583a',235))
        e=Image.alpha_composite(e,clipto(blur(g,9),mask))
        pu=layer((20,10,7)); ell(ImageDraw.Draw(pu),cx,cy+4,rx*0.42,ry*0.46,fill=hexc('170b07',220))
        e=Image.alpha_composite(e,clipto(blur(pu,4),mask))
        d=ImageDraw.Draw(e)
        a,b=P(cx-rx-3,cy-ry-3); c,f=P(cx+rx+3,cy+ry+3)
        d.arc((a,b,c,f),start=200,end=340,fill=hexc('1a0e09'),width=9*S)
        # outer lash flick
        ox,oy=cx+sgn*rx*0.93,cy-ry*0.42
        d.polygon([P(ox,oy),P(ox+sgn*14,oy-12),P(ox+sgn*2,oy+12)],fill=hexc('1a0e09'))
        for hx,hy,hr in ((cx-17,cy-24,16),(cx+17,cy+20,7),(cx-22,cy+12,3.5)):
            ell(d,hx,hy,hr,hr,fill=(255,255,255,252))
        out=Image.alpha_composite(out,blur(e,0.6))
    elif STYLE=='bead':
        cy,r=654,36
        e=layer((40,24,17)); d=ImageDraw.Draw(e); ell(d,cx,cy,r,r*1.08,fill=hexc('2a1912'))
        ell(d,cx-11,cy-13,9,9,fill=(255,255,255,252)); ell(d,cx+12,cy+13,3.5,3.5,fill=(255,255,255,235))
        out=Image.alpha_composite(out,blur(e,0.6))
    else:  # soft: almond eye with white, relaxed upper lid, closer to the reference picture
        cy,rx,ry=ECY,ERX,ERY
        def tp(t): return (cx+rx*math.cos(t), cy-ry*math.sin(t)**0.75)
        def bp(t): return (cx-rx*math.cos(t), cy+ry*0.75*math.sin(t)**1.2)
        N=48; top=[tp(i/N*math.pi) for i in range(N+1)]; bot=[bp(i/N*math.pi) for i in range(N+1)]
        poly=[P(*q) for q in top+bot]
        mask=Image.new('L',(W,H),0); ImageDraw.Draw(mask).polygon(poly,fill=255)
        e=layer((250,244,238)); d=ImageDraw.Draw(e); d.polygon(poly,fill=hexc('faf4ee'))
        sh=layer((200,170,150)); ell(ImageDraw.Draw(sh),cx,cy-ry*0.95,rx*1.1,ry*0.55,fill=hexc('c8aa96',160))
        e=Image.alpha_composite(e,clipto(blur(sh,5),mask))
        ix,iy,irr=cx+sgn*1,cy-1,IRR; K=IRR/31
        ir=layer((90,52,34)); ell(ImageDraw.Draw(ir),ix,iy,irr,irr,fill=hexc('5a3422'))
        gl=layer((150,96,62)); ell(ImageDraw.Draw(gl),ix,iy+14*K,22*K,14*K,fill=hexc('9c6642',225))
        ir=Image.alpha_composite(ir,clipto(blur(gl,5),ir.split()[3]))
        pu=layer((22,12,8)); ell(ImageDraw.Draw(pu),ix,iy+1,14*K,15*K,fill=hexc('1c0f0a'))
        ir=Image.alpha_composite(ir,blur(pu,1.5))
        e=Image.alpha_composite(e,clipto(ir,mask))
        d=ImageDraw.Draw(e)
        # upper lid as one filled shape: thin at the inner corner, thick toward the outer corner, small flick
        def lw(t):
            o = (1-t) if sgn>0 else t           # 1 at the outer corner, 0 at the inner
            return 4+8*math.sin(math.pi*min(1,0.25+0.9*o)/1.25)
        inner=[top[i] for i in range(N+1)]
        upper=[(q[0],q[1]-lw(i/N)) for i,q in enumerate(top)]
        oc_i = 0 if sgn>0 else N
        oc=top[oc_i]; tip=(oc[0]+sgn*12,oc[1]-8)
        pts=inner+list(reversed(upper))
        if sgn>0: pts=[tip]+pts   # outer corner is at index 0 (right eye)
        else:     pts=inner+[tip]+list(reversed(upper))
        d.polygon([P(*q) for q in pts],fill=hexc('22130c'))
        d.line([P(*q) for q in bot[8:41]],fill=hexc('8a5a48',110),width=3*S,joint='curve')
        ell(d,ix-11*K,iy-11*K,8*K,8*K,fill=(255,255,255,250)); ell(d,ix+10*K,iy+11*K,3*K,3*K,fill=(255,255,255,220))
        out=Image.alpha_composite(out,blur(e,0.6))
# ---- mouth: closed smile, a little wider than before
m=layer((180,100,90)); d=ImageDraw.Draw(m)
hw={'sparkle':24,'bead':16,'soft':MHW}[STYLE]; dep={'sparkle':9,'bead':7,'soft':MDEP}[STYLE]
pts=[P(876+t*hw,MY+dep*(1-t*t)) for t in [i/16*2-1 for i in range(17)]]
d.line(pts,fill=hexc('b05f56',240),width=5*S,joint='curve')
for p in (pts[0],pts[-1]): d.ellipse((p[0]-2.5*S,p[1]-2.5*S,p[0]+2.5*S,p[1]+2.5*S),fill=hexc('b05f56',240))
out=Image.alpha_composite(out,blur(m,0.8))
small=out.resize((X1-X0,Y1-Y0),Image.LANCZOS)
full=Image.new('RGBA',(1752,2336),(0,0,0,0)); full.paste(small,(X0,Y0)); full.save(f'out/face_paint_{NAME}.png')
base=Image.open('out/front_full.png').convert('RGB').crop((X0,Y0,X1,Y1))
sk=Image.blend(Image.new('RGB',base.size,(246,214,193)),base,0.25).convert('RGBA')
Image.alpha_composite(sk,small).save(f'out/face_preview_{NAME}.png')
