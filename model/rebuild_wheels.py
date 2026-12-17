"""GCS-30 dry slicks, wheels, independent uprights and double wishbones.
Dimensions in metres. X is the axle, Blender -Y is the driving direction.
"""
from math import sin, cos, pi
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

TAU = 2*pi
RIM_SECTORS = 48
ROOT = Path(__file__).resolve().parent.parent


def material(name, color, metal, rough):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    return m


def group(name, parent, pos=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = pos
    obj.empty_display_size = .035
    return obj


class Part:
    """A component can combine disconnected fabricated pieces of the same material."""
    def __init__(self):
        self.v, self.f = [], []

    def ring(self, coords):
        start = len(self.v)
        self.v.extend(coords)
        return list(range(start, len(self.v)))

    def stitch(self, a, b):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            self.f.append((a[i], a[j], b[j], b[i]))

    def axial(self, stations, sides=RIM_SECTORS, sign=1, center=(0,0,0), closed=True):
        x, y, z = center
        rings = [self.ring([(x + sign*d, y+r*cos(TAU*i/sides), z+r*sin(TAU*i/sides))
                            for i in range(sides)]) for d, r in stations]
        for a,b in zip(rings, rings[1:]):
            self.stitch(a,b)
        if closed:
            self.stitch(rings[-1], rings[0])
        return rings

    def rod(self, a, b, rad, steps=10, end_rad=None):
        a,b=Vector(a),Vector(b)
        axis=(b-a).normalized()
        perp=axis.orthogonal().normalized()
        cross=axis.cross(perp).normalized()
        rings=[self.ring([p + r*(perp*cos(TAU*i/steps)+cross*sin(TAU*i/steps))
                         for i in range(steps)]) for p,r in [(a,rad),(b,rad if end_rad is None else end_rad)]]
        self.stitch(*rings)
        self.f.extend([rings[0][::-1],rings[1]])

    def pipe(self, points, r, n=7):
        rings=[]
        last=None
        for i,p in enumerate(points):
            axis=(points[min(len(points)-1,i+1)]-points[max(0,i-1)]).normalized()
            direction=axis.orthogonal().normalized() if last is None else (last-axis.dot(last)*axis).normalized()
            cross=axis.cross(direction)
            rings.append(self.ring([p+r*(direction*cos(TAU*j/n)+cross*sin(TAU*j/n)) for j in range(n)]))
            last=direction
        for a,b in zip(rings,rings[1:]):
            self.stitch(a,b)
        self.f.extend([rings[0][::-1],rings[-1]])

    def object(self,name,parent,mat,smooth=True,sidewall=None):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.v,[],self.f)
        mesh.update()
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent=parent
        mesh.materials.append(mat)
        for poly in mesh.polygons:
            poly.use_smooth=smooth and len(poly.vertices)==4
        if sidewall:
            layer=mesh.uv_layers.new(name="Sidewall photograph")
            for loop in mesh.loops:
                _,y,z=mesh.vertices[loop.vertex_index].co
                layer.data[loop.index].uv=(.5+sidewall*y/.403,.5+z/.403)
        return obj


def spun(name, parent, mat, stations, side, segments=RIM_SECTORS):
    p=Part()
    p.axial(stations,segments,side)
    return p.object(name,parent,mat)


def front_wheel_center(parent, side, mat):
    # The fronts use a black drilled centre plate rather than open rear spokes.
    profile=bpy.data.curves.new('Front wheel drilled centre profile','CURVE')
    profile.dimensions='2D'
    profile.fill_mode='BOTH'
    profile.extrude=.004
    profile.bevel_depth=.0012
    profile.bevel_resolution=1

    def add_loop(points):
        spline=profile.splines.new('POLY')
        spline.points.add(len(points)-1)
        for point,(y,z) in zip(spline.points,points):
            point.co=(y,z,0,1)
        spline.use_cyclic_u=True

    add_loop([(.128*cos(TAU*i/48),.128*sin(TAU*i/48)) for i in range(48)])
    for pocket in range(12):
        theta=TAU*pocket/12
        hole=[]
        for i in range(8):
            a=-TAU*i/8
            radius=.072+.011*cos(a)
            tangent=.008*sin(a)
            hole.append((radius*cos(theta)-tangent*sin(theta),radius*sin(theta)+tangent*cos(theta)))
        add_loop(hole)

    cutter=bpy.data.objects.new('Front wheel plate construction',profile)
    bpy.context.collection.objects.link(cutter)
    bpy.context.view_layer.update()
    mesh=bpy.data.meshes.new_from_object(cutter.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    for v in mesh.vertices:
        u,w,t=v.co
        v.co=(side*(.017+t),side*u,w)
    bpy.data.objects.remove(cutter,do_unlink=True)
    bpy.data.curves.remove(profile)
    center=bpy.data.objects.new('Drilled front centre plate',mesh)
    bpy.context.collection.objects.link(center)
    center.parent=parent
    mesh.materials.append(mat)


def rear_spokes(parent, side, mat):
    p=Part()
    # The rear has a deeply recessed hub. Spokes sweep out towards the
    # bead seat, with a soft centre ridge and wider radii at both ends.
    sections=[(.034,.028,.004),(.052,.025,.006),(.072,.020,.011),
              (.092,.017,.021),(.111,.023,.040),(.130,.034,.055)]
    for idx in range(5):
        rings=[]
        for radius,w,depth in sections:
            ang=TAU*idx/5 + (radius-.03)*.60
            cy,sz=cos(ang),sin(ang)
            outline=[(-.6*w,.003),(0,.006),(.6*w,.003),(w,-.003),(.9*w,-.014),(-.85*w,-.014),(-w,-.003)]
            rings.append(p.ring([(side*(depth+dx),radius*cy-t*sz,radius*sz+t*cy) for t,dx in outline]))
        for a,b in zip(rings,rings[1:]):
            p.stitch(a,b)
        p.f.extend([rings[0][::-1],rings[-1]])
    return p.object("Five cast rear spokes",parent,mat)


def shock(parts, lower, upper):
    a,b=Vector(lower),Vector(upper)
    axis=b-a
    perp=axis.orthogonal().normalized()
    cross=axis.normalized().cross(perp)
    parts["alloy"].rod(a,b,.007,12)
    parts["arm"].rod(a+axis*.24,a+axis*.84,.014,14)
    parts["anodized"].rod(a+axis*.86,a+axis*.97,.011,12)
    parts["alloy"].rod(a+axis*.90,a+axis*.95,.015,10)
    for t in (.26,.85):
        parts["steel"].rod(a+axis*t,a+axis*(t+.029),.019,16)
    pts=[]
    for i in range(54):
        t=i/53
        theta=TAU*7*t
        pts.append(a+axis*(.293+t*.556)+.0165*(perp*cos(theta)+cross*sin(theta)))
    parts["spring"].pipe(pts,.0026,6)


def build(root,gray=False):
    wheels=group("wheels",root)
    suspension=group("Suspension",root)
    mats={
        "rubber":material("Hoosier R20 | dry rubber",(.033,.031,.029),.02,.79),
        "black":material("Wheel | satin black paint",(.012,.013,.016),.49,.26),
        "steel":material("Wheel | mill steel",(.31,.32,.315),.77,.35),
        "alloy":material("Wheel | machined aluminium",(.52,.53,.50),.84,.28),
        "anodized":material("Damper | blue adjuster",(.013,.10,.24),.62,.34),
        "arm":material("Wishbones | black oxide",(.039,.044,.044),.54,.37),
        "spring":material("Damper | spring steel",(.073,.070,.071),.64,.35),
        "brass":material("Valve | brass",(.38,.246,.074),.74,.34)}
    for end,front,ypos in [('Front',True,-.765),('Rear',False,.765)]:
        wall=material(end+" | sidewall marking",(.03,.03,.03),.01,.76)
        if not gray:
            image=bpy.data.images.load(str(ROOT/'model/textures'/f'{end.lower()}-sidewall.jpg'),check_existing=True)
            image.pack()
            tex=wall.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image=image
            wall.node_tree.links.new(tex.outputs['Color'],wall.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
        for key,s in [('Left',-1),('Right',1)]:
            corner=end+key
            steer=group('Steer'+corner,wheels,(s*.541,ypos,.205))
            spin=group('Spin'+corner,steer)
            # Half-width exactly .084 at the sidewall bulge, tread radius .205.
            tread=Part()
            tread.axial([(.0763,.140),(.071,.129),(-.071,.129),(-.078,.134),(-.083,.153),(-.084,.172),(-.081,.185),
                (-.076,.195),(-.067,.201),(-.054,.204),(-.035,.205),(.035,.205),
                (.054,.204),(.067,.201),(.076,.195),(.080,.186),(.0809,.1845)],64,s,closed=False)
            tread.object("Slick | "+corner,spin,mats["rubber"])
            decal=Part()
            decal.axial([(.0763,.140),(.0822,.149),(.084,.161),(.0839,.17),
                         (.082,.181),(.0809,.1845)],64,s,closed=False)
            decal.object("Lettered sidewall | "+corner,spin,wall,True,s)
            spun("Bead seats and rim | "+corner,spin,mats["black"],[
                (-.074,.132),(-.069,.138),(-.064,.137),(-.059,.130),(-.030,.125),
                (.013,.124),(.055,.132),(.073,.139),(.076,.136),
                (.073,.131),(.055,.125),(.016,.119),(-.074,.126)],s)
            if front:
                front_wheel_center(spin,s,mats["black"])
            else:
                rear_spokes(spin,s,mats["black"])
            shift=.0 if front else -.037
            spun("Hub face | "+corner,spin,mats["alloy"] if front else mats["black"],
                [(d+shift,r) for d,r in [(.009,.021),(.022,.046),(.034,.056),(.044,.053),
                (.047,.049),(.047,.029),(.051,.024),(.051,.021)]],s,32)
            spun("Axle cap | "+corner,spin,mats["steel"],
                [(d+shift,r) for d,r in [(.038,.023),(.056,.022),(.059,.019),(.059,.010),(.038,.010)]],s,24)
            hardware,bolts=Part(),Part()
            # Machined recess around the axle bore and socket wells between the studs.
            hardware.axial([(.058+shift,.018),(.060+shift,.017),(.060+shift,.010),(.058+shift,.009)],24,s)
            if front:
                wells=Part()
                for i in range(4):
                    a=TAU*(i+.5)/4
                    axis=(0,.037*cos(a),.037*sin(a))
                    hardware.axial([(.046,.010),(.048,.009),(.048,.0075),(.046,.0075)],12,s,axis)
                    wells.rod((s*.046,*axis[1:]),(s*.0474,*axis[1:]),.0076,12)
                wells.object('Front hub recesses',spin,mats['black'],False)
            for i in range(4):
                a=TAU*i/4
                at=(s*shift,.038*cos(a),.038*sin(a))
                bolts.axial([(.046,.010),(.060,.010),(.063,.008),(.063,.0035),(.046,.0035)],6,s,at)
                hardware.axial([(.046,.013),(.049,.013),(.050,.009),(.046,.009)],10,s,at)
                hardware.rod((s*(shift+.060),*at[1:]),(s*(shift+(.073 if front else .065)),*at[1:]),.0039,8)
            if front:
                for i in range(16):
                    a=TAU*i/16+pi/16
                    hardware.axial([(.021,.0043),(.027,.0043),(.028,.0015),(.021,.0015)],6,s,(0,.105*cos(a),.105*sin(a)))
            hardware.object("Rim hardware | "+corner,spin,mats['alloy'],False)
            bolts.object("Four wheel nuts | "+corner,spin,mats['steel'],False)
            valve=Part()
            valve.rod((s*.023,-.111,.049),(s*.052,-.107,.05),.0038)
            valve.rod((s*.050,-.107,.050),(s*.058,-.106,.05),.0028)
            valve.object("Inflation valve | "+corner,spin,mats['brass'])
            # Rotor and brake hat rotate, caliper/knuckle follow steering only.
            spun("Brake disc | "+corner,spin,mats["steel"],[(-.057,.064),(-.057,.106),(-.052,.107),(-.051,.065)],s,48)
            spun("Rotor bell | "+corner,spin,mats["black"],[(-.053,.067),(-.048,.073),(-.035,.058),(-.025,.031),(-.051,.028)],s,32)
            block=Part()
            knots=[(-.034,.048),(-.038,.078),(-.019,.100),(.013,.107),(.031,.093),(.025,.073),(.003,.059)]
            r=[block.ring([(s*x,y,z) for y,z in knots]) for x in [-.068,-.046]]
            block.stitch(*r)
            block.f.extend([r[0][::-1],r[1]])
            block.object("Cast brake caliper | "+corner,steer,mats["alloy"],False)
            knuckle=Part()
            hull=[(-.025,-.064),(.015,-.063),(.031,.005),(.020,.065),(-.011,.077),(-.023,.034)]
            r=[knuckle.ring([(s*x,y,z) for y,z in hull]) for x in [-.096,-.078]]
            knuckle.stitch(*r)
            knuckle.f.extend([r[0][::-1],r[1]])
            knuckle.object("Steering upright | "+corner,steer,mats["steel"],False)
            assembly=group("Corner links | "+corner,suspension)
            parts={name:Part() for name in ("arm","steel","alloy","anodized","spring")}
            for level,inner,out in [(.139,.226,(.451,.143)),(.274,.215,(.453,.275))]:
                for dy in [-.162,.157]:
                    a=(s*inner,ypos+dy,level)
                    b=(s*out[0],ypos,out[1])
                    parts["arm"].rod(a,b,.0068,10)
                    parts["steel"].rod((s*.433,ypos+dy*.065,out[1]),b,.0073,10)
                    parts["steel"].rod((s*inner,ypos+dy-.009,level),(s*inner,ypos+dy+.009,level),.010,10)
            # Steering/toe link behind hub, mounted to inboard rack/bulkhead.
            tie_inner=(s*.214,ypos+.073,.202)
            tie_outer=(s*.452,ypos+.053,.212)
            parts["alloy"].rod(tie_inner,tie_outer,.0048,10)
            for x,y,z in (tie_inner,tie_outer):
                parts["steel"].rod((x,y,z-.009),(x,y,z+.008),.008,8)
            for h in (.143,.275):
                parts["steel"].rod((s*.449,ypos,h-.012),(s*.449,ypos,h+.012),.010,8)
                parts["alloy"].rod((s*.449,ypos,h+.011),(s*.449,ypos,h+.016),.008,6)
            if front:
                shock(parts,(s*.342,ypos-.014,.152),(s*.273,ypos+.037,.350))
            else:
                shock(parts,(s*.404,ypos+.032,.289),(s*.186,ypos+.030,.343))
            hose=[Vector((s*.219,ypos+.097,.282)),Vector((s*.275,ypos+.089,.296)),
                  Vector((s*.338,ypos+.066,.313)),Vector((s*.413,ypos+.031,.289)),
                  Vector((s*.443,ypos+.013,.263))]
            parts["arm"].pipe(hose,.0022,6)
            if not front:
                parts["steel"].rod((s*.11,ypos,.205),(s*.457,ypos,.205),.0105,14)
                for cx in [.162,.399]:
                    rings=[(cx-.037,.013)]+[(cx-.03+i*.006,.032 if i%2 else .022) for i in range(11)]+[(cx+.037,.013)]
                    parts["arm"].axial(rings,12,s,(0,ypos,.205))
                    for d in (-.036,.033):
                        parts["alloy"].rod((s*(cx+d),ypos,.205),(s*(cx+d+.004),ypos,.205),.016,10)
            for name,p in parts.items():
                if p.v:
                    p.object(corner+' | '+name,assembly,mats[name])
