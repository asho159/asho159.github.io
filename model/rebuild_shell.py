"""Workshop body buck. Blender coordinates are X across, -Y forward, Z up.

The calculated sections are silhouettes inferred from the workshop photographs.
The physical wheel and body datums use the specified dimensions of the car.
"""
from bisect import bisect_right
from math import cos, pi, sin, sqrt

import bpy
from mathutils import Vector

TIP = 1.59825
LENGTH = 1.311
WALL = .0032
DAMPER_JAMB = .649
CROWN_SEAM = 2 / 6

# Longitudinal distance from the tip, half breadth, keel and deck above ground.
# The closely spaced front sections describe a broad chin with a short return.
BUCK = [
    (0.,0.,.234,.234), (.002,.144,.209,.259),
    (.006,.183,.183,.280), (.017,.204,.150,.309),
    (.038,.227,.125,.333), (.077,.244,.106,.363),
    (.138,.260,.094,.398), (.232,.272,.090,.436),
    (.355,.288,.088,.474), (.497,.298,.089,.509),
    (.650,.306,.090,.540), (.812,.311,.092,.562),
    (.965,.312,.095,.578), (1.112,.309,.098,.589),
    (1.234,.301,.100,.592), (LENGTH,.287,.102,.589),
]

# Half-sections traced in elevation and plan. The front has a flat return
# and rounded corners. The cockpit end instead has a broad, shallow deck
# above a tucked wall, with the sill moulded into the skin.
PROW_SECTION = (
    ((0,1),(.33,1),(.61,.986),(.813,.946)),
    ((.813,.946),(.906,.928),(.958,.872),(.989,.797)),
    ((.989,.797),(1.002,.736),(1.001,.630),(1.,.565)),
    ((1.,.565),(.999,.500),(.969,.387),(.950,.278)),
    ((.950,.278),(.931,.169),(.921,.061),(.843,.030)),
    ((.843,.030),(.765,.0),(.33,0),(0,0)),
)
COCKPIT_SECTION = (
    ((0,1),(.37,1),(.71,.992),(.870,.959)),
    ((.870,.959),(.933,.946),(.964,.899),(.981,.818)),
    ((.981,.818),(.998,.737),(.995,.611),(.979,.514)),
    ((.979,.514),(.963,.417),(.941,.310),(.900,.211)),
    ((.900,.211),(.859,.113),(.819,.061),(.754,.034)),
    ((.754,.034),(.610,.003),(.28,0),(0,0)),
)


def transverse(t, longitudinal):
    t = min(max(t, 0.), 1.) * len(PROW_SECTION)
    index = min(int(t), len(PROW_SECTION)-1)
    u = t - index
    basis = ((1-u)**3, 3*u*(1-u)**2, 3*u*u*(1-u), u**3)
    blend = eased(.10, .67, longitudinal)
    return tuple(
        sum((front[k] + (rear[k]-front[k])*blend)*weight
            for front,rear,weight in zip(PROW_SECTION[index], COCKPIT_SECTION[index], basis))
        for k in (0,1)
    )

def eased(start, end, value):
    a = min(max((value - start) / (end - start), 0.), 1.)
    return a*a*(3-2*a)


# The tip is cap-like. Interpolating breadth/height in sqrt(distance) avoids a
# pointed tangent at its apex while still allowing flat cheeks around the chin.
PARAMETERS = tuple(sqrt(row[0]) for row in BUCK)


def gradients(values):
    dx = [b-a for a,b in zip(PARAMETERS, PARAMETERS[1:])]
    d = [(b-a)/s for a,b,s in zip(values,values[1:],dx)]
    slopes = [d[0]]
    for i, (left,right) in enumerate(zip(d,d[1:])):
        if left*right <= 0:
            slopes.append(0.)
        else:
            w1, w2 = 2*dx[i+1]+dx[i], dx[i+1]+2*dx[i]
            slopes.append((w1+w2)/(w1/left + w2/right))
    return slopes + [d[-1]]


SLOPES = tuple(zip(*(gradients(col) for col in list(zip(*BUCK))[1:])))


def section(d):
    u = sqrt(max(0., d))
    i = min(len(BUCK)-2, max(0, bisect_right(PARAMETERS, u)-1))
    h = PARAMETERS[i+1]-PARAMETERS[i]
    s = (u-PARAMETERS[i])/h
    return tuple((1+2*s)*(1-s)**2*a + s*s*(3-2*s)*b
                 + h*(s*(1-s)**2*ma - s*s*(1-s)*mb)
                 for a,b,ma,mb in zip(BUCK[i][1:],BUCK[i+1][1:],SLOPES[i],SLOPES[i+1]))


def point(d, t, sign):
    w, lo, hi = section(d)
    x, z = transverse(t, d)
    # The broad leading shoulder wraps down into a recessed dark chin.
    # Upper and lower returns retreat from the mid-height prow on the same skin.
    nose_blend = eased(0., .035, d) * (1-eased(.083,.302,d))
    # Straight top lip, then more pronounced swept apron corners at the sill.
    aperture_blend = eased(1.01,LENGTH,d)
    rear_sweep = aperture_blend * (.007*(1-eased(.02,.19,t)) + .207*eased(.23,.54,t))
    x -= aperture_blend * .048 * eased(.27,.56,t)
    rounded_corner = .024 * x**4
    upper_return = .021 * eased(.56,1.,z)
    undercut = .042 * (1-eased(.11,.51,z))
    nose_y = nose_blend * (rounded_corner + upper_return + undercut)
    return Vector((sign*w*x, d-TIP+rear_sweep+nose_y, lo+(hi-lo)*z))


def normal(d, t, sign):
    if d < 1.e-9:
        return Vector((0,-1,0))
    along = point(min(d+.00005,LENGTH),t,sign) - point(max(d-.00005,0),t,sign)
    across = point(d, min(1.,t+.00005),sign) - point(d, max(0.,t-.00005),sign)
    n = across.cross(along).normalized() * sign
    if t < 1.e-8 or t > 1-1.e-8:
        n.x = 0.
        n.normalize()
    return n


def bottom_t(d):
    # The cut rises steeply just forward of the spring and then slopes
    # toward the short return above the driver's sill.
    if d <= DAMPER_JAMB:
        return 1.
    _,lo,hi = section(d)
    # The number carrier sits behind the cut. The lower painted rail runs
    # almost level above the pushrod instead of cutting through the sponsors.
    clearance = .343 + .012 * eased(.65,.735,d) * (1-eased(.90,1.19,d))
    height = lo + (clearance-lo) * eased(DAMPER_JAMB,.675,d)
    a,b=0.,1.
    for _ in range(21):
        m=(a+b)*.5
        if lo+(hi-lo)*transverse(m, d)[1] > height:
            a=m
        else:
            b=m
    return (a+b)*.5


def material(name, color, roughness):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color,1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color,1)
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def mesh_object(group,name,vertices,faces,mat,normals=None,uvs=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    if uvs:
        layer = mesh.uv_layers.new(name="Body projections")
        for loop in mesh.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    if normals:
        for polygon in mesh.polygons:
            polygon.use_smooth = True
        mesh.normals_split_custom_set_from_vertices(normals)
    obj = bpy.data.objects.new(name,mesh)
    group.users_collection[0].objects.link(obj)
    obj.parent = group
    mesh.materials.append(mat)
    return obj


SAMPLES = sorted({round(row[0],7) for row in BUCK} |
                 {round(LENGTH*(i/43)**1.5,7) for i in range(44)} |
                 {.622,.638,DAMPER_JAMB,.653,.658,.664,.670,.678,.689,.702,.709,.721})


def make_skin(group, sign, crown, inside, mat):
    vertices, faces, normals, uvs = [],[],[],[]
    prev = None
    # Rear-facing interior includes the cowl underside back to a closed
    # forward section. The closed nose never exposes its inner surface.
    stops = [d for d in SAMPLES if not inside or d >= .622]
    steps = 12 if crown else 19
    for d in stops:
        start,end = (0.,CROWN_SEAM) if crown else (CROWN_SEAM,bottom_t(d))
        row=[]
        for j in range(1 if d==0 else steps+1):
            t = start+(end-start)*j/steps
            n = normal(d,t,sign)
            v = point(d,t,sign)
            # Keep the two UV islands on the same shell station around the
            # rolled nose, where the surface doubles back longitudinally.
            distance = d+(v.y+TIP-d)*eased(.15,.31,d)
            uv = (.5 + v.x/.70,distance/1.38) if crown else (distance/1.54,(v.z-.045)/.55)
            row.append(len(vertices))
            vertices.append(v - n*WALL if inside else v)
            normals.append(-n if inside else n)
            uvs.append(uv)
        if prev:
            for j in range(steps):
                f=(prev[0],row[j+1],row[j]) if len(prev)==1 else (prev[j],prev[j+1],row[j+1],row[j])
                faces.append(f if (sign==1) != inside else f[::-1])
        prev=row
    label = ('Inner' if inside else 'Outer') + (' deck' if crown else ' cheek and nose return') + (' +X' if sign==1 else ' -X')
    return mesh_object(group, label, vertices,faces,mat,normals, None if inside else uvs)


def rim(group, sign, mat):
    verts, faces = [],[]
    cut = [(d,bottom_t(d)) for d in SAMPLES if d>=DAMPER_JAMB]
    last = bottom_t(LENGTH)
    # Rim vertices match both UV islands point-for-point, including the
    # swept cockpit corners where display normals alone cannot close a gap.
    cut += [(LENGTH,last + (CROWN_SEAM-last)*i/25) for i in range(1,26)]
    cut += [(LENGTH,CROWN_SEAM*(1-i/12)) for i in range(1,13)]
    for i,(d,t) in enumerate(cut):
        v,n = point(d,t,sign),normal(d,t,sign)
        verts.extend((v,v-n*WALL))
        if i:
            a=2*i-2
            f=(a,a+2,a+3,a+1)
            faces.append(f if sign<0 else f[::-1])
    mesh_object(group,"Swept carbon cockpit opening edge " + ("+X" if sign==1 else "-X"),verts,faces,mat)


def deck_fixings(group, mat):
    vs,fs=[],[]
    for sign in (-1,1):
        for d,t in [(1.282,.22),(1.257,.375),(.666,.393)]:
            p,n = point(d,t,sign),normal(d,t,sign)
            ex = n.cross(Vector((0,1,0))).normalized()
            ey = n.cross(ex)
            idx = len(vs)
            for ring,r,height in [(0,.0034,.00012),(1,.00285,.0009)]:
                for j in range(10):
                    a=j*2*pi/10
                    vs.append(p+n*height+r*(ex*cos(a)+ey*sin(a)))
            fs.append(tuple(idx+10+j for j in range(10)))
            for j in range(10):
                k=(j+1)%10
                fs.append((idx+j,idx+k,idx+10+k,idx+10+j))
    mesh_object(group,"Flush shell quarter-turn fasteners",vs,fs,mat)


def build(root, gray=False):
    """Build in native Blender axes, inside the existing vehicle root."""
    group = bpy.data.objects.new("Carbon cowl",None)
    root.users_collection[0].objects.link(group)
    group.parent = root
    group["source_views"] = "IMG_0038, IMG_0039, IMG_4710, IMG_4711, IMG_4712, IMG_4714, IMG_4716"
    group["wall_thickness_m"] = WALL
    neutral=(.37,.37,.37)
    crown=material("Carbon crown",neutral if gray else (.026,.030,.033),.33)
    port=material("Carbon port",neutral if gray else (.026,.030,.033),.33)
    starboard=material("Carbon starboard",neutral if gray else (.026,.030,.033),.33)
    inside=material("Carbon aperture inner laminate",neutral if gray else (.014,.018,.021),.66)
    metal=material("Bodywork fastener",neutral if gray else (.12,.14,.15),.38)
    if not gray:
        metal.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value=.7
    for sign,side in ((-1,starboard),(1,port)):
        for inner in (False,True):
            make_skin(group,sign,True,inner,inside if inner else crown)
            make_skin(group,sign,False,inner,inside if inner else side)
        rim(group,sign,inside)
    # Close the unobservable forward cavity behind the apron. This seals the
    # cowl liner so the cockpit camera cannot see the reverse of painted skin.
    close_station = .622
    points = [point(close_station, j/32, 1) - normal(close_station, j/32, 1)*WALL
              for j in range(20)]
    mirrored = [Vector((-v.x, v.y, v.z)) for v in points[:0:-1]]
    ring = points + mirrored
    mesh_object(group, "Forward cowl liner closure", ring, [tuple(range(len(ring)))], inside)
    deck_fixings(group,metal)
    # Low rectangular inspection patch beside the longitudinal SCUD decal.
    for width,depth,raise_by,finish in [(.082,.079,.0011,inside),(.048,.042,.0019,metal)]:
        vs=[];fs=[]
        for i in range(5):
            d=1.068+depth*(i/4-.5)
            for j in range(5):
                x=.012+width*(j/4-.5)
                vs.append((x,d-TIP,section(d)[2]-.135*x*x+raise_by))
                k=len(vs)-1
                if i and j:fs.append((k-6,k-5,k,k-1))
        mesh_object(group,"Taped inspection hatch",vs,fs,finish)
    return group
