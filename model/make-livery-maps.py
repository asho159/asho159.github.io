"""Bake the SCUD photo decals into the shell's two UV projections.

Usage: python make-livery-maps.py /path/to/folder-containing-IMG_4710.jpeg-etc
Files in textures/ are sufficient for subsequent .blend and GLB builds.
"""
from pathlib import Path
import argparse
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from scipy.ndimage import label

OUT = Path(__file__).resolve().parent / 'textures'
R = Image.Resampling
SIDE_D = 1.54
CROWN_D = 1.38
DIST = [0,.002,.006,.017,.038,.077,.138,.232,.355,.497,.650,.812,.965,1.112,1.234,1.311]
WIDTH = [0,.128,.166,.191,.211,.233,.254,.272,.288,.298,.306,.311,.312,.309,.301,.287]
KEEL = [.234,.214,.191,.163,.139,.112,.097,.090,.088,.089,.090,.092,.095,.098,.100,.102]
CREST = [.234,.255,.276,.306,.331,.362,.398,.436,.474,.509,.540,.562,.578,.589,.592,.589]

def camera_patch(im, corners, dims):
    # Source image positions of the decal's upper-left, upper-right, lower-right, lower-left corners.
    x, y = dims
    target = ((0,0), (x,0), (x,y), (0,y))
    a, b = [], []
    for (u,v),(s,t) in zip(target,corners):
        a.extend([[u,v,1,0,0,0,-u*s,-v*s],[0,0,0,u,v,1,-u*t,-v*t]])
        b.extend([s,t])
    return im.transform(dims, Image.Transform.PERSPECTIVE, np.linalg.solve(a,b), R.BICUBIC)

def rectangle(x1,y1,x2,y2):
    return [(x1,y1),(x2,y1),(x2,y2),(x1,y2)]

def paint_mask(patch, mode):
    a = np.array(patch.convert('RGB'),dtype=float)
    v = a.max(axis=2); low = a.min(axis=2)
    if mode=='opaque':
        return patch.convert('RGBA')
    if mode=='white':
        # Isolate the ink from the dark carbon, so light and reflections come from the renderer.
        alpha=np.clip((low-101)/99,0,1)
        rgb=np.full(a.shape,244)
    elif mode=='colored':
        alpha=np.maximum(np.clip((low-94)/92,0,1),np.clip((v-low-24)/54,0,1)*np.clip((v-70)/46,0,1))
        rgb=a
    elif mode=='foil':
        # The near-black WECLO logo reads as subdued blue-grey on the prototype.
        alpha=np.clip((a[:,:,2]-a[:,:,0]-1)/22,0,1)*np.clip((a[:,:,2]-35)/22,0,1)
        rgb=np.full(a.shape,[76,82,91])
    elif mode=='scud':
        alpha=np.maximum(np.clip((low-149)/72,0,1),np.clip((a[:,:,0]-a[:,:,2]-26)/81,0,1))
        rgb=np.where((a[:,:,0]-a[:,:,2]>44)[:,:,None],[195,19,40],[244,244,241])
    else:
        raise ValueError(mode)
    return Image.fromarray(np.uint8(np.dstack((rgb,alpha*255)))).convert('RGBA')

def pixel_fabric(x,y):
    # Small repeating two-over/two-under twill; highlights stay independent of lighting.
    s,t=(x+y)/2.5,(x-y)/2.5
    over=(np.floor(s/2).astype(int)+np.floor(t/2).astype(int))%4<2
    fiber=np.where(over,np.cos(2*np.pi*t),np.cos(2*np.pi*s))
    tow=np.where(over,np.cos(2*np.pi*t/2),np.cos(2*np.pi*s/2))
    # Alternating diagonal bundles with a much finer filament running through each tow.
    diag=(x+y*.91)/5.65
    warp=(x-y*.91)/5.65
    a=np.where((np.floor(diag)+np.floor(warp))%4<2,diag,warp)
    bundle=5.8*np.sin(a*np.pi*2)+4.1*np.cos(diag*np.pi)
    return (2.2*fiber+2.3*tow+bundle+2.5*(2*over.astype(float)-1)).astype(np.float32)

def paint_surface(im_size,mask_red,mask_white):
    w,h=im_size; y,x=np.mgrid[:h,:w]; weave=pixel_fabric(x,y)
    rgb=np.empty((h,w,3),np.uint8)
    resin=2*np.sin(.067*x+.025*y)+1.8*np.cos(.04*y-.014*x)+1.3*np.sin(.034*x)
    for i,(carbon,red) in enumerate(zip([56,58,61],[189,12,40])):
        value=np.where(mask_red,red+weave*.48,carbon+weave+resin)
        rgb[:,:,i]=np.clip(np.where(mask_white,239+weave*.12,value),0,255)
    return Image.fromarray(rgb).convert('RGBA')

def decal(img, source, corners, box, mode, reflect=False, rotate=0):
    x,y,w,h=[int(round(v)) for v in box]
    w=max(1,w);h=max(1,h)
    res=(h,w) if rotate in (90,-90) else (w,h)
    p=paint_mask(camera_patch(source,corners,res),mode)
    if rotate:
        p=p.rotate(rotate,expand=True)
    if reflect: p=ImageOps.mirror(p)
    img.alpha_composite(p,(x,y))

def side_surface():
    w,h=1792,640
    y,x=np.mgrid[:h,:w]; d=x/w*SIDE_D; z=.045+(1-y/h)*.55
    crest=np.interp(d,DIST,CREST); keel=np.interp(d,DIST,KEEL)
    shoulder=keel+.81*(crest-keel)
    # Follow the shoulder past the tail with a white lance set into the red band.
    band=np.interp(d,[0,.13,.38,.60,.85,1.00,1.22,1.45],[.018,.033,.030,.022,.020,.038,.075,.073])
    red=(z>shoulder-band)&(z<shoulder+.022)
    mid=np.interp(d,[0,.09,.20,.29,.40,.58,.76,1.08,1.51],[.222,.225,.264,.297,.321,.348,.367,.36,.354])
    red |= ((z>mid-.016)&(z<mid+.010)&(d>.25))
    # This is a swept graphic across the side of the blunt nose, not a raised lip.
    lower=np.interp(d,[0,.10,.21,.29,.37,.49,.70],[.227,.150,.118,.108,.100,.094,.090])
    red |= ((z>lower-.014)&(z<lower+.008)&(d<.73))
    def poly(points):
        mask=Image.new('L',(w,h)); draw=ImageDraw.Draw(mask)
        draw.polygon([(round(dd/SIDE_D*w),round((1-(zz-.045)/.55)*h)) for dd,zz in points],fill=255)
        return np.asarray(mask)>0
    red |= poly([(0,.233),(.094,.208),(.17,.207),(.244,.235),(.271,.262),(.258,.212),(.271,.163),(.306,.131),(.334,.121),(.26,.124),(.17,.142),(.095,.162),(.035,.196)])
    # Follow the lofted prow and expose the independent geometry of the dark return.
    chin_top=np.interp(d,[0,.034,.083,.135,.185],[.252,.255,.269,.287,.309])
    chin_low=np.interp(d,[0,.034,.083,.135,.185],[.214,.210,.218,.239,.273])
    red|=(d<.185)&(z>=chin_low)&(z<=chin_top)
    red|=(d<.068)&(z>.204)&(z<.265)
    red&=~((d<.122)&(z<chin_low))
    # Red hook around the small lower white teardrop.
    red |= poly([(.249,.255),(.260,.285),(.29,.306),(.327,.318),(.405,.321),(.455,.320),(.43,.301),(.385,.292),(.347,.26),(.315,.221),(.293,.202),(.270,.191),(.249,.193),(.239,.209),(.242,.233)])
    white=poly([(.261,.224),(.263,.255),(.272,.277),(.287,.292),(.303,.299),(.339,.302),(.36,.296),(.354,.285),(.33,.27),(.294,.23),(.276,.211),(.266,.21)])
    lance=(d-.954)/.485
    midline=shoulder-.42*band
    white|=(lance>.0)&(lance<1.0)&(np.abs(z-midline)<.38*band*np.maximum(0,np.sin(np.pi*lance*.88))**.52)
    return paint_surface((w,h),red,white)

def side_decal(img,source,corners,geom,mode='white',reflect=False):
    d,z,w,h=geom
    decal(img,source,corners,(d/SIDE_D*img.width,(1-(z-.045)/.55)*img.height,w/SIDE_D*img.width,h/.55*img.height),mode,reflect)

def positive(img, src):
    # On this photographed flank the nose points left. Preserve name shapes from the original decals.
    def stick(corners,geom,mode='white'): side_decal(img,src,corners,geom,mode)
    stick(rectangle(396,434,475,471),(.394,.363,.067,.027))
    stick([(500,399),(616,413),(617,455),(499,451)],(.482,.393,.109,.035),'colored')
    # COSS sticker has black ink inside a white geometric backing.
    stick([(538,414),(614,418),(614,448),(537,447)],(.517,.384,.072,.020),'opaque')
    stick(rectangle(642,384,834,450),(.656,.435,.151,.034))
    stick([(491,456),(617,459),(616,481),(492,479)],(.479,.357,.115,.018))
    stick(rectangle(625,439,683,488),(.599,.395,.043,.039))
    stick([(720,452),(871,456),(868,499),(718,493)],(.678,.398,.131,.025),'opaque')
    stick([(886,473),(988,476),(988,504),(884,499)],(.823,.405,.094,.026),'opaque')
    stick([(395,548),(596,557),(592,584),(393,580)],(.35,.283,.187,.038),'colored')
    stick([(381,589),(520,594),(525,617),(390,613)],(.335,.228,.125,.031),'opaque')
    stick([(551,596),(723,596),(722,621),(550,622)],(.479,.23,.162,.031))
    stick([(314,622),(572,638),(576,662),(316,656)],(.28,.166,.238,.038))
    stick([(583,638),(713,644),(714,666),(584,662)],(.51,.164,.126,.029),'opaque')
    stick([(114,562),(198,568),(198,590),(116,583)],(.116,.19,.083,.025))

def negative(img,src):
    def stick(corners,geom,mode='white'): side_decal(img,src,corners,geom,mode,True)
    stick([(333,313),(507,328),(513,362),(340,346)],(.930,.413,.161,.033),'opaque')
    stick([(502,277),(648,295),(648,341),(504,323)],(.779,.453,.132,.038),'opaque')
    stick([(523,336),(646,342),(645,368),(524,361)],(.785,.407,.12,.025))
    stick([(666,306),(778,321),(777,350),(665,336)],(.654,.439,.111,.031),'colored')
    stick([(661,344),(777,356),(776,391),(661,376)],(.647,.405,.116,.030))
    stick([(799,341),(887,354),(880,395),(797,385)],(.546,.396,.091,.042))
    stick([(680,438),(876,455),(868,486),(673,465)],(.395,.287,.183,.030),'foil')
    # The round KATECH badge and Aimsak wordmark sit above the KSAE society.
    rect=[(579,454),(704,472),(708,532),(581,519)]
    p=camera_patch(src,rect,(132,85)).convert('RGBA')
    mask=Image.new('L',p.size);ImageDraw.Draw(mask).ellipse((2,2,130,82),fill=255);p.putalpha(mask)
    d,z,w,h=.534,.236,.106,.085
    x,y=int(d/SIDE_D*img.width),int((1-(z-.045)/.55)*img.height)
    img.alpha_composite(ImageOps.mirror(p).resize((int(w/SIDE_D*img.width),int(h/.55*img.height)),R.LANCZOS),(x,y))
    stick([(734,478),(875,495),(874,520),(732,505)],(.38,.225,.135,.038),'colored')
    stick([(733,512),(993,539),(996,570),(735,543)],(.271,.163,.246,.034),'colored')
    stick([(1100,505),(1206,501),(1207,526),(1101,534)],(.116,.19,.083,.025))

def make_crown(src,high):
    w,h=768,1536
    y,x=np.mgrid[:h,:w];d=(1-y/h)*CROWN_D; across=np.abs((x/w-.5)*.70)
    half=np.interp(np.sqrt(d),np.sqrt(DIST),WIDTH)
    edge=half*.982
    top_band=np.interp(d,[0,.013,.045,.17,.6,1.12,1.34],[.016,.014,.009,.008,.009,.011,.009])
    red=(across>edge-top_band)|(d<.004+.003*(across/.18)**4)
    img=paint_surface((w,h),red,np.zeros_like(red))
    def top(corners,centerx,rear,width,length,mode='white',photo=src,rotate=0):
        decal(img,photo,corners,((.5+(centerx-width/2)/.70)*w,(1-rear/CROWN_D)*h,width/.70*w,length/CROWN_D*h),mode,rotate=rotate)
    plate=[(565,313),(900,318),(897,638),(530,628)]
    top(plate,0,.642,.313,.284,'opaque')
    top([(679,238),(777,238),(774,279),(678,278)],0,.711,.087,.039,'opaque')
    top([(580,769),(790,776),(788,833),(581,826)],0,.185,.201,.049)
    top([(600,905),(773,905),(776,956),(601,955)],0,.095,.150,.037)
    # Read longitudinally from nose toward the cockpit, on the +X half of the crown.
    top([(678,226),(1018,201),(1023,239),(680,272)],.127,1.259,.098,.340,'scud',high,90)
    return img

def write_workshop_details():
    # Tiny switch labels are redrawn so the photograph's reflections aren't
    # painted onto the dashboard. The switch bodies are separate meshes.
    face=Image.new('RGB',(384,208),(35,36,39))
    draw=ImageDraw.Draw(face)
    font=ImageFont.load_default(size=22)
    for x,label in ((34,'POW'),(121,'CON L'),(212,'CON R'),(316,'D')):
        draw.text((x,12),label,font=font,fill=(225,225,214))
    for x,label in ((41,'RE'),(138,'OFF'),(231,'OFF'),(316,'R')):
        draw.text((x,171),label,font=font,fill=(225,225,214))
    face.save(OUT/'cockpit-switches.jpg',quality=92)

    # A glTF tangent-space normal map for the carbon laminate, shared by the
    # three body UV islands. Colour maps carry the stripes and sponsor ink.
    y,x=np.mgrid[:512,:1024]
    weave=pixel_fabric(x*1.36,y*1.36)*.017
    dy,dx=np.gradient(weave)
    normal=np.stack((-dx,dy,np.ones_like(dx)),axis=-1)
    normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    Image.fromarray(np.uint8(np.clip(127.5+127.5*normal,0,255))).save(
        OUT/'carbon-twill.jpg',quality=86,subsampling=0,optimize=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('photo_dir',type=Path); args=parser.parse_args()
    def photo(code):
        src=args.photo_dir/f'IMG_{code}.jpeg'
        if not src.exists():
            supplied={4708:'03',4710:'05',4711:'06',4713:'08'}
            src=args.photo_dir/f'KakaoTalk_20261212_162256436_{supplied[code]}.jpg'
        # UV landmarks were recorded in the original 1536 x 1152 photo grid.
        return Image.open(src).convert('RGB').resize((1536,1152),R.LANCZOS)
    ten,eleven,thirteen=photo(4710),photo(4711),photo(4713)
    OUT.mkdir(exist_ok=True)
    write_workshop_details()
    for name,im in [('port',ten),('starboard',thirteen)]:
        sheet=side_surface()
        (positive if name=='port' else negative)(sheet,im)
        sheet.convert('RGB').save(OUT/f'{name}.jpg',quality=90,subsampling=0,optimize=True)
    make_crown(eleven,ten).convert('RGB').save(OUT/'crown.jpg',quality=90,subsampling=0,optimize=True)
    camera_patch(eleven,[(565,313),(900,318),(897,638),(530,628)],(448,384)).save(OUT/'race-plate.jpg',quality=94,subsampling=0)
    lid=camera_patch(photo(4708),[(559,396),(938,409),(914,762),(567,741)],(416,416))
    # Recover only the black team lettering and red underline; bolts and the lid are physical meshes.
    rgb=np.asarray(lid).astype(float);r,g,b=rgb.transpose(2,0,1)
    black=np.clip((153-np.max(rgb,2))/72,0,1)
    stripe=np.clip((r-np.maximum(g,b)-35)/70,0,1)
    # Reject the edge flange and small screws. The lettering consists of four closed characters.
    black[:9,:]=0; black[:,:9]=0; black[:,-9:]=0; black[-9:,:]=0
    components, count=label(black>.08)
    sizes=np.bincount(components.ravel()); sizes[0]=0
    black*=np.isin(components,np.argsort(sizes)[-4:])
    components, count=label(stripe>.08)
    sizes=np.bincount(components.ravel()); sizes[0]=0
    stripe*=np.isin(components,np.argsort(sizes)[-2:])
    clean=np.empty_like(rgb)
    for i,(dark,red) in enumerate(zip([23,29,39],[177,19,36])):
        clean[:,:,i]=232*(1-black-stripe)+dark*black+red*stripe
    Image.fromarray(np.uint8(np.clip(clean,0,255))).save(OUT/'enclosure.jpg',quality=94,subsampling=0)

if __name__=='__main__': main()
