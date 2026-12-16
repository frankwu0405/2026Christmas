# hair / skin split on the head from geometry layers instead of nearest-face labels
import numpy as np
def split(P,lab,HAIR,SKIN,JACK,HAND,rin_path='out/rinner.npy',verbose=True):
    RIN=np.load(rin_path); Hh,Ww=RIN.shape
    C=np.array([0,-0.03,0.80],np.float32)
    d=P-C; r=np.linalg.norm(d,axis=1)+1e-9
    th=np.arctan2(d[:,0],-d[:,1]); el=np.arcsin(np.clip(d[:,2]/r,-1,1))
    i=np.clip(((th+np.pi)/(2*np.pi)*Ww).astype(int),0,Ww-1)
    j=np.clip(((el+np.pi/2)/np.pi*Hh).astype(int),0,Hh-1)
    # take the min over a small window so grazing directions still find the skull
    from scipy import ndimage
    RM=ndimage.minimum_filter(RIN,size=(3,3),mode='wrap')
    rin=RM[j,i]
    z=P[:,2]; ath=np.abs(th)
    inner=r<rin+0.007
    # hairline height by angle round the head (front 0)
    zh=np.interp(ath,np.radians([0,20,35,45,55,65,80,95,105,120,180]),[0.842,0.841,0.838,0.832,0.805,0.785,0.78,0.775,0.76,0.70,0.66])
    head=(r<0.34)&(z>0.60)&np.isin(lab,[HAIR,SKIN])
    new=lab.copy()
    # everything on the head that is not the inner face layer is hair
    # face outline traced on the reference picture (ref pixels), projected straight on
    from PIL import Image, ImageDraw
    def poly_test(poly,pts):
        m=Image.new('L',(1752,2336),0); ImageDraw.Draw(m).polygon([tuple(p) for p in poly],fill=1)
        m=np.asarray(m); xi=np.clip(pts[:,0].astype(int),0,1751); yi=np.clip(pts[:,1].astype(int),0,2335)
        return m[yi,xi]>0
    FACE=np.array([(150,180),(145,270),(128,330),(118,400),(180,475),(250,520),(330,540),(415,520),(480,476),(535,420),(562,340),(562,260),(555,180)],float)+[550,250]
    EAR=np.array([(540,275),(585,270),(603,320),(596,395),(560,415),(540,380)],float)+[550,250]
    pxy=np.stack([876+2073*P[:,0],2237-2073*z],1)
    inface=poly_test(FACE,pxy); inear=poly_test(EAR,pxy)
    skin=head&inner&(z<zh)&(ath<np.radians(80))&inface
    skin|=head&(r<rin+0.02)&inear&(P[:,0]>0)
    # ears: a little outside the skull at the sides
    ear=np.zeros_like(head)
    # neck: inner layer under the jaw, front and sides only
    rho=np.hypot(P[:,0],P[:,1]+0.025)
    neck=head&(((inner&(z<0.74))|((rho<0.062)&(z<0.73)))&(ath<np.radians(110)))
    # pits in the face (eye corners, nostrils) still count as face
    face=head&(r<rin+0.025)&(ath<np.radians(55))&(z>0.70)&(z<zh-0.004)&inface
    new[head]=HAIR
    new[face]=SKIN
    # stray skin on hair locks hanging below the head
    low=(z<=0.60)&(lab==SKIN)
    new[low]=HAIR
    new[skin|ear|neck]=SKIN
    # majority filter on the head so single strands of skin or hair don't speckle
    from scipy.spatial import cKDTree
    hi=np.where(head)[0]
    if len(hi):
        sub=hi[::3]
        t=cKDTree(P[sub])
        isk=(new[sub]==SKIN).astype(np.float32)
        for it in range(3):
            dd,nn=t.query(P[hi],k=64,distance_upper_bound=0.013,workers=-1)
            ok=np.isfinite(dd); nn=np.where(ok,nn,0)
            frac=(isk[nn]*ok).sum(1)/np.maximum(ok.sum(1),1)
            new[hi]=np.where(frac>0.5,SKIN,HAIR)
            isk=(new[sub]==SKIN).astype(np.float32)
    if verbose:
        print('head texels',int(head.sum()),'skin before',int((lab[head]==SKIN).sum()),'after',int((new[head]==SKIN).sum()))
    return new,dict(th=th,r=r,rin=rin,inner=inner)
