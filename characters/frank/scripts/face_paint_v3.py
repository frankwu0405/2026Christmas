# Paints a cute face in model-front pixel space (px=876+2000x, py=2199-2000z). Output RGBA 1752x2336.
from PIL import Image, ImageDraw, ImageFilter
import math, sys
S=4; X0,Y0,X1,Y1=600,450,1160,950
W,H=(X1-X0)*S,(Y1-Y0)*S
def P(x,y): return ((x-X0)*S,(y-Y0)*S)
def layer(c=(0,0,0)): return Image.new('RGBA',(W,H),c+(0,))
def hexc(h,a=255): h=h.lstrip('#'); return tuple(int(h[i:i+2],16) for i in (0,2,4))+(a,)
out=layer()
# blush
bl=layer((243,154,134)); d=ImageDraw.Draw(bl)
for cx in (727,1021):
    x0,y0=P(cx-36,690-19); x1,y1=P(cx+36,690+19); d.ellipse((x0,y0,x1,y1),fill=hexc('f39a86',125))
bl=bl.filter(ImageFilter.GaussianBlur(10*S)); out=Image.alpha_composite(out,bl)
# brows
br=layer((94,64,51)); d=ImageDraw.Draw(br)
for cx,sgn in ((745,-1),(1001,1)):
    pts=[]
    for i in range(21):
        t=i/20-0.5; x=cx+t*66; y=549-10*math.cos(t*math.pi)+sgn*t*4
        pts.append(P(x,y))
    d.line(pts,fill=hexc('6e4b3c',200),width=7*S,joint='curve')
    for p in (pts[0],pts[-1]): d.ellipse((p[0]-3.5*S,p[1]-3.5*S,p[0]+3.5*S,p[1]+3.5*S),fill=hexc('6e4b3c',200))
br=br.filter(ImageFilter.GaussianBlur(1.2*S)); out=Image.alpha_composite(out,br)
# eyes
for cx,sgn in ((749,-1),(997,1)):
    cy=607; rw,rh=37,31
    e=layer((42,24,17)); d=ImageDraw.Draw(e)
    x0,y0=P(cx-rw,cy-rh); x1,y1=P(cx+rw,cy+rh)
    d.ellipse((x0,y0,x1,y1),fill=hexc('2a1811'))
    # iris glow toward bottom
    g=layer((122,70,48)); dg=ImageDraw.Draw(g)
    gx0,gy0=P(cx-rw*0.72,cy-rh*0.05); gx1,gy1=P(cx+rw*0.72,cy+rh*0.92)
    dg.ellipse((gx0,gy0,gx1,gy1),fill=hexc('7a4630',200))
    g=g.filter(ImageFilter.GaussianBlur(5*S))
    # keep glow inside eye
    mask=Image.new('L',(W,H),0); ImageDraw.Draw(mask).ellipse((x0,y0,x1,y1),fill=255)
    ga=g.split()[3]; from PIL import ImageChops; g.putalpha(ImageChops.multiply(ga,mask))
    e=Image.alpha_composite(e,g)
    # upper lash line
    d=ImageDraw.Draw(e)
    d.arc((x0-2*S,y0-2*S,x1+2*S,y1+2*S),start=195,end=345,fill=hexc('1c100b'),width=6*S)
    # little outer flick
    ox=cx+sgn*(rw+2); fx,fy=P(ox,cy-8); tx,ty=P(ox+sgn*9,cy-15)
    # highlights
    for hx,hy,hr in ((cx-13,cy-12,10.5),(cx+13,cy+11,4.5)):
        a,b=P(hx-hr,hy-hr); c,dd=P(hx+hr,hy+hr); d.ellipse((a,b,c,dd),fill=(255,255,255,250))
    out=Image.alpha_composite(out,e.filter(ImageFilter.GaussianBlur(0.6*S)))
# mouth: small closed smile
m=layer((180,100,90)); d=ImageDraw.Draw(m)
pts=[P(876+t*17,781+7*(1-(t*t))-7) for t in [i/16*2-1 for i in range(17)]]
pts=[P(876+t*19,776+7*(1-t*t)) for t in [i/16*2-1 for i in range(17)]]
d.line(pts,fill=hexc('b4645a',235),width=4*S,joint='curve')
for p in (pts[0],pts[-1]): d.ellipse((p[0]-2*S,p[1]-2*S,p[0]+2*S,p[1]+2*S),fill=hexc('b4645a',235))
m=m.filter(ImageFilter.GaussianBlur(0.8*S)); out=Image.alpha_composite(out,m)
small=out.resize((X1-X0,Y1-Y0),Image.LANCZOS)
full=Image.new('RGBA',(1752,2336),(0,0,0,0)); full.paste(small,(X0,Y0)); full.save('out/face_paint.png')
# preview on skin over the sculpt render
base=Image.open('out/front_full.png').convert('RGB').crop((X0,Y0,X1,Y1))
sk=Image.new('RGBA',base.size,(246,214,193,255))
sk=Image.blend(sk.convert('RGB'),base,0.25).convert('RGBA')
Image.alpha_composite(sk,small).resize(((X1-X0)*2,(Y1-Y0)*2)).save('out/face_preview.png')
