# Exports each model collection to public/models/<name>.glb with fixed settings, so every export is the same.
# Run inside Blender with the .blend open: exec(open("three/blender/export.py").read())
import os

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(bpy.data.filepath)))  # three/
MODELS = {"Ship": "ship.glb", "Ufo": "ufo.glb"}


def export(collection, filename):
    out = os.path.join(ROOT, "public", "models", filename)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in bpy.data.collections[collection].all_objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        use_selection=True,
        export_apply=True,  # bake modifiers (bevels) into the mesh
        export_yup=True,  # three.js is +Y up
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
        export_draco_mesh_compression_enable=False,  # small model: not worth a decoder download
    )
    return out, os.path.getsize(out)


result = {name: export(name, file) for name, file in MODELS.items()}
