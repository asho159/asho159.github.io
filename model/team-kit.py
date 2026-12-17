# Blender mesh and UV definitions, +Z faces the viewer. Bake only the visible
# surface samples into one 256 square atlas, shared by both poses.
from math import sin,cos,exp,pi
import random,os
rng=random.Random(305)
refs=Path(os.environ.get('SCUD_REFS','../../upload'))
atlas=bpy.data.images.new('SCUD kit UV',256,256,alpha=False)
pixels=[.012,.021,.045,1.]*(256*256)
def project(image,regions):
    im=bpy.data.images.load(str(refs/image))
    w,h=im.size;raw=im.pixels[:]
    for x,y,width,height,sample in regions:
        for j in range(height):
            for i in range(width):
                u,v=sample(i/(width-1),j/(height-1))
                src=4*((h-1-round(v))*w+round(u))
                dst=4*((255-y-j)*256+x+i)
                color=raw[src:src+3]
                if image=='IMG_0248.jpeg':
                    if min(color)>.24 and max(color)<.43 and max(color)-min(color)<.025:continue
                    color=[max(a,b) for a,b in zip(color,(.012,.021,.045))]
                pixels[dst:dst+3]=color
    bpy.data.images.remove(im)
project('IMG_0248.jpeg',[(2,189,214,60,lambda u,v:(424+202*u,253+56*v)),
 (133,3,59,141,lambda u,v:(330+62*u-44*v,238+125*v+22*u)),
 (195,3,59,141,lambda u,v:(669+59*u+29*v,259+111*v-14*u))])
atlas.pixels[:]=pixels;atlas.update();atlas.pack()
def mapped(name):
    m=material(name,(1,1,1),.78)
    nodes=m.node_tree.nodes; tex=nodes.new('ShaderNodeTexImage');tex.image=atlas
    m.node_tree.links.new(tex.outputs['Color'],nodes['Principled BSDF'].inputs['Base Color'])
    return m
def surface(parent,name,mat,cols,rows,point):
    pts=[];uv=[];faces=[]
    for j in range(rows+1):
        for i in range(cols+1):
            p,x,y=point(i/cols,j/rows)
            pts.append(p);uv.append(((x+.5)/256,1-(y+.5)/256))
            k=len(pts)-1
            if i*j:faces.append((k-cols-2,k-1,k,k-cols-1))
    ob=mesh(parent,name,pts,faces,mat)
    layer=ob.data.uv_layers.new()
    for l in ob.data.loops:layer.data[l.index].uv=uv[l.vertex_index]
    return ob
navy=material('SCUD navy',(.012,.021,.045),.86)
ribMat=material('Navy rib knit',(.007,.012,.027),.92)
printmat=mapped('Team print')
def chestPrint(parent,standing):
    def pos(u,v):
        x=(u-.5)*.246
        if standing:
            y=.344-.070*v
            z=.005+.104*math.sqrt(1-(x/.173)**2)
        else:
            y=.503-.065*v
            z=-.196+.017*v+.079*math.sqrt(1-(x/.157)**2)
        return (x,y,z),2+213*u,189+59*v
    surface(parent,'Team SCUD chest',printmat,24,5,pos)
def sleevePrint(g,s):
    def pos(u,v):
        a=-s*.83+(u-.5)*1.68
        return ((.0455+.003*v)*sin(a),.205-.43*v,(.0415+.003*v)*cos(a)),(133 if s<0 else 195)+58*(1-u),143-140*v
    surface(g,'Sponsor stack',printmat,14,5,pos)
# Upright torso, a shaped hem, standing collar and gathered waist.
kit=group('Paddock')
loft(kit,'Black seat', [(-.099,0,0,.104,.069),(-.056,0,0,.138,.09),(.051,0,0,.134,.085)],suit,26)
loft(kit,'Jacket',[(y,0,z,w,d) for y,z,w,d in [
 (-.026,0,.135,.093),(-.010,0,.143,.097),(.003,0,.142,.096),(.015,0,.149,.103),
 (.037,0,.144,.098),(.052,0,.149,.1),(.063,0,.139,.092),(.084,0,.145,.099),
 (.103,0,.139,.095),(.119,0,.143,.096),(.146,0,.137,.094),(.176,0,.145,.096),
 (.208,.004,.155,.101),(.24,.005,.164,.101),(.27,.005,.169,.102),(.30,.005,.17,.102),
 (.345,.005,.169,.1),(.375,0,.164,.088),(.395,0,.133,.077),(.414,0,.080,.067)]],navy,32,.016)
loft(kit,'Ribbed collar',[(.39,0,0,.078,.069),(.416,0,0,.075,.070),(.448,0,0,.069,.064),(.453,0,0,.066,.061)],ribMat,30)
loft(kit,'Waist band',[(-.029,0,0,.136,.094),(-.009,0,0,.142,.099)],ribMat,30,.012)
chestPrint(kit,True)
seamline=[(-.025,.097),(.02,.105),(.064,.098),(.105,.099),(.15,.098),(.24,.109),(.344,.113),(.383,.09),(.412,.071),(.448,.066)]
for (y,z),(h,d) in zip(seamline,seamline[1:]):band(kit,'Placket',(0,y,z),(0,h,d),.011,.003,ribMat)
for s in [-1,1]:
    band(kit,'Pocket',(s*.110,.065,.065),(s*.130,.165,.046),.009,.005,ribMat)
    oval(kit,'Shoulder',(s*.153,.339,0),(.056,.058,.072),navy)
# High stretch collar, zip pull, double-stitched waist and curved chest seams.
loft(kit,'Collar tape',[(.429,0,0,.074,.068),(.434,0,0,.073,.067)],red,32)
loft(kit,'Waist closure',[(-.019,0,0,.141,.1),(-.015,0,0,.142,.1)],navy,32)
cuboid(kit,'Zip pull',(0,.398,.084),(.009,.023,.005),metal)
for s in [-1,1]:
    seamPath=[(.078,.045,.086),(.102,.151,.071),(.126,.242,.072),(.137,.331,.068),(.109,.393,.049)]
    for (x,y,z),(i,j,k) in zip(seamPath,seamPath[1:]):
        band(kit,'Raglan piping',(s*x,y,z),(s*i,j,k),.004,.003,ribMat)
    band(kit,'Team flash',(s*.112,.39,.051),(s*.146,.373,.047),.007,.004,red)
for i in range(22):
    cuboid(kit,'Zip teeth',(0,.273+.004*i,.114),(.003,.001,.001),panel)
