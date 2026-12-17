"""Rebuild the editable Stage 1 bodywork from the archived v10 vehicle."""
from bisect import bisect_right
from math import cos, pi, sin, sqrt
from pathlib import Path
from tarfile import open as open_tar
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector


MODEL_DIR = Path(__file__).resolve().parent
TIP_Z = 1.59825
WALL = .003
PAINT_END = .081
WHEEL_CUT_START = .548
CHIN_END = .606
SHOULDER_ANGLE = .97
SILL_ANGLE = 2.32

# Distance aft of the nose, half-width, underside, upper surface, opening angle.
# Plan view uses IMG_4716/4711; elevation and the cowl cut use IMG_0039/4710.
# Section depths and edge radii are inferred from IMG_0038/4712/4714.
STATIONS = (
    (0,     0,    .205, .205, pi),
    (.007, .089, .180, .235, pi),
    (.017, .138, .162, .258, pi),
    (.031, .178, .145, .280, pi),
    (.052, .211, .129, .305, pi),
    (.081, .233, .115, .327, pi),
    (.121, .251, .102, .351, pi),
    (.175, .267, .093, .377, pi),
    (.248, .280, .086, .408, pi),
    (.335, .291, .082, .438, pi),
    (.435, .301, .082, .466, pi),
    (.548, .311, .083, .492, pi),
    (.581, .313, .084, .499, 2.86),
    (.606, .315, .084, .504, SILL_ANGLE),
    (.636, .317, .085, .510, 1.77),
    (.678, .319, .086, .518, 1.50),
    (.722, .321, .087, .524, 1.40),
    (.756, .321, .087, .529, 1.32),
    (.787, .321, .088, .533, 1.27),
    (.823, .319, .089, .537, 1.24),
    (.865, .316, .090, .541, 1.23),
    (.923, .311, .091, .543, 1.33),
    (1.005,.303, .092, .543, 1.40),
    (1.085,.295, .093, .538, 1.38),
    (1.144,.286, .094, .532, 1.29),
    (1.181,.279, .095, .524, 1.21),
    (1.202,.272, .096, .515, 1.17),
)
LENGTH = STATIONS[-1][0]
END = sqrt(LENGTH)
KEYS = [sqrt(station[0]) for station in STATIONS]
VALUES = [station[1:] for station in STATIONS]


def blend(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = max(0., min(1., (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def station_tangents(values):
    spacing = [right - left for left, right in zip(KEYS, KEYS[1:])]
    slopes = [(right - left) / step for left, right, step in zip(values, values[1:], spacing)]
    result = [slopes[0]]
    for previous, following, before, after in zip(slopes, slopes[1:], spacing, spacing[1:]):
        if previous * following <= 0:
            result.append(0.)
        else:
            a, b = 2 * after + before, after + 2 * before
            result.append((a + b) / (a / previous + b / following))
    return result + [slopes[-1]]


TANGENTS = list(zip(*(station_tangents(column) for column in zip(*VALUES))))


def section(u):
    i = max(0, min(len(KEYS) - 2, bisect_right(KEYS, u) - 1))
    length = KEYS[i + 1] - KEYS[i]
    t = (u - KEYS[i]) / length
    t2, t3 = t * t, t * t * t
    return tuple(
        a * (2*t3 - 3*t2 + 1) + b * (3*t2 - 2*t3)
        + length * (m0 * (t3 - 2*t2 + t) + m1 * (t3 - t2))
        for a, b, m0, m1 in zip(VALUES[i], VALUES[i+1], TANGENTS[i], TANGENTS[i+1])
    )


def position(u, angle):
    width, keel, crown, _ = section(u)
    c, s = cos(angle), sin(angle)
    distance = u * u
    # The nose has fuller upper corners and a tighter belly than a circular section.
    plan = s * (1 + (.105 + .095*smoothstep(.18, .60, distance)) * s*s*c)
    arch = c * (1 + (.265 + .115*smoothstep(.12, .80, distance) - .055*c) * s*s)
    # The edge is swept rearwards at the shoulders to follow the cockpit cut.
    lip_sweep = .074 * smoothstep(.89, LENGTH, distance) * smoothstep(.52, 1.23, abs(angle))
    # Car axes are +Y up, +Z forward. Blender uses +Z up, -Y forward.
    return Vector((width * plan, -(TIP_Z - distance - lip_sweep),
                   keel + (crown - keel) * (1 + arch) * .5))


def surface_normal(u, angle):
    if not u:
        return Vector((0, -1, 0))
    longitudinal = position(min(END, u + .00012), angle) - position(max(0., u - .00012), angle)
    circumferential = position(u, angle + .00025) - position(u, angle - .00025)
    return circumferential.cross(longitudinal).normalized()


SAMPLES = sorted(set(KEYS) | {END * i/50 for i in range(51)})


def rows(start, end):
    a, b = sqrt(start), sqrt(end)
    return [a] + [u for u in SAMPLES if a + .0000001 < u < b - .0000001] + [b]


def create_mesh(cowl, name, points, faces, material, uv=None, normal=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    if uv:
        layer = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
    if normal:
        for face in mesh.polygons:
            face.use_smooth = True
        mesh.normals_split_custom_set_from_vertices(normal)
    obj = bpy.data.objects.new(name, mesh)
    cowl.users_collection[0].objects.link(obj)
    obj.parent = cowl
    mesh.materials.append(bpy.data.materials[material])
    return obj


def strip(cowl, name, samples, count, angle_range, material, paint_uv=None, inset=0.):
    points, normals, uvs, faces = [], [], [], []
    previous = []
    for u in samples:
        a, b = angle_range(section(u)[3])
        collapsed = u == 0 or b - a < 1e-8
        current = []
        for slot in range(1 if collapsed else count + 1):
            across = .5 if collapsed else slot / count
            angle = blend(a, b, across)
            normal = surface_normal(u, angle)
            point = position(u, angle) - normal * inset
            current.append(len(points))
            points.append(point)
            normals.append(-normal if inset else normal)
            if paint_uv:
                uvs.append(paint_uv(u, across, point))
        if previous:
            for col in range(count):
                if len(previous) == 1:
                    face = (previous[0], current[col+1], current[col])
                elif collapsed:
                    face = (previous[col], previous[col+1], current[0])
                else:
                    face = (previous[col], previous[col+1], current[col+1], current[col])
                faces.append(face[::-1] if inset else face)
        previous = current
    return create_mesh(cowl, name, points, faces, material, uvs, normals)


def rim(cowl, name, parameters):
    points = []
    for u, angle in parameters:
        p = position(u, angle)
        points.extend((p, p - WALL * surface_normal(u, angle)))
    faces = [(i, i+2, i+3, i+1) for i in range(0, len(points)-2, 2)]
    create_mesh(cowl, name, points, faces, "Finish 6")


def fit_dash_liner(cowl):
    # Dark inner return ahead of the dash, visible from the cockpit and rear view.
    # It meets the shell from the inside and leaves the driver aperture untouched.
    u = sqrt(1.061)
    points, faces = [], []
    for i in range(23):
        angle = blend(-1.11, 1.11, i / 22)
        top = position(u, angle) - surface_normal(u, angle) * (WALL + .00025)
        foot = top.copy()
        foot.x *= .94
        foot.y += .025
        foot.z = blend(.384, .399, abs(i / 11 - 1))
        points.extend((top, foot))
        if i:
            a = 2 * i - 2
            faces.append((a, a+1, a+3, a+2))
    create_mesh(cowl, "Inner dashboard return", points, faces, "Finish 6")


def fit_fasteners(cowl):
    points, faces = [], []
    for sign in (-1, 1):
        for distance, angle in ((1.183, .80), (1.169, 1.07), (.904, 1.28), (.430, 1.72)):
            u, angle = sqrt(distance), angle * sign
            p, n = position(u, angle), surface_normal(u, angle)
            local_x = n.cross(Vector((0, 0, 1))).normalized()
            local_y = n.cross(local_x)
            base = len(points)
            for height, radius in ((-.0003, .0039), (.0011, .0037), (.0020, .0028)):
                for i in range(8):
                    t = i*pi/4
                    points.append(p + n*height + radius*(cos(t)*local_x + sin(t)*local_y))
            for ring in (0, 8):
                for i in range(8):
                    a, b = base + ring + i, base + ring + (i+1)%8
                    faces.append((a, b, b+8, a+8))
            faces.append(tuple(range(base+16, base+24)))
    create_mesh(cowl, "Cowl flush fasteners", points, faces, "Finish 8")


def build():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    with TemporaryDirectory() as folder, open_tar(MODEL_DIR / "gcs30-backup-v10.tar.gz") as archive:
        baseline = Path(folder) / "baseline.glb"
        baseline.write_bytes(archive.extractfile("src/car-assets/gcs30.glb").read())
        bpy.ops.import_scene.gltf(filepath=str(baseline), merge_vertices=False)
        bpy.ops.file.pack_all()

    cowl = bpy.data.objects["Carbon cowl"]
    for child in tuple(cowl.children):
        bpy.data.objects.remove(child, do_unlink=True)
    nose, shell = rows(0, PAINT_END), rows(PAINT_END, LENGTH)
    chin = rows(PAINT_END, CHIN_END)
    full_shell, full_chin = nose + shell[1:], nose + chin[1:]

    def paint_span(u):
        return (u*u - PAINT_END) / (LENGTH - PAINT_END)

    def nose_uv(u, across, p):
        v = max(0., min(1., .5 + (p.z - .203) / .095))
        return .5 + p.x / .47, v

    crown = lambda limit: (-SHOULDER_ANGLE, SHOULDER_ANGLE)
    strip(cowl, "Nose crown", nose, 24, crown, "open-cowl-face", nose_uv)
    strip(cowl, "Upper cowl", shell, 24, crown, "open-cowl-top",
          lambda u, across, p: (across, paint_span(u)))
    strip(cowl, "Inside upper cowl", full_shell, 24, crown, "Finish 2", inset=WALL)

    for side, label in ((-1, "Right"), (1, "Left")):
        def signed(a, b):
            return (a, b) if side > 0 else (-b, -a)

        def flank(limit):
            return signed(SHOULDER_ANGLE, min(SILL_ANGLE, limit))

        def lower(limit):
            return signed(SILL_ANGLE, limit)

        def flank_uv(u, across, p):
            d = paint_span(u)
            return (d, 1-across) if side > 0 else (1-d, across)

        strip(cowl, f"Nose shoulder {label}", nose, 14, flank, "open-cowl-face", nose_uv)
        strip(cowl, f"Nose underside {label}", nose, 8, lower, "open-cowl-face", nose_uv)
        strip(cowl, f"Cowl flank {label}", shell, 14, flank, f"open-cowl-{label.lower()}", flank_uv)
        strip(cowl, f"Chin {label}", chin, 8, lower, "chin",
              lambda u, across, p: (1-paint_span(u), 1-across if side > 0 else across))
        strip(cowl, f"Inside flank {label}", full_shell, 14, flank, "Finish 2", inset=WALL)
        strip(cowl, f"Inside chin {label}", full_chin, 8, lower, "Finish 2", inset=WALL)
        rim(cowl, f"Suspension aperture {label}",
            [(u, side*section(u)[3]) for u in rows(WHEEL_CUT_START, LENGTH)])

    rear_angle = section(END)[3]
    angles = [-rear_angle]
    for a, b, count in ((-rear_angle, -SHOULDER_ANGLE, 14),
                        (-SHOULDER_ANGLE, SHOULDER_ANGLE, 24),
                        (SHOULDER_ANGLE, rear_angle, 14)):
        angles.extend(blend(a, b, i/count) for i in range(1, count+1))
    rim(cowl, "Cockpit cut edge", [(END, a) for a in angles])
    fit_dash_liner(cowl)
    fit_fasteners(cowl)
    root = bpy.data.objects["GCS-30"]
    root["bodywork_revision"] = "stage1-nose-cowl"
    root["geometry_source"] = "IMG_0038/0039/0041/4710/4711/4712/4714/4716; hidden sections inferred."
    bpy.context.scene.unit_settings.system = "METRIC"

    bpy.ops.object.select_all(action="DESELECT")
    upper = bpy.data.objects["Upper cowl"]
    upper.select_set(True)
    bpy.context.view_layer.objects.active = upper
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active.region_3d
                view.view_rotation = Vector((3.8, -5.6, 2.1)).to_track_quat("Z", "Y")
                view.view_location = Vector((0., -.32, .44))
                view.view_distance = 3.9
                area.spaces.active.overlay.show_floor = False
                area.spaces.active.shading.color_type = "MATERIAL"

    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(MODEL_DIR / "gcs30-stage1.blend"), compress=True)


if __name__ == "__main__":
    build()
