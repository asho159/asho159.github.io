"""Rebuild the reference vehicle from editable surfaces in Blender's native coordinates.

The neutral master is an independent build. Only the final build packs the photo maps.
See model/README.md for the review and export commands.
"""
import argparse
from pathlib import Path
import sys
import bpy

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import rebuild_wheels
import rebuild_shell
import rebuild_chassis

args = argparse.ArgumentParser()
args.add_argument('--gray', action='store_true')
args.add_argument('--out', required=True, type=Path)
options = args.parse_args(sys.argv[sys.argv.index('--')+1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
root = bpy.data.objects.new('GCS-30', None)
scene.collection.objects.link(root)
root['bodywork_revision'] = 'yeonggwang-05-2026'
root['reference_dimensions_mm'] = [2600, 1250, 1530]
root['design_wheelbase_m'] = 1.530
root['reference_mass_kg'] = 165
for module in (rebuild_shell, rebuild_chassis, rebuild_wheels):
    module.build(root, gray=options.gray)
if options.gray:
    neutral = bpy.data.materials.new('Neutral silhouette | clay')
    neutral.diffuse_color = (.48, .48, .48, 1.)
    for obj in scene.objects:
        if obj.type == 'MESH':
            obj.data.materials.clear()
            obj.data.materials.append(neutral)
else:
    import rebuild_livery
    rebuild_livery.apply()
    bpy.ops.file.pack_all()
bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version = 0
options.out.parent.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.save_as_mainfile(filepath=str(options.out.resolve()), compress=True)
