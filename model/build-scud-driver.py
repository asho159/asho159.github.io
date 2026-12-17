"""Build the articulated, metre-scale SCUD driver GLB with Blender."""
import bpy
import math
from mathutils import Vector
from pathlib import Path

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
TAU=2*math.pi
def xyz(p): return (p[0],-p[2],p[1])
def material(name,rgb,rough=.7,metal=0):
    mat=bpy.data.materials.new(name); mat.diffuse_color=(*rgb,1)
    mat.use_nodes=True
    p=mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*rgb,1)
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    return mat
suit=material('Graphite Nomex',(.014,.018,.026),.84)
panel=material('Charcoal stretch fabric',(.036,.044,.060),.88)
seam=material('Piping and stitching',(.16,.18,.20),.8)
red=material('SCUD crimson fabric',(.64,.018,.032),.7)
lime=material('Fluorescent glove piping',(.86,.95,.003),.57)
black=material('Glove and boot rubber',(.018,.021,.025),.72)
strap=material('Crimson harness webbing',(.33,.026,.046),.83)
metal=material('Harness hardware',(.38,.42,.45),.38,.7)
white=material('Pearl white helmet',(.88,.92,.96),.24,.08)
visor=material('Smoked mirrored visor',(.056,.082,.115),.145,.77)
trim=material('Visor seal',(.012,.016,.024),.48)
blue=material('Blue helmet badge',(.019,.044,.27),.52)
ink=material('Helmet white lettering',(.91,.94,.97),.62)
def group(name):
    ob=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(ob);return ob
def mesh(parent,name,pts,faces,mat,smooth=True):
    data=bpy.data.meshes.new(name);data.from_pydata([xyz(p) for p in pts],[],faces);data.update()
    ob=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(ob);ob.parent=parent
    data.materials.append(mat)
    if smooth:
        for f in data.polygons:f.use_smooth=True
    return ob
def loft(parent,name,sections,mat,n=20,wave=0):
    # Sections are y, center x/z, x/z radii; small fabric folds are part of the mesh.
    pts=[]
    for i,(y,x,z,rx,rz) in enumerate(sections):
        for j in range(n):
            t=TAU*j/n; r=1+wave*math.sin(3*t+i*1.7)
            pts.append((x+rx*r*math.cos(t),y,z+rz*r*math.sin(t)))
    faces=[]
    for i in range(len(sections)-1):
        for j in range(n):
            a=i*n+j;b=i*n+(j+1)%n;faces.append((a,a+n,b+n,b))
    faces += [tuple(range(n)),tuple((len(sections)-1)*n+j for j in reversed(range(n)))]
    return mesh(parent,name,pts,faces,mat)
def oval(parent,name,c,r,mat,n=20,m=12):
    sec=[]
    for i in range(m+1):
        t=math.pi*i/m
        sec.append((c[1]-r[1]*math.cos(t),c[0],c[2],max(.00005,r[0]*math.sin(t)),max(.00005,r[2]*math.sin(t))))
    return loft(parent,name,sec,mat,n)
def cuboid(parent,name,c,d,mat):
    x,y,z=c; a,b,e=[q/2 for q in d]
    v=[(x+i*a,y+j*b,z+k*e) for i,j,k in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
    return mesh(parent,name,v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,False)
def band(parent,name,a,b,width,depth,mat):
    a,b=Vector(a),Vector(b);d=(b-a).normalized();u=d.cross(Vector((0,0,1))).normalized()*width/2
    v=d.cross(u).normalized()*depth/2
    pts=[tuple(c+i*u+j*v) for c in (a,b) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    return mesh(parent,name,pts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,False)
def combine(parent):
    # One mesh per material per moving joint, reducing draw calls.
    by={}
    for ob in list(parent.children):
        if ob.type=='MESH':by.setdefault(ob.data.materials[0].name,[]).append(ob)
    for mat,items in by.items():
        if len(items)<2:continue
        bpy.ops.object.select_all(action='DESELECT')
        for ob in items:ob.select_set(True)
        bpy.context.view_layer.objects.active=items[0];bpy.ops.object.join()
        items[0].name=parent.name+' | '+mat

exec(Path(__file__).with_name('team-kit.py').read_text())
body=group('Body')
chestPrint(body,False)
loft(body,'Reclined suit torso',[
 (.196,0,-.059,.105,.047),(.240,0,-.085,.126,.061),(.300,0,-.121,.121,.072),
 (.35,0,-.161,.114,.081),(.42,0,-.180,.141,.085),(.48,0,-.193,.157,.075),
 (.529,0,-.201,.131,.068),(.556,0,-.205,.080,.051)],navy,28,.013)
oval(body,'Pelvis',(0,.223,-.051),(.126,.066,.082),panel)
oval(body,'Collar',(0,.556,-.205),(.080,.027,.064),black)
oval(body,'Neck balaclava',(0,.578,-.185),(.063,.055,.069),black)
loft(body,'Collar tape',[(.555,0,-.205,.081,.065),(.56,0,-.205,.080,.065)],red,26)
band(body,'Zip', (0,.418,-.091),(0,.53,-.13),.008,.004,ribMat)
cuboid(body,'Zip tab',(0,.518,-.12),(.008,.015,.004),metal)
# The webbing follows the shoulder, bends around the adjuster and lies over the chest.
def ribbon(name,path,width,mat):
    pts=[];faces=[]
    for j,(x,y,z) in enumerate(path):
        a=Vector(path[max(j-1,0)]);b=Vector(path[min(j+1,len(path)-1)])
        normal=Vector((0,b.z-a.z,a.y-b.y)).normalized()
        for t in (-1,0,1):
            pts.append(Vector((x+t*width*.5,y,z))+normal*(.0015*(1-t*t)))
            k=len(pts)-1
            if j and t!=-1:faces.append((k-4,k-1,k,k-3))
    if name=='Harness':
        # Give the back of the belt and both edges a finished surface.
        size=len(pts)
        for j,(x,y,z) in enumerate(path):
            a=Vector(path[max(j-1,0)]);b=Vector(path[min(j+1,len(path)-1)])
            normal=Vector((0,b.z-a.z,a.y-b.y)).normalized()
            pts.extend(p-normal*.003 for p in pts[j*3:j*3+3])
        faces.extend(tuple(k+size for k in face[::-1]) for face in faces[:])
        for k in range(0,size-3,3):
            faces.extend([(k,k+size,k+size+3,k+3),(k+2,k+5,k+size+5,k+size+2)])
    mesh(body,name,pts,faces,mat)
loft(body,'Padded race collar',[(.522,0,-.192,.091,.078),(.545,0,-.191,.088,.073),
      (.561,0,-.191,.081,.068),(.566,0,-.191,.072,.063)],suit,26,.012)
loft(body,'Bound collar edge',[(.558,0,-.191,.084,.071),(.562,0,-.191,.081,.069)],seam,26)
for s in (-1,1):
    oval(body,'Shoulder insert',(s*.126,.485,-.190),(.049,.058,.054),navy)
    path=[(s*x,y,z) for x,y,z in [
      (.139,.407,-.332),(.131,.436,-.303),(.119,.492,-.266),(.107,.535,-.233),
      (.101,.549,-.211),(.096,.551,-.181),(.091,.540,-.155),(.086,.522,-.136),
      (.080,.497,-.122),(.072,.456,-.104),(.065,.428,-.096),(.052,.37,-.079),
      (.041,.328,-.057),(.023,.251,-.013)]]
    ribbon('Harness',path,.042,red)
    for edge in (-1,1):
        ribbon('Edge stitch',[(x+edge*.018,y+.0006,z+.0009) for x,y,z in path[5:]],.0014,strap)
    # Lap belt runs across the hips.
    band(body,'Lap webbing',(s*.126,.233,-.080),(s*.021,.251,-.015),.034,.009,strap)
    for x in (.046,.092):
        band(body,'Adjuster frame',(s*x,.453,-.099),(s*(x-.005),.425,-.089),.004,.005,metal)
    for y,z in [(.452,-.098),(.440,-.093),(.426,-.089)]:
        cuboid(body,'Adjuster bar',(s*(.068+(y-.44)*.2),y,z),(.048,.004,.005),metal)
    band(body,'Pull tab',(s*.067,.439,-.089),(s*.058,.405,-.076),.018,.005,lime)
    ribbon('Harness patch',[(s*.086,.52,-.131),(s*.080,.497,-.117),(s*.076,.476,-.107)],.031,black)
    for j in range(3):
        cuboid(body,'Label stitch',(s*(.084-j*.002),.509-j*.010,-.119+j*.005),(.016,.003,.002),ink)
band(body,'Zipper',(0,.526,-.127),(0,.427,-.092),.007,.005,black)
band(body,'Zipper return',(0,.427,-.092),(0,.333,-.065),.007,.005,black)
cuboid(body,'Zip pull',(0,.489,-.106),(.008,.016,.004),metal)
oval(body,'Harness buckle',(0,.250,-.010),(.030,.026,.010),metal)
oval(body,'Release button',(0,.250,.001),(.020,.017,.005),black)
band(body,'Crotch strap',(0,.191,-.046),(0,.231,-.011),.025,.010,strap)

helmet=group('Helmet')
# Continuous shell: each section gives height, half-width, back and chin reach.
# Gasket, brow and visor are offset skins of the same form.
profile=[
 (-.132,.043,-.019,.109),(-.128,.070,-.052,.135),(-.122,.084,-.072,.144),
 (-.110,.096,-.091,.147),(-.090,.104,-.107,.144),(-.073,.110,-.116,.137),
 (-.061,.113,-.121,.128),(-.042,.116,-.126,.125),(-.012,.118,-.130,.126),
 (.025,.117,-.130,.121),(.047,.114,-.126,.116),(.061,.110,-.122,.111),
 (.080,.101,-.113,.099),(.097,.088,-.100,.083),(.112,.071,-.083,.065),
 (.124,.051,-.061,.043),(.131,.030,-.040,.022),(.134,.011,-.021,.002),(.1346,.0002,-.010,-.0096)]
def shell(a,h,lift=0):
    for (low,*start),(high,*end) in zip(profile,profile[1:]):
        if h<=high:break
    w,back,front=[x+(y-x)*(h-low)/(high-low) for x,y in zip(start,end)]
    c=math.cos(a)
    # Flatten the cheek and extend the chin, blending into a round crown.
    chin=max(0,min(1,(-h-.04)/.053))
    return ((w+lift)*math.sin(a)*(1+.12*c*c*chin),h,
            (front+back)*.5+((front-back)*.5+lift)*c)
def skin(name,rows,span,offset,mat,n=36,curve=None):
    pts=[];faces=[]
    for j,h in enumerate(rows):
        for i in range(n+1):
            a=span*(2*i/n-1)
            pts.append(shell(a,h+(curve(a,j) if curve else 0),offset))
            if i and j:
                k=len(pts)-1
                faces.append((k-n-2,k-n-1,k,k-1))
    return mesh(helmet,name,pts,faces,mat)
skin('Integrated chin and crown',[p[0] for p in profile],math.pi,0,white,72)
skin('Rubber neck roll',[-.132,-.128,-.125],math.pi,.0018,trim,40)
oval(helmet,'Chin liner',(0,-.130,.042),(.052,.004,.074),trim,20,6)
# Arched eyeport with tapered temples. The lower edge rises around the cheeks,
# while the brow stays nearly level across the driver's line of sight.
def eye(a,j):
    t=min(1,abs(a)/1.43)
    return .010*t*t + (.017*t**3+.009*t**10)*max(0,1-j/5) - .017*t**19*min(1,max(0,(j-3)/3))
skin('Recessed gasket',[-.051,-.045,-.029,-.01,.012,.025,.039,.042],1.43,.003,trim,54,eye)
glass=skin('Visor',[-.045,-.039,-.025,-.009,.011,.026,.036],1.395,.006,visor,54,eye)
tint=glass.data.color_attributes.new(name='Shield tint',type='BYTE_COLOR',domain='POINT')
glass.data.color_attributes.active_color=tint
for v in glass.data.vertices:
    j,i=divmod(v.index,55)
    q=[.18,.29,.48,.84,.97,.68,.34][j]*(1-.42*((i-27)/27)**4)
    tint.data[v.index].color=(q*.71,q*.93,q,1)
strip=skin('Brow',[.025,.032,.039],1.39,.007,material('HJC brow',(.02,.02,.02)),40,lambda a,j:eye(a,5+j/2))
uv=strip.data.uv_layers.new(name='Brow')
for loop in strip.data.loops:
    j,i=divmod(loop.vertex_index,41)
    uv.data[loop.index].uv=(i/40,j/2)
# Low-profile vents and trim, fitted directly to the shell contour.
def patch(name,a,h,span,height,depth,mat,slant=0,lip=0,roundness=.58):
    pts=[shell(a,h,depth+lip)]
    faces=[]
    n=24
    for i in range(n):
        t=TAU*i/n
        def curve(v):return math.copysign(abs(v)**roundness,v)
        u=curve(math.cos(t));v=curve(math.sin(t))
        pts.append(shell(a+span*u,h+height*v+slant*u,depth))
        faces.append((0,i+1,(i+1)%n+1))
    return mesh(helmet,name,pts,faces,mat)
# Thin double-layer neck edging and a raised lip on the chin bar.
skin('Base binding',[-.128,-.125,-.122,-.119],math.pi,.0023,trim,48)
skin('Chin ridge',[-.116,-.113,-.109],1.56,.0017,white,40,lambda a,j:.021*(a/1.56)**2)
patch('Chin port surround',0,-.081,.202,.014,.002,white,lip=.005)
patch('Chin air intake',0,-.081,.156,.009,.0072,trim,lip=.001)
for h in [-.085,-.080,-.075]:
    patch('Intake grille',0,h,.14,.00085,.0088,panel)
for s in (-1,1):
    for i in range(3):
        a=s*(.357+i*.097)
        patch('Cheek vent',a,-.088+i*.003,.021,.008,.0013,trim,s*.002)
    for i in range(2):
        a=s*(.52+i*.031)
        h=.058+i*.014
        patch('Brow inlet',a,h,.153,.0035,.0025,trim,s*.002,lip=.0006)
        patch('Scoop',a,h+.005,.17,.004,.0026,white,s*.002,lip=.0025)
    patch('Temple base',s*1.34,.004,.204,.024,.007,trim,s*.005,lip=.003)
    patch('Visor pivot',s*1.34,.004,.119,.014,.0105,panel,roundness=1)
    patch('Pivot retaining ring',s*1.34,.004,.075,.009,.011,metal,roundness=1)
    patch('Pivot screw',s*1.34,.004,.046,.0055,.0116,trim,roundness=1)
    patch('Screw slot',s*1.34,.004,.031,.0008,.012,metal,s*.0017)
    for i in range(2):
        patch('Rear exhaust',s*2.51,.047+i*.012,.20,.003,.0026,trim,-s*.003)
        patch('Exhaust lip',s*2.51,.051+i*.012,.209,.003,.003,white,-s*.003,lip=.002)
    patch('Lower shell vent',s*1.64,-.082,.137,.004,.0018,trim,s*.005)
    patch('Exhaust bezel',s*2.44,.057,.181,.018,.002,white,lip=.004)
    patch('Exhaust port',s*2.44,.06,.135,.006,.006,trim)
    patch('Side stripe',s*1.84,-.063,.46,.004,.002,blue,s*.008)
    patch('Crown duct',s*.85,.084,.124,.012,.0018,white,lip=.004)
    patch('Crown intake',s*.85,.081,.079,.0045,.0055,trim,s*.001)
    patch('Crown blade',s*.85,.082,.073,.0006,.006,metal)
    patch('Shield release',s*1.09,-.030,.046,.006,.009,trim,lip=.003)
# Oval forehead mark and reflective outline.
patch('Badge keyline',0,.069,.255,.013,.003,trim,roundness=1,lip=.003)
patch('Badge white',0,.069,.241,.0117,.004,ink,roundness=1,lip=.003)
patch('Badge blue',0,.069,.218,.010,.0051,blue,roundness=1,lip=.003)
for path in [[(-.145,-5),(-.122,5)],[(-.076,-5),(-.053,5)],[(-.133,0),(-.065,0)],
             [(-.038,5),(.045,5),(.028,-3),(.009,-5),(-.026,-5),(-.044,-3)],
             [(.156,4),(.104,5),(.076,3),(.062,-3),(.086,-5),(.143,-4)]]:
    coords=[shell(a,.069+y*.001,.0086) for a,y in path]
    for a,b in zip(coords,coords[1:]):band(helmet,'Badge lettering',a,b,.002,.0011,ink)
for s,side in [(-1,'L'),(1,'R')]:
    # Segment axes are local Y. Runtime aims and scales them along the IK bones.
    for name,profile,mat in [
        ('Upper',[(-.50,.031),(-.36,.043),(-.16,.047),(.10,.044),(.32,.038),(.50,.032)],suit),
        ('Forearm',[(-.50,.026),(-.37,.032),(-.17,.039),(.09,.036),(.30,.040),(.50,.034)],panel),
        ('Thigh',[(-.50,.038),(-.33,.056),(-.06,.060),(.24,.053),(.50,.043)],suit),
        ('Shin',[(-.50,.041),(-.34,.042),(-.10,.046),(.25,.039),(.50,.037)],panel)]:
        g=group(name+'.'+side)
        if name in ('Upper','Forearm'):
            # Rounded sleeve ends overlap the elbow insert. Offset gathers compress
            # toward the cuff so the arm keeps a soft silhouette through the IK range.
            upper=name=='Upper'
            folds=([(-.54,.034),(-.45,.044),(-.33,.047),(-.18,.046),(-.10,.044),
                    (-.055,.046),(.015,.043),(.18,.042),(.27,.039),(.306,.041),
                    (.35,.037),(.41,.039),(.49,.036),(.54,.03)] if upper else
                   [(-.55,.030),(-.49,.036),(-.41,.035),(-.365,.038),(-.32,.035),
                    (-.25,.041),(-.14,.042),(.02,.039),(.07,.041),(.14,.037),
                    (.24,.033),(.34,.032),(.49,.030),(.56,.026)])
            def sleeve(name,rows,mat):
                return loft(g,name,[(y,0,0,r,r*.91) for y,r in rows],mat,18,.021)
            sleeve('Sleeve',folds,navy)
            if upper:sleevePrint(g,s)
            else:
                sleeve('Wrist seam',[(.1,.04),(.116,.04)],red)
                sleeve('Cuff gathering',[(.125,.037),(.146,.039),(.165,.036),(.184,.038),(.216,.035)],ribMat)
            if upper:
                sleeve('Shoulder welt',[(-.32,.048),(-.295,.048)],panel)
                sleeve('Upper sleeve binding',[(-.287,.0478),(-.27,.0478)],seam)
            else:
                sleeve('Gauntlet',[(.21,.035),(.25,.037),(.365,.034),(.51,.031),(.555,.027)],black)
                sleeve('Glove strap',[(.23,.037),(.25,.039),(.35,.036),(.37,.035)],red)
        else:
            rows=[]
            for (ya,ra),(yb,rb) in zip(profile,profile[1:]):
                for k in range(4):
                    t=k/4;y=ya+(yb-ya)*t
                    r=ra+t*(rb-ra)+.0016*sin(57*y)
                    rows.append((y,0,0,r,r*.9))
            rows.append((.51,0,0,profile[-1][1],profile[-1][1]*.89))
            loft(g,name+' fabric',rows,suit,18,.043)
            for (ya,_,_,ra,_),(yb,_,_,rb,_) in zip(rows,rows[1:]):
                band(g,'Trouser seam',(s*ra,ya,0),(s*rb,yb,0),.002,.006,panel)
            if name=='Shin':
                loft(g,'Ankle rib',[(.423,0,0,.041,.037),(.436,0,0,.042,.038),(.46,0,0,.040,.036)],panel,18,.024)
        if name=='Shin':
            loft(g,'Cuff',[(.39,0,0,profile[-2][1]*1.02,profile[-2][1]*.89),(.50,0,0,profile[-1][1]*1.07,profile[-1][1])],suit,18)
    for name,r in [('Elbow',(.037,.042,.036)),('Knee',(.043,.047,.043))]:
        g=group(name+'.'+side);oval(g,name+' flex joint',(0,0,0),r,navy if name=='Elbow' else suit,18,10)
    glove=group('Glove.'+side)
    # Millimetres in the rotating yoke frame. A continuous section follows each
    # digit past the proximal and distal joints; the thumb opposes from the cutout.
    def sweep_digit(name,path,mat,n=12,across=(0,1,0)):
        pts=[];faces=[]
        centers=[Vector((s*x,y,z)) for x,y,z,*_ in path]
        for i,(*_,width,depth) in enumerate(path):
            t=(centers[min(i+1,len(path)-1)]-centers[max(0,i-1)]).normalized()
            normal=t.cross(Vector(across)).normalized()
            tangent=normal.cross(t)
            for k in range(n):
                a=TAU*k/n
                p=centers[i]+width*math.cos(a)*tangent+depth*math.sin(a)*normal
                pts.append(p*.001)
                if i:
                    a=(i-1)*n+k;b=(i-1)*n+(k+1)%n
                    faces.append((a,b,b+n,a+n))
        faces.extend([tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))])
        return mesh(glove,name,pts,faces,mat)
    # Padded heel blends into the arm exactly at its IK endpoint.
    loft(glove,'Glove palm',[(y*.001,s*x*.001,z*.001,w*.001,d*.001)
        for y,x,z,w,d in [(-56,0,-56,19,16),(-43,-1,-49,25,22),(-36,-1,-42,28,24),
        (-26,0,-35,30,20),(-12,1,-33,32,18.6),(5,1,-32,32,17.7),
        (22,2,-31,30,16.6),(32,4,-30,27,14),(39,6,-29,20,11),(42,8,-28,12,6)]],black,24)
    # Fingers follow the slightly convex 30 mm rim. Distal pads rest on its far face.
    for i,(y,x,r,tip) in enumerate([(30,30.3,9.8,-9),(10,31.6,10.2,-13),(-9,31.3,9.6,-10),(-26,29.3,8.2,-4)]):
        sweep_digit('Flexed digit',[
            (11,y,-31,r,r),(x-9,y,-30,r*1.08,r*1.18),(x-3,y,-24,r,r*1.05),
            (x-.4,y,-16,r*.95,r*.94),(x,y,-8,r*.92,r*.94),
            (x,y,2,r*.96,r*.94),(x-.8,y,10,r*.92,r*.89),
            (x-3,y,17,r*.87,r*.85),(x-8,y,22.4,r*.85,7.45),
            (x-14,y,23,r*.88,7.88),(tip+9,y-.5,23.1,r*.84,8),
            (tip+4,y-1,23.1,r*.74,7),(tip+1,y-1,23.1,r*.43,4),
            (tip,y-1,23.1,.6,.6)],black)
        sweep_digit('Joint binding',[(x+r*.87,y-1,-12,1.1,.65),(x+r*.97,y,-7,1.9,.8),(x+r*.96,y+1,0,1.4,.8)],seam,8)
        sweep_digit('Stitched joint',[(x+8,y-5,8,.7,.8),(x+9,y,8,.9,.9),(x+8,y+5,8,.7,.8)],panel,7)
        oval(glove,'Knuckle',((x-8)*s*.001,y*.001,-.032),(.010,r*.00092,.009),panel,12,7)
        sweep_digit('Finger reinforcement',[(x-3,y,-30,2.8,.8),(x+r*.69,y,-22,3,1.5),
            (x+r*.86,y,-14,3,1.5),(x+r*.89,y,-7,2,.8)],panel,8)
        sweep_digit('Grip accent',[(x+r*.87,y,-4,1,.4),(x+r*.93,y,1,1.7,.65),
            (x+r*.81,y,9,1.6,.65),(x+r*.56,y,15,1,.6)],lime,8)
    sweep_digit('Opposing thumb',[(-9,-25,-41,15,14),(-17,-21,-34,15,14),
        (-23,-17,-26,13.8,12),(-26,-14,-18,12,11),(-27,-12,-10,11,10.6),
        (-26,-10,-3,10.8,10),(-24,-8,4,9.4,9.4),(-23,-7,8,7,7),(-23,-7,11,3,3),
        (-23,-7,11.6,.5,.5)],panel)
    sweep_digit('Thumb web',[(-10,-23,-32,16,14),(-16,-16,-31,16,13),
        (-21,-12,-30,14,12),(-24,-9,-27,11,10),(-25,-7,-24,8,7)],black)
    sweep_digit('Thumb binding',[(-24,-19,-40,1,.5),(-30,-15,-35,2,1.1),
        (-35,-12,-26,1.9,1),(-37,-10,-17,1.3,.6)],lime,8)
    # Back-of-hand panel and piping follow the glove rather than flat decals.
    def dorsal(name,rows,mat,lift):
        pts=[];faces=[]
        levels=[(-36,-1,-42,28,24),(-26,0,-35,30,20),(-12,1,-33,32,18.6),
                (5,1,-32,32,17.7),(22,2,-31,30,16.6),(32,4,-30,27,14),(39,6,-29,20,11)]
        for i,(y,x0,x1) in enumerate(rows):
            for k in range(9):
                x=x0+(x1-x0)*k/8
                h=y+.42*abs(x-3)
                for a,b in zip(levels,levels[1:]):
                    if h<=b[0]:break
                cx,cz,w,d=[u+(v-u)*(h-a[0])/(b[0]-a[0]) for u,v in zip(a[1:],b[1:])]
                z=cz-d*math.sqrt(max(0,1-((x-cx)/w)**2))-lift
                pts.append((s*x*.001,h*.001,z*.001))
                if i and k:
                    q=len(pts)-1;f=(q-10,q-1,q,q-9);faces.append(f if s>0 else f[::-1])
        mesh(glove,name,pts,faces,mat)
    dorsal('Knuckle guard',[(-26,-8,13),(-20,-14,20),(-10,-17,23),(0,-18,24),
        (12,-17,24),(20,-14,21),(23,-9,17)],panel,1)
    for h in [-3,10]:
        dorsal('Knuckle flash',[(h,-11,19),(h+3,-14,21),(h+5,-14,21)],lime,1.75)
    dorsal('Wrist piping',[(-24,-8,14),(-22,-10,16)],lime,1.7)
    shoe=group('Shoe.'+side)
    oval(shoe,'Boot upper',(0,.004,.029),(.034,.035,.075),black,20,12)
    loft(shoe,'Boot sole',[(y,0,.029,r,d) for y,r,d in [(-.033,.031,.069),(-.031,.036,.076),(-.023,.037,.078),(-.019,.036,.076),(-.015,.034,.072),(-.005,.033,.073)]],panel,22)
    oval(shoe,'Ankle',(0,.020,-.026),(.034,.038,.036),panel,18,10)
    loft(shoe,'Boot cuff',[(.028,0,-.024,.036,.037),(.045,0,-.024,.035,.035),(.054,0,-.024,.033,.032)],black,18)
    for edge in [-1,1]:
        band(shoe,'Instep stripe',(edge*.032,.014,-.009),(edge*.034,.001,.036),.007,.004,white)
        band(shoe,'Sole welt',(edge*.032,-.016,.01),(edge*.031,-.016,.059),.003,.003,red)
    cuboid(shoe,'Red closure',(0,.031,.019),(.049,.008,.025),red)
    for i in range(3):cuboid(shoe,'Boot lace',(0,.030-i*.002,.035+i*.011),(.041,.003,.004),seam)
    pedal=group('Pedal.'+side)
    cuboid(pedal,'Pedal stalk',(0,.030,0),(.014,.074,.016),metal)
    cuboid(pedal,'Pedal face',(0,.065,-.007),(.050,.083,.008),metal)
    for y in [.039,.056,.073,.090]:cuboid(pedal,'Grip',(0,y,-.012),(.043,.004,.003),black)

for g in [ob for ob in bpy.context.scene.objects if ob.type=='EMPTY']:combine(g)
# The file opens in a seated neutral pose even outside the game.
def place(name,p):
    bpy.data.objects[name].location=xyz(p)
def aim(name,a,b):
    a,b=Vector(xyz(a)),Vector(xyz(b)); ob=bpy.data.objects[name]
    ob.location=(a+b)/2; ob.rotation_mode='QUATERNION'
    ob.rotation_quaternion=(b-a).to_track_quat('Z','Y');ob.scale.z=(b-a).length
place('Helmet',(0,.704,-.155))
bpy.data.objects['Helmet'].rotation_euler.x=.075
for s,side in [(-1,'L'),(1,'R')]:
    shoulder=(s*.126,.485,-.192);elbow=(s*.1507,.2993,-.0673);hand=(s*.130,.417,.196)
    aim('Upper.'+side,shoulder,elbow);aim('Forearm.'+side,elbow,(s*.130,.3973,.1342))
    bpy.data.objects['Glove.'+side].rotation_euler.x=.28
    place('Elbow.'+side,elbow);place('Glove.'+side,hand)
    hip=(s*.073,.222,-.062);knee=(s*.091,.201,.1928);ankle=(s*.078,.1889,.4444)
    aim('Thigh.'+side,hip,knee);aim('Shin.'+side,knee,ankle)
    place('Knee.'+side,knee);place('Shoe.'+side,(s*.078,.1591,.4732))
    bpy.data.objects['Shoe.'+side].rotation_euler.x=-.12
    place('Pedal.'+side,(s*.078,.117,.592))
# Bake contact into the fabric only. Local folds stay in place while the arms move.
from mathutils.bvhtree import BVHTree
bpy.context.view_layer.update()
for joint in [o for o in bpy.context.scene.objects if o.type=='EMPTY']:
    if not joint.name.startswith(('Body','Upper','Forearm','Glove','Paddock')):continue
    verts=[];faces=[]
    for part in joint.children:
        n=len(verts)
        verts.extend(part.matrix_world@v.co for v in part.data.vertices)
        faces.extend(tuple(i+n for i in f.vertices) for f in part.data.polygons)
    tree=BVHTree.FromPolygons(verts,faces)
    for part in joint.children:
        mesh=part.data
        if part.data.materials[0]==printmat:continue
        shade=mesh.color_attributes.new(name='Cloth contact',type='BYTE_COLOR',domain='POINT')
        mesh.color_attributes.active_color=shade
        normals=part.matrix_world.to_3x3().inverted().transposed()
        for v in mesh.vertices:
            normal=(normals@v.normal).normalized()
            origin=part.matrix_world@v.co+normal*.0003
            rot=normal.to_track_quat('Z','Y')
            dark=0
            for k in range(16):
                t=(k+.5)/16;angle=2.39996323*k
                ray=Vector((math.sqrt(t)*math.cos(angle),math.sqrt(t)*math.sin(angle),math.sqrt(1-t)))
                distance=tree.ray_cast(origin,rot@ray,.048)[3]
                if distance is not None:dark+=(1-distance/.048)**2
            value=1-.65*dark/16
            shade.data[v.index].color=(value,value,value,1)
out=Path(__file__).resolve().parents[1]/'src/car-assets/scud-driver.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,export_apply=True,export_vertex_color='ACTIVE')
print('Exported',out)
