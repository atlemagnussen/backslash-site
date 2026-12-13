# Builds the flyers from src/flyers.js as Blender models, one collection each: "Ship" and "Ufo".
# Run inside Blender with flyers.blend open: exec(open("three/blender/models.py").read())
# Running it again rebuilds both models in place.
#
# Axes: glTF export turns Blender +Z up into +Y up and Blender -Y into +Z.
# Sizes match the old primitive flyers, before flyers.js scales them.
import math

import bmesh
import bpy


def srgb(hex_):
    """Hex sRGB to linear RGBA; Blender and glTF store linear colors."""
    def lin(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    h = hex_.lstrip("#")
    return tuple(lin(int(h[i:i + 2], 16)) for i in (0, 2, 4)) + (1.0,)


def material(name, color, metallic=0.0, roughness=0.5, emission=None, strength=0.0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = srgb(color)
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Roughness"].default_value = roughness
    if emission:
        p.inputs["Emission Color"].default_value = srgb(emission)
        p.inputs["Emission Strength"].default_value = strength
    p.inputs["Alpha"].default_value = alpha
    return m


def collection(name):
    col = bpy.data.collections.get(name)
    if col:
        for o in list(col.objects):
            data = o.data
            bpy.data.objects.remove(o)
            # users can stay above 0 for a mesh with modifiers, so check for other objects instead
            if data and not any(other.data == data for other in bpy.data.objects):
                bpy.data.meshes.remove(data)  # so a rebuild reuses the names instead of making Body.001
    else:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col


def obj_from_bmesh(name, bm, mat, col, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = smooth
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def loft(rings, segments=16):
    """Closed tube through rings of (y, half_width, half_height, z_offset), capped at both ends."""
    bm = bmesh.new()
    loops = []
    for y, w, h, z in rings:
        loop = []
        for i in range(segments):
            a = 2 * math.pi * i / segments
            loop.append(bm.verts.new((math.cos(a) * w, y, z + math.sin(a) * h)))
        loops.append(loop)
    for a, b in zip(loops, loops[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((a[i], a[j], b[j], b[i]))
    for loop, flip in ((loops[0], True), (loops[-1], False)):
        f = bm.faces.new(loop[::-1] if flip else loop)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def slab(outline, thickness, z=0.0):
    """Flat part from a 2D outline in the XY plane, extruded symmetrically in Z."""
    bm = bmesh.new()
    bottom = [bm.verts.new((x, y, z - thickness / 2)) for x, y in outline]
    top = [bm.verts.new((x, y, z + thickness / 2)) for x, y in outline]
    bm.faces.new(bottom[::-1])
    bm.faces.new(top)
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def ellipsoid(name, mat, col, location, size, segments=(16, 8)):
    """Sphere scaled in the mesh itself, so the node keeps scale 1 (flyers.js sets the engine's scale at runtime)."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments[0], v_segments=segments[1], radius=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    ob = obj_from_bmesh(name, bm, mat, col)
    ob.location = location
    return ob


def lathe(profile, segments=48):
    """Surface of revolution around Z from (radius, z) points; points on the axis become a single pole."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new(pair) for pair in zip(verts, verts[1:])]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1),
                   angle=2 * math.pi, steps=segments, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bevel(ob, width):
    m = ob.modifiers.new("Bevel", "BEVEL")
    m.width = width
    m.segments = 2
    m.limit_method = "ANGLE"


def build_ship():
    """Nose along Blender -Y, so it points along +z in three.js, where lookAt() needs it. About 3 m long."""
    col = collection("Ship")
    hull = material("Hull", "#c8c8c8", metallic=0.6, roughness=0.35)
    dark = material("DarkMetal", "#5a5a5a", metallic=0.4, roughness=0.4)
    canopy = material("Canopy", "#6fa8c8", metallic=0.2, roughness=0.05, emission="#2a4a5a", strength=1.0)
    tip = material("TipLight", "#e06c5a", emission="#e06c5a", strength=2.5)
    engine = material("EngineGlow", "#ffb080", emission="#ffb080", strength=3.0)

    # fuselage: pointed nose at -Y, widest behind the cockpit, flattened, tapering to the nozzle
    body = obj_from_bmesh("Body", loft([
        (-1.70, 0.01, 0.01, 0.00),
        (-1.45, 0.08, 0.07, 0.00),
        (-1.10, 0.16, 0.13, 0.01),
        (-0.60, 0.24, 0.18, 0.02),
        (-0.10, 0.28, 0.20, 0.02),
        (0.40, 0.27, 0.18, 0.01),
        (0.80, 0.22, 0.15, 0.00),
        (1.00, 0.19, 0.14, 0.00),
    ], segments=20), hull, col)

    ellipsoid("Canopy", canopy, col, (0, -0.55, 0.17), (0.15, 0.42, 0.13), (20, 12))

    # swept wing with a cut-back trailing edge
    wing = obj_from_bmesh("Wing", slab([
        (0.0, -0.55), (1.10, 0.20), (1.15, 0.45), (0.85, 0.50), (0.25, 0.75),
        (-0.25, 0.75), (-0.85, 0.50), (-1.15, 0.45), (-1.10, 0.20),
    ], 0.06, z=-0.02), hull, col, smooth=False)
    bevel(wing, 0.012)

    for side, name in ((1, "TipLightR"), (-1, "TipLightL")):
        ellipsoid(name, tip, col, (side * 1.15, 0.32, -0.02), (0.05, 0.14, 0.04), (10, 6))

    # tail fin, leaning back; slab() builds in XY, so the outline is (height, y)
    # and a -90 degree turn about Y stands it up (X becomes Z)
    fin = obj_from_bmesh("Fin", slab([
        (0.10, 0.35), (0.10, 0.95), (0.62, 1.02), (0.62, 0.82),
    ], 0.05), hull, col, smooth=False)
    fin.rotation_euler = (0, math.radians(-90), 0)
    bevel(fin, 0.01)

    nozzle = obj_from_bmesh("Nozzle", loft([
        (0.95, 0.17, 0.13, 0.0),
        (1.15, 0.15, 0.12, 0.0),
    ], segments=20), dark, col)

    # the glow at the back; flyers.js stretches this node as exhaust and draws the trail from it
    ellipsoid("Engine", engine, col, (0, 1.12, 0), (0.13, 0.12, 0.10))

    return col


def build_ufo():
    """Saucer of 1 m radius. flyers.js adds the bulb ring (at radius 0.92, 0.03 below the rim) and the beam."""
    col = collection("Ufo")
    metal = material("UfoMetal", "#a8adb4", metallic=0.35, roughness=0.35)
    dark = material("DarkMetal", "#5a5a5a", metallic=0.4, roughness=0.4)
    dome = material("Dome", "#9fbf8a", roughness=0.1, emission="#9fbf8a", strength=0.7, alpha=0.85)
    dome.surface_render_method = "BLENDED"  # exported as glTF alphaMode BLEND

    # one closed profile from the top centre, out to the rim edge, and back under to the bottom centre
    obj_from_bmesh("Hull", lathe([
        (0.00, 0.19), (0.30, 0.185), (0.48, 0.165), (0.70, 0.115), (0.88, 0.06), (0.97, 0.02),
        (1.00, 0.00),
        (0.97, -0.03), (0.85, -0.06), (0.62, -0.10), (0.40, -0.13), (0.26, -0.15), (0.00, -0.15),
    ]), metal, col)

    # raised collar the dome sits in
    obj_from_bmesh("Collar", lathe([
        (0.40, 0.17), (0.47, 0.19), (0.50, 0.20), (0.48, 0.21), (0.44, 0.20),
    ], segments=48), dark, col)

    obj_from_bmesh("Dome", lathe([
        (math.sin(a) * 0.45, 0.17 + math.cos(a) * 0.45) for a in (math.pi / 2 * i / 10 for i in range(11))
    ]), dome, col)

    # thin dark band around the edge, and the emitter the beam comes out of
    obj_from_bmesh("Rim", lathe([
        (1.0 + 0.05 * math.cos(a), 0.05 * math.sin(a)) for a in (2 * math.pi * i / 12 for i in range(13))
    ], segments=64), dark, col)
    obj_from_bmesh("Emitter", lathe([
        (0.00, -0.19), (0.12, -0.19), (0.20, -0.17), (0.24, -0.14),
    ]), dark, col)

    return col


build_ship()
build_ufo()
