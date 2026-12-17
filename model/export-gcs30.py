"""Validate the Blender master and export a self-contained, Y-up game GLB."""
from collections import defaultdict
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from math import atan2, cos, sin, sqrt, tau

destination, = sys.argv[sys.argv.index("--") + 1:]
root = bpy.data.objects["GCS-30"]
assert root["bodywork_revision"] == "yeonggwang-05-2026"
corners = {
    "FrontLeft": (-.541, -.765, .205),
    "FrontRight": (.541, -.765, .205),
    "RearLeft": (-.541, .765, .205),
    "RearRight": (.541, .765, .205),
}
for corner, position in corners.items():
    steer = bpy.data.objects["Steer" + corner]
    spin = bpy.data.objects["Spin" + corner]
    assert spin.parent == steer and any(obj.type == "MESH" for obj in spin.children)
    assert (steer.matrix_world.translation - Vector(position)).length < .00001, corner
    assert spin.location.length < .00001, corner
    assert steer.matrix_world.to_quaternion().angle < .00001, corner
    assert spin.matrix_world.to_quaternion().angle < .00001, corner

for name in ("Carbon cowl", "Aluminum side panels", "RollHoop", "SeatAndHarness",
             "Suspension", "ElectronicsEnclosure", "powertrain"):
    assert bpy.data.objects[name].children, name

vertices = [obj.matrix_world @ vertex.co
            for obj in bpy.context.scene.objects if obj.type == "MESH"
            for vertex in obj.data.vertices]
minimum = Vector(tuple(min(v[i] for v in vertices) for i in range(3)))
maximum = Vector(tuple(max(v[i] for v in vertices) for i in range(3)))
bounds = maximum - minimum
assert abs(bounds.x - 1.250) < .0001 and abs(bounds.y - 2.600) < .0001, tuple(bounds)
assert abs(minimum.z) < .0001
assert all(image.packed_file for image in bpy.data.images if image.source == "FILE"), "Pack image textures"
# Merge only same-material pieces within a rigid assembly in this session.
# The saved master keeps individual hardware meshes and the original wheel rig.
def batch_meshes(assembly):
    batches = defaultdict(list)
    for child in assembly.children_recursive:
        if child.parent.name.startswith("Butterfly yoke") and child.parent != assembly:
            continue
        if child.name in ("Recessed display glass", "Tail-lamp emitter cells"):
            continue
        if assembly.name == "SeatAndHarness" and child.parent.name == "LooseHarness":
            continue
        if child.type == "MESH" and len(child.data.materials) == 1:
            batches[child.data.materials[0]].append(child)
    for material, parts in batches.items():
        if len(parts) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for part in parts:
            part.select_set(True)
        first = parts[0]
        bpy.context.view_layer.objects.active = first
        bpy.ops.object.join()
        first.name = f"{assembly.name} | {material.name}"


for name in ("Aluminum side panels", "RollHoop", "SeatAndHarness", "LooseHarness",
             "Butterfly yoke | machined perimeter and four open grips",
             "Suspension", "ElectronicsEnclosure", "powertrain", "Spaceframe"):
    batch_meshes(bpy.data.objects[name])
for corner in corners:
    batch_meshes(bpy.data.objects["Spin" + corner])

# Bake local contact shading into the game copy only. Moving wheels use short
# rays so the silhouette of the stationary frame doesn't rotate with the tyre.
bpy.context.view_layer.update()
parts = [o for o in bpy.context.scene.objects if o.type == 'MESH']
points, faces = [], []
for obj in parts:
    if obj.parent and obj.parent.name == 'LooseHarness':
        continue
    if any(m and ('marking' in m.name or 'mirrors' in m.name) for m in obj.data.materials):
        continue
    offset = len(points)
    points.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
    faces.extend(tuple(i + offset for i in p.vertices) for p in obj.data.polygons)
tree = BVHTree.FromPolygons(points, faces)
samples = 32
rays = []
for i in range(samples):
    t = (i + .5) / samples
    a = i * 2.39996323
    rays.append(Vector((sqrt(t)*cos(a), sqrt(t)*sin(a), sqrt(1-t))))
for obj in parts:
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    mesh, world = obj.data, obj.matrix_world
    wheel = obj.parent and obj.parent.name.startswith('Spin')
    if any(m and 'dry rubber' in m.name for m in mesh.materials):
        # Unwrap in axle coordinates. Keep triangles continuous at the seam.
        origin = obj.parent.matrix_world.translation
        uv = mesh.uv_layers.active or mesh.uv_layers.new(name='Tread')
        for face in mesh.polygons:
            coords = [world @ mesh.vertices[i].co - origin for i in face.vertices]
            u = [atan2(p.z, p.y) / tau + .5 for p in coords]
            seam = max(u) - min(u) > .5
            for k, p, s in zip(face.loop_indices, coords, u):
                uv.data[k].uv = (2*(s + int(seam and s < .5)), .5 + p.x/.18)
    if obj.name == 'Tail-lamp emitter cells':
        continue
    normal_transform = world.to_3x3().inverted_safe().transposed()
    shade = mesh.color_attributes.new(name='Contact', type='BYTE_COLOR', domain='POINT')
    mesh.color_attributes.active_color = shade
    radius = .062 if wheel else .225
    for v in mesh.vertices:
        normal = (normal_transform @ v.normal).normalized()
        origin = world @ v.co + normal * .0012
        rotation = normal.to_track_quat('Z', 'Y')
        blocked = 0
        for ray in rays:
            distance = tree.ray_cast(origin, rotation @ ray, radius)[3]
            if distance is not None:
                blocked += (1 - distance/radius)**2
        value = 1 - .78 * blocked / samples
        shade.data[v.index].color = (value, value, value, 1)

bpy.ops.export_scene.gltf(filepath=destination, export_format="GLB", export_yup=True,
                         export_extras=True, export_animations=False, export_image_format="AUTO",
                         export_apply=False, export_vertex_color='ACTIVE')
print(f"Verified Blender bounds (width, length, height): {tuple(bounds)}")
