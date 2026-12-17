"""Blender batch review. Pass -- <gray|paint> <output directory> [view keys...]"""
import sys
from math import cos, sin
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from review_views import VIEWS

mode, output, *chosen_views = sys.argv[sys.argv.index("--")+1:]
assert mode in {"gray", "paint"}
output = Path(output)
output.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 32
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = True
scene.cycles.max_bounces = 4
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.film_transparent = False
scene.view_settings.view_transform = "AgX"
# Keep all review fixtures out of the original production .blend.
for obj in list(scene.objects):
    if obj.type in {"CAMERA", "LIGHT"}:
        bpy.data.objects.remove(obj, do_unlink=True)
if mode == "gray":
    clay = bpy.data.materials.new("Unpainted surface study")
    clay.use_nodes = True
    bsdf = clay.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (.42, .45, .49, 1)
    bsdf.inputs["Roughness"].default_value = .56
    for obj in scene.objects:
        if obj.type in {"MESH", "CURVE", "SURFACE"}:
            for slot in obj.material_slots:
                slot.link = "OBJECT"
                slot.material = clay
            if not obj.material_slots:
                obj.data.materials.append(clay)
world = bpy.data.worlds.new("Neutral photography studio")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (.86,.90,.95,1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = .55

def area(name, pos, power, size):
    light = bpy.data.lights.new(name, "AREA")
    light.energy = power
    light.shape = "DISK"
    light.size = size
    obj = bpy.data.objects.new(name, light)
    scene.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (Vector((0, -.2, .32))-obj.location).to_track_quat("-Z", "Y").to_euler()

area("Long softbox", (-3.6,-2.5,5.2), 375, 4.0)
area("Roof strip", (2.2,.6,4), 290, 3.2)
area("Tail rim", (-1,3,2.5), 125, 2.2)

# Infinite studio sweep with a flat legible background for low side views.
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.002))
floor = bpy.context.object
floor.name = "Review floor"
floor_material = bpy.data.materials.new("Matte neutral sweep")
floor_material.diffuse_color = (.58, .62, .67, 1)
floor.data.materials.append(floor_material)
camdata = bpy.data.cameras.new("Comparison camera")
camdata.sensor_fit = "HORIZONTAL"
camdata.sensor_width = 36
cam = bpy.data.objects.new("Comparison camera", camdata)
scene.collection.objects.link(cam)
scene.camera = cam

for name in chosen_views or VIEWS:
    spec = VIEWS[name]
    x0,y0,x1,y1 = spec["crop"]
    width,height = x1-x0,y1-y0
    scene.render.resolution_x = 960
    scene.render.resolution_y = round(960*height/width)
    floor.hide_render = False
    camdata.shift_x = camdata.shift_y = 0
    if "eye" in spec:
        location = Vector(spec["eye"])
        back = (location - Vector(spec["focus"])).normalized()
        if abs(back.z) > .9999:
            right = Vector((0,1,0))
        else:
            right = Vector((0,0,1)).cross(back).normalized()
        up = back.cross(right)
        if "width" in spec:
            camdata.type = "ORTHO"
            camdata.ortho_scale = spec["width"]
        else:
            camdata.type = "PERSP"
            camdata.lens = spec["lens"]
        if name in {"profile","back","headon"}:
            floor.hide_render = True
    elif "ortho" in spec:
        attitude, (datum_x,datum_y), scale = spec["ortho"]
        camdata.type = "ORTHO"
        camdata.ortho_scale = width/scale
        right = Vector((0,1,0))
        up = Vector((0,0,1)) if attitude == "side" else Vector((-1,0,0))
        back = right.cross(up)
        center = Vector((0,0,.205))+right*(((x0+x1)/2-datum_x)/scale)+up*((datum_y-(y0+y1)/2)/scale)
        location = center+back*5
        if attitude=="side":
            floor.hide_render = True
    else:
        camdata.type="PERSP"
        az,el,roll,distance,dx,dy,focal = spec["pose"]
        back=Vector((cos(az)*cos(el), sin(az)*cos(el), sin(el)))
        rx=Vector((0,0,1)).cross(back).normalized()
        uy=back.cross(rx)
        right=rx*cos(roll)+uy*sin(roll)
        up=uy*cos(roll)-rx*sin(roll)
        location=Vector((0,0,.35))+back*distance-right*dx-up*dy
        W,H=spec["size"]
        camdata.lens = focal/width * camdata.sensor_width
        camdata.shift_x = ((x0+x1-W)/2)/width
        camdata.shift_y = ((H-y0-y1)/2)/width
        if location.z < .25: floor.hide_render = True
    matrix = Matrix((right, up, back)).transposed().to_4x4()
    matrix.translation = location
    cam.matrix_world = matrix
    scene.render.filepath = str(output/(name+".png"))
    bpy.ops.render.render(write_still=True)
