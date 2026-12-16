# Cute painted face for her, in reference-pixel space (px=876+2073x, py=2237-2073z). RGBA 1752x2336.
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import math, os
E=lambda k,d: float(os.environ.get(k,d))
EXL,EXR=E('EXL',764),E('EXR',988); ECY=E('ECY',530); ERX=E('ERX',62); ERY=E('ERY',38); IRR=E('IRR',34)
WX=E('WX',26); WY=E('WY',15); LT0=E('LT0',6); LT1=E('LT1',11); BLY=E('BLY',620); MY=E('MY',690); MHW=E('MHW',36); MDEP=E('MDEP',10); NAME=os.environ.get('NAME','soft')
S=4; X0,Y0,X1,Y1=600,350,1160,850
W,H=(X1-X0)*S,(Y1-Y0)*S
def P(x,y): return ((x-X0)*S,(y-Y0)*S)
def layer(c=(0,0,0)): return Image.new('RGBA',(W,H),c+(0,))
def hexc(h,a=255): h=h.lstrip('#'); return tuple(int(h[i:i+2],16) for i in (0,2,4))+(a,)
def ell(d,cx,cy,rx,ry,**k):
    a,b=P(cx-rx,cy-ry); c,e=P(cx+rx,cy+ry); d.ellipse((a,b,c,e),**k)
def clipto(img,mask): img.putalpha(ImageChops.multiply(img.split()[3],mask)); return img
def blur(img,r): return img.filter(ImageFilter.GaussianBlur(r*S))
EX=(EXL,EXR); out=layer()
# blush, rosy and a bit stronger than his
bl=layer((240,140,125)); d=ImageDraw.Draw(bl)
for cx in (EX[0]-44,EX[1]+44): ell(d,cx,BLY,50,25,fill=hexc('f08c7d',140))
out=Image.alpha_composite(out,blur(bl,12))
for cx,sgn in zip(EX,(-1,1)):
    cy,rx,ry=ECY,ERX,ERY
    def tp(t): return (cx+rx*math.cos(t), cy-ry*math.sin(t)**0.75)
    def bp(t): return (cx-rx*math.cos(t), cy+ry*0.75*math.sin(t)**1.2)
    N=48; top=[tp(i/N*math.pi) for i in range(N+1)]; bot=[bp(i/N*math.pi) for i in range(N+1)]
    poly=[P(*q) for q in top+bot]
    mask=Image.new('L',(W,H),0); ImageDraw.Draw(mask).polygon(poly,fill=255)
    e=layer((250,244,238)); d=ImageDraw.Draw(e); d.polygon(poly,fill=hexc('faf4ee'))
    sh=layer((200,170,150)); ell(ImageDraw.Draw(sh),cx,cy-ry*0.95,rx*1.1,ry*0.55,fill=hexc('c8aa96',160))
    e=Image.alpha_composite(e,clipto(blur(sh,5),mask))
    ix,iy,irr=cx+sgn*1,cy,IRR; K=IRR/31
    ir=layer((70,40,28)); ell(ImageDraw.Draw(ir),ix,iy,irr,irr,fill=hexc('46281b'))
    gl=layer((140,88,58)); ell(ImageDraw.Draw(gl),ix,iy+14*K,22*K,14*K,fill=hexc('8c583a',225))
    ir=Image.alpha_composite(ir,clipto(blur(gl,5),ir.split()[3]))
    pu=layer((22,12,8)); ell(ImageDraw.Draw(pu),ix,iy+1,14*K,15*K,fill=hexc('1a0d08'))
    ir=Image.alpha_composite(ir,blur(pu,1.5))
    e=Image.alpha_composite(e,clipto(ir,mask))
    d=ImageDraw.Draw(e)
    def lw(t):
        o=(1-t) if sgn>0 else t
        return LT0+LT1*math.sin(math.pi*min(1,0.25+0.9*o)/1.25)
    upper=[(q[0],q[1]-lw(i/N)) for i,q in enumerate(top)]
    oc=top[0] if sgn>0 else top[N]
    tip=(oc[0]+sgn*WX,oc[1]-WY)          # winged liner, longer than his
    if sgn>0: pts=[tip]+top+list(reversed(upper))
    else: pts=top+[tip]+list(reversed(upper))
    d.polygon([P(*q) for q in pts],fill=hexc('1c0f0a'))
    d.line([P(*q) for q in bot[8:41]],fill=hexc('8a5a48',120),width=3*S,joint='curve')
    ell(d,ix-11*K,iy-11*K,8*K,8*K,fill=(255,255,255,250)); ell(d,ix+10*K,iy+11*K,3*K,3*K,fill=(255,255,255,220))
    out=Image.alpha_composite(out,blur(e,0.6))
# closed smile with a hint of lip colour
m=layer((200,110,100)); d=ImageDraw.Draw(m)
lip=[P(876+t*MHW*0.78,MY+MDEP*(1-t*t)+9*(1-t*t)**0.6) for t in [i/16*2-1 for i in range(17)]]
lip+= [P(876+t*MHW*0.8,MY+MDEP*(1-t*t)) for t in [1-i/16*2 for i in range(17)]]
d.polygon(lip,fill=hexc('e48c80',190))
pts=[P(876+t*MHW,MY+MDEP*(1-t*t)) for t in [i/16*2-1 for i in range(17)]]
d.line(pts,fill=hexc('a85550',240),width=5*S,joint='curve')
for p in (pts[0],pts[-1]): d.ellipse((p[0]-2.5*S,p[1]-2.5*S,p[0]+2.5*S,p[1]+2.5*S),fill=hexc('a85550',240))
out=Image.alpha_composite(out,blur(m,0.8))
small=out.resize((X1-X0,Y1-Y0),Image.LANCZOS)
full=Image.new('RGBA',(1752,2336),(0,0,0,0)); full.paste(small,(X0,Y0)); full.save(f'out/face_paint_{NAME}.png')
base=Image.open('out/front_full.png').convert('RGB').resize((1752,2336)).crop((X0,Y0,X1,Y1))
sk=Image.blend(Image.new('RGB',base.size,(244,210,190)),base,0.3).convert('RGBA')
Image.alpha_composite(sk,small).save(f'out/face_preview_{NAME}.png')
