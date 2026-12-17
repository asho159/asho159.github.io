"""Install packed, unlit photo-derived graphics on the finished body and metalwork."""
from pathlib import Path
import bpy

TEXTURES = Path(__file__).resolve().parent / 'textures'
MATERIALS = {
    'Carbon crown': ('crown.jpg', .315, .17),
    'Carbon port': ('port.jpg', .315, .17),
    'Carbon starboard': ('starboard.jpg', .315, .17),
    'Race number aluminum plate': ('race-plate.jpg', .45, .01),
    'Cockpit switch legend': ('cockpit-switches.jpg', .54, .04),
    'SCUD enclosure lid': ('enclosure.jpg', .37, .13),
}

def apply():
    twill=bpy.data.images.load(str(TEXTURES / 'carbon-twill.jpg'),check_existing=True)
    twill.colorspace_settings.name='Non-Color'
    twill.pack()
    # The steering wheel carries the small team symbol, not the rear wordmark.
    icon=bpy.data.images.load(str(TEXTURES.parents[1]/'src/track-assets/scud-symbol.png'))
    icon.pack()
    material=bpy.data.materials['Yoke inlay']
    shader=material.node_tree.nodes.get('Principled BSDF')
    mark=material.node_tree.nodes.new('ShaderNodeTexImage')
    mark.image=icon
    material.node_tree.links.new(mark.outputs['Color'],shader.inputs['Base Color'])
    material.node_tree.links.new(mark.outputs['Alpha'],shader.inputs['Alpha'])
    material.surface_render_method='DITHERED'
    material.alpha_threshold=.45
    for name, (filename, roughness, metallic) in MATERIALS.items():
        material = bpy.data.materials[name]
        material.use_nodes = True
        nodes = material.node_tree.nodes
        shader = nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value = roughness
        shader.inputs['Metallic'].default_value = metallic
        tex = nodes.get('Workshop livery') or nodes.new('ShaderNodeTexImage')
        tex.name = 'Workshop livery'
        tex.location = (-420, 180)
        texture = bpy.data.images.load(str(TEXTURES / filename), check_existing=True)
        texture.pack()
        tex.image = texture
        tex.extension = 'EXTEND'
        links=material.node_tree.links
        links.new(tex.outputs['Color'], shader.inputs['Base Color'])
        if name.startswith('Carbon '):
            fabric=nodes.new('ShaderNodeTexImage')
            fabric.image=twill
            fabric.location=(-420,-100)
            fabric.extension='EXTEND'
            normal=nodes.new('ShaderNodeNormalMap')
            normal.inputs['Strength'].default_value=.34
            normal.location=(-160,-80)
            links.new(fabric.outputs['Color'],normal.inputs['Color'])
            links.new(normal.outputs['Normal'],shader.inputs['Normal'])
