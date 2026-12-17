"""Reconstruct the SCUD's visible cockpit, welded chassis and aft electrical package.

Geometry is authored in metres in Blender coordinates (front = -Y). Photo-derived
dimensions describe visible shells only. The model is not an engineering drawing.
"""
from math import cos, pi, sin
import bpy
import bmesh
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt


def surface(name, rgb, metal=0., rough=.42):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value = (*rgb, 1)
    node.inputs['Metallic'].default_value = metal
    node.inputs['Roughness'].default_value = rough
    return mat


def attach(obj, parent):
    parent.users_collection[0].objects.link(obj)
    obj.parent = parent
    return obj


def group(name, parent):
    return attach(bpy.data.objects.new(name, None), parent)


def mesh(name, vertices, faces, mat, parent, smooth=False, bevel=0, uv=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    data.materials.append(mat)
    if bevel:
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2,
                        affect='EDGES', clamp_overlap=True, profile=.5)
        bm.to_mesh(data)
        bm.free()
    if uv:
        layer = data.uv_layers.new(name='UVMap')
        for loop in data.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
    for face in data.polygons:
        face.use_smooth = smooth
    return attach(bpy.data.objects.new(name, data), parent)


def prism(name, outline, offset, mat, parent, bevel=0):
    v = [Vector(p) for p in outline]
    q = Vector(offset)
    if (v[1]-v[0]).cross(v[2]-v[0]).dot(q)<0:
        v.reverse()
    n = len(v)
    faces = [tuple(reversed(range(n))), tuple(range(n,2*n))]
    for i in range(n):
        j = (i+1)%n
        faces.append((i,j,n+j,n+i))
    return mesh(name, v + [p+q for p in v], faces, mat, parent, bevel=bevel)


def block(name, center, dims, mat, parent, bevel=.002):
    x,y,z=center
    a,b,c=(d/2 for d in dims)
    pts=[(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c)]
    return prism(name,pts,(0,0,2*c),mat,parent,bevel)


def sweep(name, path, radii, mat, parent, sides=10, seal=True):
    pts = [Vector(p) for p in path]
    if isinstance(radii, (float,int)):
        radii = [radii]*len(pts)
    verts, faces=[], []
    last_u = None
    for i,(point,r) in enumerate(zip(pts,radii)):
        tangent=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
        if last_u is None:
            ref=min((Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))),key=lambda v:abs(v.dot(tangent)))
            u=tangent.cross(ref).normalized()
        else:
            u=(last_u-last_u.dot(tangent)*tangent).normalized()
        v=tangent.cross(u)
        verts.extend(point+r*(cos(2*pi*j/sides)*u+sin(2*pi*j/sides)*v) for j in range(sides))
        if i:
            k=(i-1)*sides
            for j in range(sides):
                n=(j+1)%sides
                faces.append((k+j,k+n,k+sides+n,k+sides+j))
        last_u=u
    if seal:
        faces += [tuple(reversed(range(sides))),tuple(range(len(verts)-sides,len(verts)))]
    obj=mesh(name,verts,faces,mat,parent,smooth=(sides>6))
    if seal:
        obj.data.polygons[-2].use_smooth = obj.data.polygons[-1].use_smooth = False
    return obj


def bent_path(points, subdivisions=5):
    """Sample a centripetal-style cubic through measured bend landmarks."""
    points=[Vector(p) for p in points]
    result=[]
    for i,(a,b) in enumerate(zip(points,points[1:])):
        before=points[max(0,i-1)]
        after=points[min(len(points)-1,i+2)]
        da=(b-before)*.40
        db=(after-a)*.40
        for j in range(subdivisions):
            t=j/subdivisions
            result.append((1-3*t*t+2*t**3)*a+(3*t*t-2*t**3)*b
                          +t*(1-t)**2*da+t*t*(t-1)*db)
    return result+[points[-1]]


def mount_tab(name, x, y, z, mat, parent):
    outline=[(x,y-.020,z-.012),(x,y+.020,z-.012),
             (x,y+.014,z+.013),(x,y-.007,z+.027)]
    return prism(name,outline,(.004,0,0),mat,parent,.0012)


def sleeve(name, a, b, radius, mat, parent):
    a,b=Vector(a),Vector(b)
    count=max(10,round((a-b).length/.017))
    ts=[0.] ; rs=[radius-.0015]
    for i in range(count):
        ts.extend(((i+.30)/count,(i+.60)/count,(i+.84)/count))
        rs.extend((radius+.00045*sin(i*.88),radius+.0015,radius-.0007))
    ts.append(1.); rs.append(radius-.0015)
    return sweep(name,[a.lerp(b,t) for t in ts],rs,mat,parent,10)


def badge(name, corners, mat, parent):
    # bottom left, bottom right, top right, top left as seen on the printed face.
    return mesh(name,corners,[(0,1,2,3)],mat,parent,uv=[(0,0),(1,0),(1,1),(0,1)])


def yoke(parent, face_material, wrapped_edge, metal):
    """Trace the outer grips and four unequal through-holes from IMG_4714."""
    half=[(0,.059),(.047,.059),(.057,.064),(.073,.078),(.091,.084),(.113,.082),
          (.130,.072),(.143,.052),(.150,.024),(.151,-.010),(.145,-.041),
          (.133,-.071),(.117,-.083),(.094,-.083),(.077,-.079),(.054,-.072),(0,-.072)]
    upper=[(.096,.053),(.110,.050),(.118,.041),(.118,.031),(.111,.025),
           (.092,.025),(.083,.030),(.082,.041),(.087,.050)]
    lower=[(.094,.006),(.112,.006),(.119,-.002),(.117,-.018),(.110,-.039),
           (.101,-.058),(.092,-.063),(.076,-.063),(.071,-.056),(.074,-.041),
           (.079,-.020),(.083,-.002)]
    outer=half+[(-x,z) for x,z in half[-2:0:-1]]
    openings=[upper,lower]+[[(-x,z) for x,z in path[::-1]] for path in (upper,lower)]
    loops=[]
    for path in [outer,*[hole[::-1] for hole in openings]]:
        knots=[Vector(p) for p in path]
        loops.append(bent_path(knots[-1:]+knots+knots[:2],3)[3:-4])
    verts, faces, materials=[],[],[]
    front_rings, rear_rings=[],[]
    # Loops are clockwise on the outside and counterclockwise at the cuts.
    # The front fascia narrows into a rolled edge and a deeper grip thickness.
    ring_profile=[(-.015,.003),(-.011,0.),(.006,0.),(.011,.0016),(.014,.0045)]
    for points in loops:
        start=len(verts)
        n=len(points)
        for depth,inset in ring_profile:
            for i,p in enumerate(points):
                direction=(points[(i+1)%n]-points[i-1]).normalized()
                q=p+inset*Vector((direction.y,-direction.x))
                verts.append((q.x,depth,q.y))
        for r in range(len(ring_profile)-1):
            for i in range(n):
                a=start+r*n+i
                b=start+r*n+(i+1)%n
                faces.append((a,b,b+n,a+n))
                materials.append(1 if r < 2 else 2)
        front_rings.append(list(range(start+(len(ring_profile)-1)*n,start+len(ring_profile)*n)))
        rear_rings.append(list(range(start,start+n)))

    def inside(p, polygon):
        return sum((a.y>p.y)!=(b.y>p.y) and p.x < a.x+(b.x-a.x)*(p.y-a.y)/(b.y-a.y)
                   for a,b in zip(polygon,polygon[1:]+polygon[:1])) % 2

    # Constrained planar triangulation shares the bevel's boundary exactly.
    # Keep only faces inside the outline and outside the actual open grips.
    for rings,flip in ((front_rings,False),(rear_rings,True)):
        indices=[i for ring in rings for i in ring]
        ps=[Vector((verts[i][0],verts[i][2])) for i in indices]
        shape=[]
        edges=[]
        k=0
        for ring in rings:
            n=len(ring)
            shape.append(ps[k:k+n])
            edges.extend((k+i,k+(i+1)%n) for i in range(n))
            k+=n
        out, _, triangles, origin, _, _=delaunay_2d_cdt(ps,edges,[],0,1e-7)
        for tri in triangles:
            center=sum((out[i] for i in tri),Vector((0,0)))/3
            if inside(center,shape[0]) and not any(inside(center,hole) for hole in shape[1:]):
                face=tuple(indices[origin[i][0]] for i in tri)
                faces.append(face if flip else face[::-1])
                materials.append(0)
    obj=mesh('Butterfly yoke | machined perimeter and four open grips',verts,faces,face_material,parent)
    for mat in (wrapped_edge,metal):
        obj.data.materials.append(mat)
    for polygon,index in zip(obj.data.polygons,materials):
        polygon.material_index=index
        polygon.use_smooth=index!=0
    obj.location=(0,-.196,.417)
    obj.rotation_euler.x=.28
    return obj


def webbing(name, centers, width, width_axis, mat, parent):
    path=bent_path(centers,3)
    reference=Vector(width_axis).normalized()
    pts=[]; faces=[]
    for i,point in enumerate(path):
        tangent=(path[min(i+1,len(path)-1)]-path[max(i-1,0)]).normalized()
        axis=(reference-reference.dot(tangent)*tangent).normalized()
        normal=tangent.cross(axis)
        for u,v in ((-1,-1),(1,-1),(1,1),(-1,1)):
            pts.append(point+axis*(u*width*.5)+normal*(v*.0011))
        if i:
            start=(i-1)*4
            faces.extend((start+j,start+(j+1)%4,start+(j+1)%4+4,start+j+4) for j in range(4))
    faces.extend([(3,2,1,0),tuple(range(len(pts)-4,len(pts)))])
    return mesh(name,pts,faces,mat,parent,smooth=True)


def bolt_group(name, positions, direction, radius, mat, parent):
    if not positions:return
    direction=Vector(direction).normalized()
    ref=Vector((0,0,1)) if abs(direction.z)<.85 else Vector((0,1,0))
    u=direction.cross(ref).normalized(); v=direction.cross(u)
    verts=[]; faces=[]
    for p in map(Vector,positions):
        k=len(verts)
        for dep,rad in ((-.0004,radius*.85),(.001,radius),(.002,radius*.77)):
            verts.extend(p+dep*direction+rad*(u*cos(pi*j/3)+v*sin(pi*j/3)) for j in range(6))
        for q in (0,6):
            faces.extend((k+q+j,k+q+(j+1)%6,k+q+6+(j+1)%6,k+q+6+j) for j in range(6))
        faces.append(tuple(range(k+12,k+18)))
    mesh(name,verts,faces,mat,parent)


def build(root,gray=False):
    panels=group('Aluminum side panels',root)
    hoop=group('RollHoop',root)
    seat=group('SeatAndHarness',root)
    case=group('ElectronicsEnclosure',root)
    cover=group('Rear enclosure cover',case)
    drive=group('powertrain',root)
    frame=group('Spaceframe',root)
    charcoal=surface('Graphite powder-coated steel',(.024,.029,.032),.49,.34)
    dark=surface('Satin black moulding',(.018,.020,.023),.07,.58)
    seatmat=surface('Charcoal formed seat',(.046,.049,.053),.07,.57)
    silver=surface('Satin formed aluminium',(.47,.49,.51),.67,.38)
    brushed=surface('Unpainted aluminium sheet',(.57,.59,.60),.65,.36)
    lin=surface('Polished fastener steel',(.60,.62,.63),.77,.30)
    foil=surface('Aluminized insulating wrap',(.79,.83,.87),.61,.29)
    red=surface('Crimson woven harness',(.61,.014,.025),.02,.73)
    belt_tag=surface('Harness adjustment tab',(.95,.43,.014),.02,.63)
    blackwire=surface('Wire insulation',(.013,.015,.018),.02,.58)
    sheath=surface('Ivory wire and nylon ties',(.52,.51,.43),.02,.48)
    bluewire=surface('Blue signal line',(.012,.049,.22),.04,.43)
    orange=surface('Traction cable orange',(.83,.17,.012),.085,.36)
    yellow=surface('Signal lead yellow',(.76,.54,.034),.01,.54)
    gold=surface('Yellow zinc finish',(.49,.33,.15),.65,.36)
    white=surface('Electrical enclosure powder coat',(.83,.84,.84),.25,.32)
    redswitch=surface('Isolation switch red',(.61,.017,.027),.16,.36)
    led=surface('Red tail light lenses',(.94,.075,.035),.09,.27)
    led.node_tree.nodes.get('Principled BSDF').inputs['Emission Color'].default_value=(1,.015,.003,1)
    led.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=.85
    lens=surface('Smoked optical glass',(.054,.122,.181),.82,.11)
    mirror=surface('Inboard mirrors',(.59,.74,.79),.87,.085)
    ink=surface('Yoke inlay',(.75,.77,.80),.29,.29)
    bezel=surface('Lamp anodized surround',(.21,.29,.35),.52,.37)
    rear_livery=surface('SCUD enclosure lid',(.83,.84,.84),.2,.36)
    number=surface('Race number aluminum plate',(.83,.84,.84),.12,.44)
    controls_print=surface('Cockpit switch legend',(.03,.032,.035),.04,.54)
    display=surface('LCD polarizer',(.023,.043,.050),.35,.20)
    blue=surface('Display bezel blue',(.013,.18,.33),.44,.33)
    # The footwell pan is folded at the sides. Upper walls stay entirely below the driver's arms.
    floor=[(-.235,-.64,.099),(.235,-.64,.099),(.255,-.36,.099),(.246,.37,.099),
           (.218,.443,.099),(-.218,.443,.099),(-.246,.37,.099),(-.255,-.36,.099)]
    prism('Riveted footwell and seat floor',floor,(0,0,.007),brushed,frame,.0014)
    for s in (-1,1):
        side='LH' if s<0 else 'RH'
        def sidepoint(y,z,x=.261):
            return (s*x,y,z)
        sweep(side+' exposed lower side rail',[sidepoint(-1.065,.133,.194),sidepoint(-.585,.117,.233),
            sidepoint(-.31,.103,.246),sidepoint(.356,.108,.246),sidepoint(.89,.134,.177)],.012,charcoal,frame)
        sweep(side+' upper sill rail',[sidepoint(-.735,.324,.227),sidepoint(-.40,.342,.261),
            sidepoint(.324,.344,.261),sidepoint(.382,.319,.247)],.014,charcoal,frame)
        sleeve(side+' cockpit sill insulation',sidepoint(-.095,.344,.261),sidepoint(.271,.344,.261),.0178,foil,frame)
        sweep(side+' forward bulkhead diagonal',[sidepoint(-.910,.145,.195),sidepoint(-.433,.337,.25)],.0115,charcoal,frame)
        sweep(side+' rear cradle lower stay',[sidepoint(.297,.310,.245),sidepoint(.918,.139,.188)],.012,charcoal,frame)
        # Three pieces follow the photographed tray: the forward number
        # carrier, the folded floor wall, and the recessed rear service case.
        def skin_point(y,z,offset=0.):
            x=.252+.031*(z-.105)-.018*max(0.,(-y-.437)/.159)
            return sidepoint(y,z,x+offset)
        port_outline=[(-.597,.127),(-.571,.300),(-.530,.333),(-.329,.335),
                      (-.303,.320),(-.297,.119),(-.330,.107),(-.544,.110)]
        prism(side+' forward number carrier',[skin_point(y,z) for y,z in port_outline],
              (s*.005,0,0),silver,panels,.0015)
        centre_outline=[(-.311,.144),(-.317,.302),(-.299,.326),(.210,.329),(.253,.317),
                        (.263,.277),(.119,.277),(.086,.243),(.049,.139),(-.266,.119)]
        prism(side+' central folded shear panel',[skin_point(y,z,.009) for y,z in centre_outline],
              (s*.004,0,0),brushed,panels,.0015)
        foot=[(-.305,.120),(-.270,.115),(.048,.134),(.065,.144),(.029,.144),(-.270,.127)]
        prism(side+' folded lower skin flange',[skin_point(y,z,.009) for y,z in foot],
              (-s*.017,0,.0015),silver,panels)
        rim=[(-.298,.326,-.018),(-.298,.326,.013),(.210,.329,.013),(.210,.329,-.018)]
        prism(side+' folded sill return',[skin_point(y,z,x) for y,z,x in rim],
              (0,0,.003),silver,panels,.001)
        # A narrow gusset carries the front coilover. Open sight lines reveal
        # the spring and wishbone legs between it and the back of the shell.
        prism(side+' triangulated damper tower web',[
              sidepoint(-.855,.182,.186),sidepoint(-.768,.326,.215),
              sidepoint(-.687,.327,.219),sidepoint(-.715,.265,.210),
              sidepoint(-.801,.180,.185)],(s*.005,0,0),dark,frame,.0011)
        sweep(side+' damper upper clevis tube',[sidepoint(-.728,.350,.205),sidepoint(-.728,.350,.274)],
              .0086,charcoal,frame)
        sweep(side+' first sill diagonal',[sidepoint(-.575,.286,.234),sidepoint(-.300,.123,.243)],
              .010,charcoal,frame)
        for y,z,x in ((-.922,.277,.214),(-.609,.274,.226),(-.618,.139,.233)):
            sweep(side+' front wishbone saddle',[sidepoint(y-.011,z,x-.004),
                  sidepoint(y+.013,z,x+.004)],.009,charcoal,frame,10)
            bolt_group(side+' bulkhead fastener',[sidepoint(y,z+.006,x+.007)],(s,0,0),.004,lin,frame)
        boxface=[(.081,.127),(.118,.238),(.151,.260),(.334,.260),(.365,.135),(.344,.119)]
        prism(side+' recessed service-bay surround',[sidepoint(y,z,.232) for y,z in boxface],
              (s*.007,0,0),dark,panels,.002)
        cover_outline=[(.154,.133),(.157,.225),(.167,.247),(.325,.248),(.334,.140),(.320,.128)]
        prism(side+' separate riveted service lid',[sidepoint(y,z,.242) for y,z in cover_outline],
              (s*.005,0,0),silver,panels,.002)
        block(side+' hinged service latch',sidepoint(.267,.228,.251),(.011,.018,.028),lin,panels,.002)
        for y in (.153,.357):
            sweep(side+' enclosure support lug',[sidepoint(y,.137,.233),sidepoint(y,.139,.259)],
                  .009,charcoal,frame,9)
        plate=[(-.568,.116),(-.318,.115),(-.318,.328),(-.550,.329)]
        if s<0: plate=[plate[i] for i in (1,0,3,2)]
        badge(side+' race number',[skin_point(y,z,.0062) for y,z in plate],number,panels)
        bolt_group(side+' forward carrier rivets',[skin_point(y,z,.0058) for y,z in
                 ((-.565,.155),(-.524,.325),(-.320,.323),(-.316,.122),(-.541,.119))],(s,0,0),.0028,lin,panels)
        bolt_group(side+' central panel rivets',[skin_point(y,z,.0137) for y,z in
                 ((-.290,.309),(-.218,.314),(-.102,.315),(.006,.318),(.193,.315),
                  (-.248,.133),(-.128,.139),(.037,.149),(.104,.263))],(s,0,0),.0028,lin,panels)
        bolt_group(side+' service lid rivets',[sidepoint(y,z,.2476) for y,z in
                  ((.166,.146),(.174,.235),(.318,.145),(.321,.234))],(s,0,0),.0028,lin,panels)
        # Main-hoop lower legs broaden at the sill, then lean back toward the crown.
        lower_hoop=sidepoint(.323,.349,.245)
        sleeve(side+' hoop thermal sleeve',sidepoint(.324,.370,.242),sidepoint(.352,.721,.178),.0205,foil,hoop)
        base=[sidepoint(.278,.338,.239),sidepoint(.354,.331,.245),
              sidepoint(.399,.359,.241),sidepoint(.341,.418,.227)]
        prism(side+' folded main-hoop foot',[p for p in base],(s*.008,0,0),silver,hoop,.0016)
        sweep(side+' hoop to floor tie',[lower_hoop,sidepoint(.369,.177,.223)],.011,charcoal,frame)
        bolt_group(side+' hoop foot bolts',[sidepoint(.327,.368,.247),sidepoint(.357,.348,.250)],
                   (s,0,0),.0051,lin,hoop)
        stay=[sidepoint(.359,.852,.145),sidepoint(.519,.672,.153),
              sidepoint(.673,.411,.184),sidepoint(.907,.176,.192)]
        sweep(side+' rear diagonal brace',bent_path(stay,4),.0125,charcoal,hoop,12)
        mount_tab(side+' rear stay clevis',s*.188,.906,.180,silver,hoop)
        bolt_group(side+' rear stay pin',[sidepoint(.905,.177,.193)],(s,0,0),.0053,lin,hoop)
        sweep(side+' lower spaceframe diagonal',[sidepoint(.383,.322,.238),sidepoint(.931,.151,.176)],.011,charcoal,frame)
        gusset=[sidepoint(.348,.730,.165),sidepoint(.360,.852,.144),
                sidepoint(.410,.792,.151),sidepoint(.461,.727,.161)]
        prism(side+' main hoop and stay junction gusset',gusset,(s*.006,0,0),silver,hoop,.0014)
        bolt_group(side+' junction bolts',[sidepoint(.373,.798,.154),sidepoint(.427,.744,.167)],(s,0,0),.0041,lin,hoop)
        # Both triangular gussets in the track photos have a rotary cutoff.
        sweep('Rotary isolation collar',[sidepoint(.395,.760,.156),sidepoint(.395,.760,.174)],.022,lin,hoop,16)
        sweep('Red hoop isolation cap',[sidepoint(.395,.760,.173),sidepoint(.395,.760,.183),
              sidepoint(.395,.760,.186)],[.021,.021,.018],redswitch,hoop,18)
        for j in range(3):
            angles=[2*pi*j/3+.24*k for k in range(7)]
            sweep('Rotary direction mark',[sidepoint(.395+.013*cos(a),.760+.013*sin(a),.1863)
                  for a in angles],.0014,white,hoop,5)
        # The small triangular electrical decal follows the lean of the tube.
        decal=[sidepoint(y,z,x) for y,z,x in [(.360,.783,.163),(.371,.828,.153),(.406,.783,.163)]]
        prism('Blue electrical decal',decal,(s*.001,0,0),bluewire,hoop)
        flash=[(.374,.818),(.386,.818),(.379,.805),(.389,.805),(.373,.786),(.378,.799),(.370,.799)]
        prism('Electrical flash',[sidepoint(y,z,.165-(z-.783)*.22) for y,z in flash],(s*.001,0,0),white,hoop)
        for t in (0.06,.925):
            a,b=Vector(sidepoint(.324,.370,.242)),Vector(sidepoint(.352,.721,.178))
            sweep('Sleeve clamp',[a.lerp(b,t),a.lerp(b,t+.026)],.0224,lin,hoop,12)
        for y in (-.06,.235):
            sweep('Sill insulation band',[sidepoint(y,.344),sidepoint(y+.008,.344)],.0196,lin,frame,12)
        # Inboard footwell skin spreads toward the shoulder rails. The folded
        # top and sill rail are visible separately around the open cockpit.
        inner=[sidepoint(-.493,.121,.168),sidepoint(-.195,.118,.206),
               sidepoint(.327,.121,.218),sidepoint(-.464,.345,.229),
               sidepoint(-.171,.302,.245),sidepoint(.304,.318,.239)]
        inner_faces=[(0,1,4,3),(1,2,5,4),(9,10,7,6),(10,11,8,7)]
        rim=(0,1,2,5,4,3)
        inner_faces.extend((b,a,a+6,b+6) for a,b in zip(rim,rim[1:]+rim[:1]))
        mesh(side+' tapered inside cockpit cheek',inner+[(x+s*.002,y,z) for x,y,z in inner],
             [face if s<0 else face[::-1] for face in inner_faces],silver,seat)
        sweep(side+' inboard cockpit cheek return',inner[3:],.004,silver,seat)
        sweep(side+' cockpit inner diagonal',[sidepoint(-.415,.361,.214),
              sidepoint(-.207,.196,.191),sidepoint(.010,.127,.214)],.0095,charcoal,frame)
        sweep(side+' cabin loom',[sidepoint(-.420,.385,.210),sidepoint(-.373,.203,.216),
             sidepoint(-.284,.146,.220),sidepoint(-.130,.132,.226),sidepoint(.258,.129,.220)],.006,blackwire,seat)
        sweep(side+' cabin signal wire',[sidepoint(-.407,.357,.204),sidepoint(-.358,.199,.213),
             sidepoint(-.28,.152,.217),sidepoint(-.09,.137,.218)],.0019,yellow,seat,6)
    arch=[(-.246,.322,.346),(-.211,.335,.531),(-.176,.351,.722),
          (-.140,.364,.865),(-.100,.387,.969),(-.054,.397,1.021),
          (0,.400,1.032),(.054,.397,1.021),(.100,.387,.969),
          (.140,.364,.865),(.176,.351,.722),(.211,.335,.531),(.246,.322,.346)]
    sweep('Continuous bent main roll hoop',bent_path(arch,5),.0145,charcoal,hoop,14)
    sweep('Head restraint support crossbar',[(-.174,.355,.727),(.174,.355,.727)],.010,charcoal,hoop)
    block('Head restraint mounting plate',(0,.351,.712),(.182,.011,.143),silver,hoop,.006)
    block('Black head restraint cushion',(0,.329,.690),(.157,.042,.153),dark,hoop,.012)
    sweep('Camera saddle',[(-.021,.400,1.032),(.021,.400,1.032)],.016,charcoal,hoop,12)
    sweep('Camera mount post',[(0,.400,1.045),(0,.401,1.070)],.0065,charcoal,hoop,10)
    for z in (1.051,1.067):
        sweep('Camera swivel',[(-.012,.401,z),(.012,.401,z)],.007,dark,hoop,10)
        bolt_group('Pivot pin',[(.012,.401,z)],(1,0,0),.003,lin,hoop)
    block('Roll hoop camera body',(0,.401,1.092),(.061,.031,.042),dark,hoop,.004)
    block('Action camera rear screen',(0,.417,1.092),(.052,.002,.032),lens,hoop,.0006)
    block('Action camera lens hood',(.013,.383,1.094),(.029,.009,.031),charcoal,hoop,.003)
    sweep('Forward camera lens',[(.013,.379,1.094),(.013,.376,1.094)],.012,dark,hoop,16)
    sweep('Lens coating',[(.013,.376,1.094),(.013,.375,1.094)],.0095,lens,hoop,16)
    sweep('Camera tally',[(-.017,.386,1.102),(-.017,.384,1.102)],.0024,redswitch,hoop,8)
    # Run the camera lead down the back of the hoop and secure at the bends.
    loom=[(.008,.416,1.071),(.016,.417,1.044),(.065,.411,1.016),
          (.107,.401,.957),(.145,.381,.850),(.150,.431,.789),(.157,.531,.664),(.139,.546,.628)]
    sweep('Action camera lead',bent_path(loom,4),.0023,blackwire,hoop,7)
    for i in (2,3,5):
        point=Vector(loom[i])
        sweep('Cable tie', [point,point+(Vector(loom[i+1])-point).normalized()*.006],.0034,sheath,hoop,7)
    # The black moulded tub covers the rear half of the cockpit.
    # The alloy floor and lower column remain visible ahead of its front lip.
    rows=[(-.151,.144,.104,.012),(-.133,.140,.148,.026),(-.101,.134,.176,.046),
          (-.049,.130,.194,.064),(.017,.133,.203,.070),(.073,.145,.201,.065),
          (.120,.168,.196,.062),(.161,.199,.186,.049),(.187,.231,.172,.036),
          (.200,.258,.153,.026),(.210,.279,.132,.016),(.214,.287,.096,.008)]
    verts=[]; faces=[]
    for i,(y,z,w,rim) in enumerate(rows):
        for j in range(17):
            t=(j-8)/8
            verts.append((w*t,y-.010*(abs(t)**3),z+rim*abs(t)**2.7))
        if i:
            for j in range(16):
                a=(i-1)*17+j
                faces.append((a,a+1,a+18,a+17))
    # Give the moulded shell a reverse skin and join its rolled perimeter.
    outer_count=len(verts)
    verts.extend((x,y,z-.004) for x,y,z in verts[:outer_count])
    faces.extend(tuple(outer_count+j for j in reversed(face)) for face in faces[:])
    edge=list(range(17))+list(range(33,outer_count,17))
    edge+=list(range(outer_count-2,outer_count-18,-1))+list(range(outer_count-34,0,-17))
    faces.extend((a,a+outer_count,b+outer_count,b) for a,b in zip(edge,edge[1:]+edge[:1]))
    mesh('Double-skinned low bucket shell',verts,faces,seatmat,seat,smooth=True)
    for s in (-1,1):
        sweep('Rolled seat edge',[(s*w,y-.010,z+r) for y,z,w,r in rows],.0035,dark,seat)
    for s in (-1,1):
        bolt_group('Bucket mounting rivets',[(s*.145,.102,.182),(s*.156,.156,.224),
                  (s*.145,.194,.274)],(0,0,1),.0033,lin,seat)
    for z_offset in (.0,.018):
        block('Footwell transverse return rib',(0,-.276,.110+z_offset),(.385,.021,.011),
              silver,seat,.0012)
    # Brushed aluminium reclined firewall with a second folded flange at either edge.
    firewall=[(-.226,.359,.143),(.226,.359,.143),(.223,.376,.336),(.135,.408,.673),
              (.110,.408,.710),(-.110,.408,.710),(-.135,.408,.673),(-.223,.376,.336)]
    prism('Tapered aluminium firewall',firewall,(0,.006,0),brushed,seat,.002)
    tray=[(-.190,.233,.117),(.190,.233,.117),(.211,.355,.158),(-.211,.355,.158)]
    prism('Exposed sloped heel panel aft of bucket',tray,(0,0,.003),brushed,seat,.0008)
    sweep('Upper harness cross tube',[(-.198,.349,.390),(.198,.349,.390)],.010,charcoal,hoop,12)
    for s in (-1,1):
        sweep('Firewall folded edge',[(s*.226,.358,.151),(s*.222,.376,.336),(s*.135,.407,.670)],.0043,silver,seat)
        mount_tab('Shoulder belt anchor clevis',s*.139,.341,.372,lin,hoop)
        sweep('Shoulder belt anchor pin',[(s*.120,.338,.373),(s*.163,.338,.373)],.004,lin,hoop,10)
        webbing('Suspended shoulder harness',[(s*.146,.340,.379),(s*.146,.285,.343),
                (s*.134,.240,.305),(s*.112,.212,.307),(s*.098,.142,.246),
                (s*.067,.076,.195),(s*.045,.011,.169)],.041,(1,0,0),red,seat)
        webbing('Arched lap harness',[(s*.207,.039,.154),(s*.188,.046,.205),(s*.161,.041,.223),
                (s*.127,.019,.205),(s*.079,.002,.178),(s*.024,-.019,.171)],.045,(0,1,0),red,seat)
        block('Shoulder belt metal adjuster',(s*.144,.280,.342),(.049,.014,.009),lin,seat,.002)
        webbing('Looped yellow harness pull tab',[(s*.143,.268,.337),(s*.144,.251,.343),
                (s*.137,.240,.322),(s*.136,.253,.317)],.025,(1,0,0),belt_tag,seat)
        bolt_group('Lower belt eye anchor bolt',[(s*.213,.043,.153)],(1 if s>0 else -1,0,0),.005,lin,seat)
    sweep('Harness centre buckle',[(0,-.018,.165),(0,-.018,.181)],.025,lin,seat,16)
    sweep('Harness release knob',[(0,-.018,.181),(0,-.018,.190)],.020,dark,seat,16)
    for direction in (-1,1):
        block('Outer harness tongue',(direction*.031,-.015,.172),(.022,.025,.005),lin,seat,.001)
        block('Harness sewn backing patch',(direction*.105,.105,.175),(.036,.050,.002),red,seat,.001)
    webbing('Crotch belt',[(0,-.029,.174),(.012,-.092,.153),(.013,-.166,.121),(.013,-.209,.115)],.037,(1,0,0),red,seat)
    # Dashboard and its controls sit behind the opening at the rear edge of the front cowl.
    prism('Recessed black instrument bulkhead',[(-.185,-.363,.307),(.185,-.363,.307),
          (.183,-.363,.452),(.148,-.363,.481),(-.148,-.363,.481),(-.183,-.363,.453)],
          (0,.004,0),dark,seat,.0012)
    sweep('Recessed dashboard cross tube',[(-.228,-.339,.456),(.228,-.339,.456)],.010,charcoal,seat)
    prism('Left emergency-stop switch pod',[(.125,-.330,.439),(.211,-.316,.445),
          (.213,-.331,.494),(.126,-.344,.498)],(0,.007,0),dark,seat,.0018)
    prism('Right independent toggle panel',[(-.221,-.298,.426),(-.098,-.314,.429),
          (-.095,-.335,.493),(-.223,-.318,.484)],(0,.008,0),dark,seat,.0018)
    badge('Dashboard switch legend',[(-.100,-.301,.436),(-.220,-.286,.432),
          (-.222,-.306,.482),(-.097,-.323,.490)],controls_print,seat)
    for name,center,dims,mat in [
        ('Display cradle',(.002,-.353,.485),(.173,.022,.117),charcoal),
        ('Display blue aluminium bezel',(.002,-.339,.485),(.159,.008,.108),blue),
        ('Display silver retaining rim',(.002,-.334,.485),(.146,.004,.097),lin),
        ('Recessed display glass',(.002,-.331,.485),(.136,.004,.087),display),
    ]:
        obj=block(name,(0,0,0),dims,mat,seat,.0019)
        obj.location=center
        obj.rotation_euler.x=.17
    sweep('E-stop locking ring',[(.174,-.323,.467),(.174,-.312,.467)],.020,lin,seat,20)
    sweep('Red mushroom emergency stop',[(.174,-.317,.467),(.174,-.308,.467),
          (.174,-.300,.467),(.174,-.297,.467)],[.013,.013,.019,.017],redswitch,seat,24)
    for j in range(3):
        arc=[2*pi*j/3+.22*k for k in range(8)]
        sweep('Stop switch arrow',[(.174+.013*cos(a),-.2965,.467+.013*sin(a)) for a in arc],
              .0011,white,seat,5)
    for x,y in ((-.146,-.313),(-.178,-.309),(-.210,-.304)):
        sweep('Toggle retaining nut',[(x,y,.452),(x,y+.020,.452)],.0065,lin,seat,6)
        sweep('Polished toggle lever',[(x,y+.018,.452),(x,y+.029,.458)],.0024,lin,seat,8)
    sweep('Amber ignition bezel',[(-.117,-.324,.474),(-.117,-.304,.474)],.010,lin,seat,16)
    sweep('Amber ignition lens',[(-.117,-.306,.474),(-.117,-.300,.474)],.0048,gold,seat,12)
    sweep('Recessed reset button',[(-.116,-.311,.447),(-.116,-.299,.447)],.0071,blackwire,seat,14)
    for s in (-1,1):
        support=[(s*.113,-.330,.501),(s*.080,-.286,.464),(s*.029,-.249,.399)]
        sweep('Visible dashboard brace',support,.0065,charcoal,seat,10)
        sweep('Steering rack end',[(s*.047,-.342,.258),(s*.207,-.350,.254)],.008,lin,seat,10)
        for ring in range(7):
            x=.061+ring*.01
            sweep('Rubber rack bellows',[(s*x,-.341,.258),(s*(x+.004),-.341,.258)],.014,dark,seat,10)
        harness_wire=[(s*.188,-.308,.437),(s*.211,-.303,.319),(s*.217,-.249,.175),
                      (s*.224,-.049,.137),(s*.230,.212,.141)]
        sweep('Cockpit corrugated harness route',bent_path(harness_wire),.0055,blackwire,seat,8)
        sweep('Colour-coded cockpit signal wire',bent_path([(x-s*.009,y,z+.003) for x,y,z in harness_wire]),.0018,bluewire,seat,6)
        for y in (-.198,-.059,.066,.191):
            sweep('Nylon loom tie',[(s*.215,y,.137),(s*.229,y,.139)],.0024,sheath,seat,8)
        # Small inset mirrors sit up against the carbon lip on angled stalks.
        sweep('Cockpit mirror foot',[(s*.209,-.354,.552),(s*.187,-.327,.515)],.006,dark,seat)
        for name,depth,dims,finish in [
            ('Inboard mirror housing',0,(.103,.012,.047),dark),
            ('Inboard mirror trim',.006,(.097,.003,.042),lin),
            ('Inboard mirror glass',.008,(.094,.003,.039),mirror)]:
            obj=block(name,(0,0,0),dims,finish,seat,min(.004,dims[1]*.44))
            obj.location=(s*(.188-.24*depth),-.322+depth,.522)
            obj.rotation_euler=(.12,s*.09,s*.245)
    steering=yoke(seat,seatmat,charcoal,silver)
    bolts=[(-.027,.036),(.027,.036),(-.026,-.044),(.026,-.044),(-.051,-.004),(.051,-.004)]
    for x,z in bolts:
        sweep('Recessed socket seat',[(x,.0137,z),(x,.0146,z)],.0057,blackwire,steering,8)
    bolt_group('Steering face hex fasteners',[(x,.0145,z) for x,z in bolts],(0,1,0),.0039,lin,steering)
    badge('SCUD yoke emblem',[(.040,.0146,-.014),(-.040,.0146,-.014),
          (-.040,.0146,.0058),(.040,.0146,.0058)],ink,steering)
    sweep('Machined steering quick-release flange',[(0,-.207,.414),(0,-.220,.410),
          (0,-.233,.406),(0,-.251,.401)],[.029,.028,.018,.017],gold,seat,18)
    sweep('Quick-release locking ring',[(0,-.228,.408),(0,-.236,.406)],.024,gold,seat,18)
    sweep('Visible steering shaft',[(0,-.245,.402),(0,-.270,.304),(0,-.311,.261)],
          .009,silver,seat,14)
    sweep('Steering column lower bearing',[(0,-.269,.290),(0,-.279,.273),(0,-.284,.266)],
          [.020,.019,.016],charcoal,seat,18)
    block('Slotted steering rack bracket',(0,-.300,.168),(.064,.051,.032),silver,seat,.002)
    sweep('Exposed lower column universal joint',[(0,-.306,.263),(0,-.319,.259),(0,-.339,.258)],
          [.013,.012,.010],lin,seat,12)
    # Aft box sits on a sloped carrier, with its printed lid facing the rear of the car.
    rear_bottom=Vector((0,.868,.370))
    rear_top=Vector((0,.603,.671))
    tangent=(rear_top-rear_bottom).normalized()
    n=Vector((0,tangent.z,-tangent.y))
    xdir=Vector((1,0,0))
    def lid(u,v,w=0):
        return rear_bottom.lerp(rear_top,v)+u*xdir+w*n
    footprint=[lid(-.212,0),lid(.212,0),lid(.212,1),lid(-.212,1)]
    prism('Rear electrical folded case',footprint,-.048*n,white,case,.003)
    prism('Electrical case perimeter gasket',[p+.001*n for p in footprint],.003*n,dark,case,.001)
    prism('Rear case powder coated lid',[lid(-.211,.002,.005),lid(.211,.002,.005),lid(.211,.998,.005),lid(-.211,.998,.005)],
          .003*n,white,cover,.001)
    badge('Rear electrical enclosure | SCUD print',[lid(.206,.013,.0083),lid(-.206,.013,.0083),
          lid(-.206,.988,.0083),lid(.206,.988,.0083)],rear_livery,cover)
    bolt_group('Rear box cover screws',[lid(u,v,.0089) for u,v in
               ((-.196,.048),(-.155,.202),(-.161,.369),(.028,.132),(.196,.949),(-.197,.951))],n,.0031,lin,cover)
    for v in (.018,.984):
        lip=[lid(-.213,v-.012,.003),lid(.213,v-.012,.003),
             lid(.213,v+.012,.003),lid(-.213,v+.012,.003)]
        prism('SCUD lid folded edge flange',lip,.0056*n,white,cover,.0007)
    for sign in (-1,1):
        def wall(v,w,dx=0.):
            return lid(sign*(.212+dx),v,w)
        for v in (.115,.495,.878):
            cheek=[wall(v-.046,-.042),wall(v+.046,-.042),wall(v+.046,.007),wall(v-.046,.007)]
            prism('Lid toggle catch',cheek,(sign*.005,0,0),white,case,.001)
            sweep('Hinge pin',[wall(v-.038,-.016,.005),wall(v+.038,-.016,.005)],.004,lin,case,8)
            bolt_group('Catch screw',[wall(v,-.031,.005)],(sign,0,0),.0031,lin,case)
        sweep('Upper coilover rocker arm',[(sign*.193,.795,.342),(sign*.146,.873,.318),
              (sign*.125,.944,.291)],.011,charcoal,frame,8)
        for x,y,z in ((.193,.795,.342),(.146,.873,.318)):
            sweep('Rocker pivot boss',[(sign*x,y-.009,z),(sign*x,y+.009,z)],.014,dark,frame,10)
            bolt_group('Rocker pivot',[(sign*x,y+.009,z)],(0,1,0),.007,lin,frame)
        # A relay, spring lock and service connector along the exposed edges.
        sweep('Lid support to cradle',[lid(sign*.176,.111,-.048),
              (sign*.170,.848,.297)],.008,silver,frame,9)
        for color,k in [(bluewire,0),(yellow,1),(blackwire,2)]:
            points=[wall(.918,-.033,k*.003+.005),wall(.812,-.032,k*.004+.007),
                    wall(.652,-.038,k*.005+.023),wall(.437,-.017,k*.003+.010),
                    wall(.242,-.021,k*.004+.014),(sign*.181,.835,.333+k*.004)]
            sweep('Lid signal breakout',bent_path(points,3),.0019,color,case,6)
        for v in (.79,.46,.255):
            sweep('Loom saddle',[wall(v,-.044,.018),wall(v,-.008,.018)],.0026,sheath,case,6)
    # The horizontally projecting red key is visible beside the SCUD enclosure.
    sweep('Isolation key barrel',[lid(-.206,.553,-.021),lid(-.247,.553,-.021)],.012,dark,case,12)
    sweep('Key shaft',[lid(-.247,.553,-.021),lid(-.266,.553,-.021)],.006,redswitch,case,10)
    sweep('T handle',[lid(-.266,.477,-.021),lid(-.266,.629,-.021)],.008,redswitch,case,8)
    sweep('Key tether',bent_path([lid(-.266,.477,-.021),lid(-.273,.366,-.033),
          lid(-.240,.331,-.071),lid(-.219,.397,-.046)],4),.0016,sheath,case,6)
    # The cut-off, top cable rail and a compact exposed module sit in the
    # space between the lid and the sloped firewall.
    tray=[lid(-.187,.91,-.057),lid(.187,.91,-.057),lid(.187,.99,-.162),lid(-.187,.99,-.162)]
    prism('Upper exposed electronics shelf',tray,(0,0,.004),brushed,case,.001)
    block('Black upper isolation module',(-.062,.491,.611),(.103,.054,.025),blackwire,case,.003)
    block('Exposed signal terminal block',(.037,.534,.625),(.057,.021,.017),dark,case,.002)
    for x in (.016,.030,.044,.058):
        bolt_group('Signal terminal screw',[(x,.534,.635)],(0,0,1),.003,lin,case)
    sweep('Rear case feed-through connector',[(.110,.556,.616),(.110,.550,.643)],.0128,lin,case,12)
    bonnet_loom=[(.061,.536,.628),(.103,.516,.642),(.150,.505,.639),
                  (.180,.533,.619),(.210,.573,.577),(.224,.615,.512)]
    sweep('Orange power lead over the enclosure',bent_path(bonnet_loom,4),.007,orange,case,10)
    sweep('Upper loop yellow marker',[(.139,.507,.642),(.157,.508,.639)],.008,belt_tag,case,10)
    sweep('Exposed loop on upper electronics shelf',bent_path([(-.116,.518,.607),(-.061,.529,.620),
          (-.024,.509,.601),(-.009,.480,.614)],3),.0026,blackwire,case,8)
    pale_lead=[(-.030,.833,.350),(-.035,.884,.330),(-.018,.927,.339),
               (.016,.961,.334),(.039,.969,.311)]
    sweep('White rear branch from lid rail',bent_path(pale_lead,4),.0027,sheath,case,8)
    # Rear view: paired leads along the lamp carrier, central support and spring stays.
    block('Lamp carrier spine',(0,.960,.338),(.039,.021,.058),bezel,frame,.002)
    bolt_group('Lamp stay bolts',[(0,.971,.349),(0,.971,.326)],(0,1,0),.004,lin,frame)
    for i,coat in enumerate((redswitch,bluewire)):
        sweep('Lamp feed',bent_path([(.176,.931,.294),(.148,.969,.300+i*.007),
              (.122,.975,.294+i*.007),(.103,.973,.277+i*.007)],3),.0019,coat,case,6)
    for s in (-1,1):
        sweep('Guard retaining strap',[(s*.058,.919,.160),(s*.067,.942,.117),
              (s*.067,.963,.105)],.005,charcoal,frame,8)
        sweep('Rear sleeve crimp',[(s*.125,.956,.290),(s*.132,.956,.290)],.0124,lin,frame,12)
        sweep('Rear cradle collar',[(s*.173,.949,.271),(s*.173,.948,.299)],.014,lin,frame,10)
        bolt_group('Cradle end bolts',[(s*.173,.948,.297)],(0,0,1),.006,redswitch,frame)
    block('Aft loom junction block',(-.174,.599,.542),(.049,.052,.023),dark,case,.003)
    # The folded high-voltage switch rail is only on the driver's right.
    rail=[(-.220,.350,.455),(-.220,.54,.454),(-.220,.541,.534),(-.220,.371,.526)]
    prism('Isolation switch carrier',rail,(-.004,0,0),silver,case,.001)
    prism('Carrier return lip',[(-.224,.371,.526),(-.224,.541,.534),
          (-.173,.541,.534),(-.173,.371,.526)],(0,0,.003),lin,case)
    for y in (.399,.454):
        sweep('Toggle collars',[(-.221,y,.502),(-.235,y,.502)],.012,dark,case,12)
        sweep('Red disconnect handle',[(-.235,y+.014,.504),(-.235,y-.019,.500)],.007,redswitch,case,9)
        sweep('Braided switch line',bent_path([(-.233,y,.497),(-.231,y-.013,.476),
              (-.204,y,.445),(-.200,y+.077,.421)],3),.0026,blackwire,case,6)
    for x,y,z,size in [(-.2245,.506,.490,.024),(-.2476,.242,.186,.034)]:
        def decal_point(u,v,h):
            return (x-h,y+size*u,z+size*v)
        for scale,offset,material in [(1,.0001,dark),(.86,.0005,yellow)]:
            tri=[decal_point(u*scale,v*scale,offset) for u,v in [(-1,-.70),(1,-.70),(0,.99)]]
            prism('Electrical warning triangle',tri,(-.0003,0,0),material,case)
        pts=[(-.08,.55),(.17,.55),(-.04,.08),(.16,.08),(-.16,-.47),(-.03,-.06),(-.17,-.06)]
        prism('Electrical warning stroke',[decal_point(u,v,.001) for u,v in pts],(-.0003,0,0),dark,case)
    # Curved insulated feed and yellow tags on top of the firewall.
    sweep('Battery feed to isolation rail',bent_path([(-.126,.405,.615),(-.176,.421,.589),
          (-.194,.454,.531),(-.184,.504,.435),(-.159,.544,.393)],4),.0068,orange,case,9)
    for s in (-1,1):
        loom=[(s*.110,.536,.652),(s*.163,.538,.633),(s*.202,.560,.567),
              (s*.213,.563,.439),(s*.183,.659,.343),(s*.121,.803,.330)]
        sweep('Rear electronics loom',bent_path(loom),.0052,blackwire,case,9)
        signal=[(s*.076,.566,.661),(s*.136,.548,.673),(s*.190,.547,.636),
                (s*.215,.612,.570),(s*.205,.746,.427),(s*.143,.857,.327)]
        sweep('Separate low-voltage harness',bent_path(signal),.0025,sheath,case,7)
        for y,z in ((.546,.648),(.61,.537),(.724,.373)):
            sweep('Harness retention band',[(s*.175,y,z),(s*.187,y,z)],.0032,dark,case,8)
        tab=[lid(s*.169,.09,-.056),lid(s*.236,.09,-.056),
             lid(s*.231,.162,-.057),lid(s*.174,.185,-.058)]
        prism('Slotted lower enclosure mounting ear',tab,.005*n,silver,case,.001)
        sweep('Enclosure tubular carrier',[(s*.196,.863,.249),(s*.196,.826,.341),(s*.172,.558,.641)],.009,charcoal,case)
        prism('Folded electronics carrier side cheek',[(s*.194,.841,.276),(s*.194,.769,.318),
               (s*.194,.801,.388),(s*.194,.847,.352)],(s*.006,0,0),silver,case,.0017)
        bolt_group('Carrier side cheek bolts',[(s*.201,.814,.313),(s*.201,.827,.354)],(s,0,0),.0046,lin,case)
        for v in (.132,.924):
            bolt_group('Enclosure bracket captive bolt',[lid(s*.217,v,-.047)],n,.005,lin,case)
        lead=[(s*.202,.827,.345),(s*.201,.887,.346),(s*.169,.925,.322),
              (s*.116,.934,.290),(s*.084,.966,.273)]
        sweep('Tail assembly wiring run',bent_path(lead,4),.0035,blackwire,case,8)
        # Two independent motor housings sit along the rear axle with fin edges on their outer barrels.
        sweep('Independent rear drive motor',[(s*.035,.765,.205),(s*.154,.765,.205)],
              [.080,.080],charcoal,drive,24)
        for j in range(4):
            x=.052+j*.024
            sweep('Cooling annulus',[(s*x,.765,.205),(s*(x+.004),.765,.205)],.082,dark,drive,18)
        sweep('Motor outer drive flange',[(s*.145,.765,.205),(s*.165,.765,.205)],.043,silver,drive,16)
        # Finned controller by the rear corner of the battery side enclosure.
        block('Traction controller end plate',(s*.232,.440,.205),(.038,.136,.168),dark,drive,.004)
        block('Brushed heatsink backplane',(s*.252,.440,.205),(.009,.130,.164),silver,drive,.001)
        for j in range(20):
            center=.440+.019*(j/19-.5)
            block('Controller cooling fin',(s*.261,center,.129+j*.008),(.015,.110,.0019),brushed,drive,0)
        for y in (.383,.494):
            sweep('Heatsink edge rail',[(s*.269,y-.009,.125),(s*.269,y+.010,.284)],.0047,silver,drive,8)
        block('Controller phase terminal strip',(s*.230,.457,.288),(.037,.095,.012),dark,drive,.001)
        bolt_group('Controller cap fasteners',[(s*.266,y,z) for y in (.385,.495) for z in (.131,.282)],(s,0,0),.004,lin,drive)
        for j in range(3):
            offset=j*.015
            path=[(s*(.144+offset),.548,.532-j*.012),(s*(.169+offset),.548,.463),
                  (s*(.197+offset),.541,.366),(s*(.209+offset),.529,.281),
                  (s*(.197+offset),.532,.192),(s*(.172+offset),.576,.154-j*.006),
                  (s*(.150+offset),.624,.166-j*.008),(s*(.130+offset),.682,.208),(s*(.103+offset),.714,.223)]
            sweep('Orange phase lead | pack to drive',bent_path(path,3),.0065,orange,drive,8)
            sweep('Crimped traction cable terminal',[path[0],(path[0][0],path[0][1],path[0][2]+.016)],.008,lin,drive,10)
        sweep('Rear cable saddle across phase leads',[(s*.186,.539,.347),(s*.225,.533,.343)],.004,blackwire,drive,9)
        sweep('Rear cradle upright',[(s*.173,.957,.102),(s*.173,.948,.301),(s*.184,.832,.331)],.0105,charcoal,frame)
        sweep('Rear chassis triangulation',[(s*.173,.954,.112),(s*.212,.707,.293),(s*.190,.525,.321)],.010,charcoal,frame)
    # The exposed wishbone joints are carried on welded outriggers. Their
    # bolt centres match the independent suspension links in rebuild_wheels.
    for s in (-1,1):
        for y,inner_x in ((.603,.212),(.922,.174)):
            for z,x,name in ((.139,.226,'lower'),(.274,.215,'upper')):
                sweep('Rear '+name+' suspension carrier',[(s*inner_x,y,z-.008),(s*x,y,z)],
                      .010,charcoal,frame,10)
                mount_tab('Stamped rear wishbone clevis',s*(x-.004),y,z,lin,frame)
            sweep('Rear suspension gusset tie',[(s*inner_x,y,.132),(s*inner_x,y,.273)],
                  .010,charcoal,frame,10)
    for y in (.603,.922):
        sweep('Rear suspension upper crossbrace',[(-.175,y,.262),(0,y,.270),(.175,y,.262)],
              .009,charcoal,frame,10)

    # Gold-toned guard, tail lamp and welded rear cradle are exposed in the rear reference.
    for z in (.110,.290):
        sweep('Rear cradle crossmember',[(-.173,.956,z),(.173,.956,z)],.011,charcoal,frame,12)
    guardpath=[(-.064,.879,.255),(-.064,.898,.250),(-.064,.917,.225),(-.064,.924,.185),
               (-.064,.921,.152),(-.064,.910,.126),(-.064,.893,.108)]
    verts=[]; faces=[]
    for i,(x,y,z) in enumerate(guardpath):
        verts += [(x,y,z),(-x,y,z)]
        if i: faces.append((2*i-2,2*i-1,2*i+1,2*i))
    mesh('Rolled transmission guard',verts,faces,gold,drive,True)
    block('Tail-lamp bracket',(0,.969,.279),(.223,.027,.077),bezel,frame,.003)
    block('Tail-lamp backing',(0,.985,.281),(.204,.026,.065),dark,frame,.003)
    for z in (.254,.308):
        block('Tail-lamp bezel lip',(0,.99875,z),(.210,.006,.009),bezel,frame,.001)
    for s in (-1,1):
        block('Tail-lamp end plates',(s*.099,.998,.281),(.013,.007,.052),bezel,frame,.0009)
        block('Rear lamp bracket tab',(s*.084,.966,.322),(.024,.012,.026),bezel,frame,.001)
        bolt_group('Lamp mount screw',[(s*.084,.973,.325)],(0,1,0),.004,lin,frame)
        for z in (.258,.306):
            bolt_group('Lamp lens screw',[(s*.099,.9995,z)],(0,1,0),.0026,lin,frame)
    # Lens array is recessed inside the bezel. The bezel defines the specified rear station.
    block('Tail-lamp ruby lens',(0,1.000,.281),(.183,.002,.047),redswitch,frame,.0007)
    vertices=[]; faces=[]
    for i in range(16):
        for j in range(5):
            x=(i-7.5)*.0111; z=.281+(j-2)*.0085; k=len(vertices)
            vertices += [(x-.0047,1.0015,z-.0031),(x-.0047,1.0015,z+.0031),
                         (x+.0047,1.0015,z+.0031),(x+.0047,1.0015,z-.0031)]
            faces.append((k,k+1,k+2,k+3))
    mesh('Tail-lamp emitter cells',vertices,faces,led,frame)
    # The loose lap belts and latch on the empty seat are stowed while
    # the driver wears the articulated harness. Keep them separately selectable.
    belts=group("LooseHarness",seat)
    for part in list(seat.children):
        if part.name.startswith(("Suspended shoulder", "Arched lap", "Shoulder belt metal",
                "Looped yellow", "Harness centre", "Harness release", "Outer harness",
                "Harness sewn", "Crotch belt")):
            part.parent=belts
    return panels,hoop,seat,case,drive,frame
