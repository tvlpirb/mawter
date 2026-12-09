"""Build an original low-poly 2011 Land Cruiser 200 (J200) as a glTF asset.

Run with Blender in background mode:

    blender --background --python scripts/build_vehicle_model.py -- \
        frontend/public/models/land-cruiser-200-2011.glb

The geometry is original and informed by the pre-facelift 200-Series exterior
proportions (4,950 mm long, 1,970 mm wide, 2,850 mm wheelbase, ~1,885 mm tall).
It is not derived from manufacturer CAD, blueprints, or workshop diagrams.
Shell/component node names and `POINT_<service>` empties are consumed by the
web scene, so keep them when editing.
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

OUTPUT = (
    sys.argv[sys.argv.index("--") + 1]
    if "--" in sys.argv
    else "frontend/public/models/land-cruiser-200-2011.glb"
)


# --------------------------------------------------------------------- setup
def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(
    name: str,
    color: tuple[float, float, float],
    metallic: float = 0.0,
    roughness: float = 0.5,
    emission: tuple[float, float, float] | None = None,
    strength: float = 1.0,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None:
        emission_input = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
        if emission_input is not None:
            emission_input.default_value = (*emission, 1.0)
        strength_input = bsdf.inputs.get("Emission Strength")
        if strength_input is not None:
            strength_input.default_value = strength
    return mat


def parent_to_root(obj) -> None:
    if obj.name != "Vehicle":
        obj.parent = ROOT


def finish_mesh(mesh, name: str, mat, smooth: bool = True):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    parent_to_root(obj)
    return obj


def box(name, size, location, mat, bevel=0.03, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    obj.rotation_euler = rotation
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat is not None:
        obj.data.materials.append(mat)
    if bevel:
        modifier = obj.modifiers.new("Bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    parent_to_root(obj)
    return obj


def cylinder(
    name,
    radius,
    depth,
    location,
    mat,
    axis="Z",
    vertices=28,
    bevel=0.01,
    smooth=True,
):
    bpy.ops.mesh.primitive_cylinder_add(
        radius=radius, depth=depth, location=location, vertices=vertices
    )
    obj = bpy.context.object
    obj.name = name
    if axis == "Y":
        obj.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == "X":
        obj.rotation_euler = (0, math.pi / 2, 0)
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    if bevel:
        modifier = obj.modifiers.new("Bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    parent_to_root(obj)
    return obj


def sphere(name, radius, location, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(
        radius=radius, location=location, segments=20, ring_count=14
    )
    obj = bpy.context.object
    obj.name = name
    if mat is not None:
        obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    parent_to_root(obj)
    return obj


def torus(
    name,
    major_radius,
    minor_radius,
    location,
    mat,
    rotation=(0, 0, 0),
    major_segments=28,
):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_radius,
        minor_radius=minor_radius,
        location=location,
        rotation=rotation,
        major_segments=major_segments,
        minor_segments=8,
    )
    obj = bpy.context.object
    obj.name = name
    if mat is not None:
        obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    parent_to_root(obj)
    return obj


def rod(name, start, end, radius, mat, vertices=10):
    p1 = Vector(start)
    p2 = Vector(end)
    direction = p2 - p1
    length = direction.length
    if length < 1e-5:
        return None
    bpy.ops.mesh.primitive_cylinder_add(
        radius=radius,
        depth=length,
        location=(p1 + p2) / 2,
        vertices=vertices,
    )
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    if mat is not None:
        obj.data.materials.append(mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    parent_to_root(obj)
    return obj


def anchor(name: str, location: tuple[float, float, float]) -> None:
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.08
    obj.location = location
    bpy.context.collection.objects.link(obj)
    obj.parent = ROOT


def loft(name, stations, mat, segments=24, exponent=0.58):
    """Loft rounded rectangular sections along X.

    Each station is ``(x, half_width, bottom_z, top_z)``. A superellipse with
    an exponent below 1 gives the 200-Series' upright but rounded shoulders.
    """
    verts: list[tuple[float, float, float]] = []
    for x, half_width, bottom, top in stations:
        centre = (bottom + top) / 2
        half_height = (top - bottom) / 2
        for index in range(segments):
            angle = 2 * math.pi * index / segments
            cy = math.cos(angle)
            cz = math.sin(angle)
            y = half_width * math.copysign(abs(cy) ** exponent, cy)
            z = centre + half_height * math.copysign(abs(cz) ** exponent, cz)
            verts.append((x, y, z))
    faces: list[tuple[int, ...]] = []
    for station in range(len(stations) - 1):
        base = station * segments
        nxt = (station + 1) * segments
        for index in range(segments):
            next_index = (index + 1) % segments
            faces.append(
                (base + index, base + next_index, nxt + next_index, nxt + index)
            )
    faces.append(tuple(range(segments - 1, -1, -1)))
    last = (len(stations) - 1) * segments
    faces.append(tuple(range(last, last + segments)))
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    return finish_mesh(mesh, name, mat, smooth=True)


def arch_trim(name, x, y, centre_z, radius, tube, mat):
    """A raised half-torus over a wheel arch (top semicircle only)."""
    segments = 18
    tube_segments = 6
    verts = []
    for index in range(segments + 1):
        theta = math.pi * index / segments
        radial = (math.cos(theta), 0.0, math.sin(theta))
        cx = x + radius * radial[0]
        cz = centre_z + radius * radial[2]
        for side in range(tube_segments):
            phi = 2 * math.pi * side / tube_segments
            offset = tube * math.cos(phi)
            verts.append(
                (
                    cx + offset * radial[0],
                    y + tube * math.sin(phi),
                    cz + offset * radial[2],
                )
            )
    faces = []
    for index in range(segments):
        for side in range(tube_segments):
            nxt = (side + 1) % tube_segments
            a = index * tube_segments + side
            b = index * tube_segments + nxt
            c = (index + 1) * tube_segments + nxt
            d = (index + 1) * tube_segments + side
            faces.append((a, b, c, d))
    faces.append(tuple(range(tube_segments)))
    last = segments * tube_segments
    faces.append(tuple(range(last, last + tube_segments)))
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    return finish_mesh(mesh, name, mat, smooth=True)


def prism(name, profile, half_width, mat, bevel=0.03):
    """Extrude a side profile (x, z) across Y with a soft bevel."""
    count = len(profile)
    verts = [(x, -half_width, z) for x, z in profile] + [
        (x, half_width, z) for x, z in profile
    ]
    faces: list[tuple[int, ...]] = []
    for index in range(count):
        nxt = (index + 1) % count
        faces.append((index, nxt, count + nxt, count + index))
    faces.append(tuple(range(count - 1, -1, -1)))
    faces.append(tuple(range(count, count * 2)))
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = finish_mesh(mesh, name, mat, smooth=True)
    if bevel:
        modifier = obj.modifiers.new("Bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def cut_wheel_arches(body):
    for x in (-1.30, 1.55):
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.50,
            depth=2.2,
            location=(x, 0, 0.405),
            rotation=(math.pi / 2, 0, 0),
            vertices=28,
        )
        cutter = bpy.context.object
        modifier = body.modifiers.new("ArchCut", "BOOLEAN")
        modifier.operation = "DIFFERENCE"
        modifier.object = cutter
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cutter, do_unlink=True)


# ---------------------------------------------------------------------- build
def build() -> None:
    global ROOT
    clear_scene()
    ROOT = bpy.data.objects.new("Vehicle", None)
    ROOT.empty_display_size = 0.3
    bpy.context.collection.objects.link(ROOT)

    # 2011 LC200 palette: Blizzard Pearl, dark glass, chrome, charcoal trim.
    paint = material("Paint_Pearl", (0.70, 0.71, 0.69), 0.28, 0.34)
    paint_dark = material("Paint_Trim", (0.07, 0.085, 0.10), 0.25, 0.5)
    glass = material("Glass_Tinted", (0.018, 0.035, 0.045), 0.55, 0.10)
    chrome = material("Chrome", (0.62, 0.65, 0.68), 0.92, 0.16)
    rubber = material("Rubber", (0.012, 0.014, 0.017), 0.0, 0.93)
    engine_metal = material("Engine_Aluminium", (0.40, 0.43, 0.46), 0.75, 0.38)
    engine_dark = material("Engine_Dark", (0.11, 0.13, 0.15), 0.5, 0.55)
    copper = material("Copper", (0.55, 0.28, 0.10), 0.7, 0.35)
    battery_red = material("Battery_Red", (0.42, 0.07, 0.05), 0.2, 0.55)
    battery_dark = material("Battery_Dark", (0.05, 0.06, 0.07), 0.1, 0.7)
    coolant = material("Coolant_Amber", (0.55, 0.33, 0.08), 0.1, 0.4)
    brake_red = material("Brake_Caliper", (0.52, 0.09, 0.06), 0.3, 0.4)
    accent = material("Accent", (0.85, 0.35, 0.07), 0.4, 0.4)
    headlight = material(
        "Headlight",
        (0.96, 0.9, 0.72),
        0.1,
        0.15,
        emission=(1.0, 0.82, 0.5),
        strength=2.2,
    )
    taillight = material(
        "Taillight",
        (0.65, 0.04, 0.03),
        0.1,
        0.25,
        emission=(0.9, 0.06, 0.03),
        strength=2.2,
    )

    # ------------------------------------------------------ body and arches
    # 4,950 mm long, 1,970 mm wide, 2,850 mm wheelbase. Ground at z=0.
    stations = [
        (-2.475, 0.84, 0.56, 0.98),
        (-2.40, 0.93, 0.46, 1.10),
        (-2.15, 0.975, 0.39, 1.16),
        (-1.65, 0.985, 0.36, 1.18),
        (-1.30, 0.985, 0.35, 1.18),
        (-0.80, 0.975, 0.35, 1.19),
        (-0.20, 0.965, 0.35, 1.19),
        (0.60, 0.975, 0.35, 1.19),
        (1.55, 0.985, 0.36, 1.18),
        (1.90, 0.975, 0.39, 1.15),
        (2.20, 0.94, 0.43, 1.11),
        (2.475, 0.83, 0.52, 1.00),
    ]
    body = loft("Shell_Body", stations, paint)
    cut_wheel_arches(body)

    box("Shell_Hood", (1.6, 1.84, 0.09), (1.70, 0, 1.205), paint, bevel=0.04, rotation=(0, 0.022, 0))
    box("Shell_HoodBulge", (0.86, 0.76, 0.035), (1.73, 0, 1.255), paint, bevel=0.03)

    # Rocker panels and raised wheel-arch lips.
    for y in (-0.965, 0.965):
        box(f"Trim_Rocker_{y}", (2.75, 0.08, 0.12), (-0.02, y, 0.44), paint_dark, bevel=0.02)
        for x in (-1.30, 1.55):
            arch_trim(
                f"Shell_ArchLip_{x}_{y}",
                x,
                y * 1.025,
                0.405,
                0.52,
                0.03,
                paint_dark,
            )

    # Rear-quarter window kick (a signature 200-Series line).
    for side in (-1, 1):
        y = side * 0.884
        rod(
            f"Shell_RearQuarterKick_{side}",
            (-1.46, y, 1.185),
            (-1.83, y, 1.34),
            0.045,
            paint,
        )
        rod(
            f"Trim_RearQuarterKick_{side}",
            (-1.48, side * 0.889, 1.17),
            (-1.84, side * 0.889, 1.325),
            0.012,
            chrome,
        )

    # ------------------------------------------------------------- greenhouse
    # Kinked 200-Series side profile: near-vertical tailgate, long roof, raked
    # A-pillar, and a rear quarter window that kicks up toward the D-pillar.
    cabin_profile = [
        (-1.86, 1.16),
        (1.03, 1.16),
        (0.58, 1.885),
        (-1.52, 1.885),
        (-1.70, 1.76),
        (-1.80, 1.46),
    ]
    prism("Glass_Cabin", cabin_profile, 0.875, glass, bevel=0.025)
    box("Shell_Roof", (2.2, 1.60, 0.07), (-0.48, 0, 1.905), paint, bevel=0.04)

    # Pillars reading over the glass.
    for side in (-1, 1):
        y = side * 0.876
        rod(
            f"Shell_APillar_{side}",
            (1.02, y, 1.18),
            (0.57, side * 0.79, 1.86),
            0.035,
            paint_dark,
        )
        rod(
            f"Shell_BPillar_{side}",
            (-0.34, y, 1.18),
            (-0.34, side * 0.80, 1.88),
            0.045,
            paint_dark,
        )
        rod(
            f"Shell_CPillar_{side}",
            (-1.08, y, 1.18),
            (-1.08, side * 0.80, 1.88),
            0.045,
            paint_dark,
        )
        rod(
            f"Shell_DPillar_{side}",
            (-1.80, y, 1.18),
            (-1.58, side * 0.79, 1.87),
            0.045,
            paint_dark,
        )
        rod(
            f"Trim_Belt_{side}",
            (-1.82, side * 0.885, 1.205),
            (1.0, side * 0.885, 1.205),
            0.012,
            chrome,
        )
        rod(
            f"Trim_WindowAPillar_{side}",
            (1.02, side * 0.889, 1.18),
            (0.58, side * 0.889, 1.87),
            0.010,
            chrome,
        )
        for x in (-0.34, -1.08):
            rod(
                f"Trim_WindowPillar_{x}_{side}",
                (x, side * 0.889, 1.19),
                (x, side * 0.889, 1.87),
                0.010,
                chrome,
            )
        rod(
            f"Trim_WindowDPillar_{side}",
            (-1.82, side * 0.889, 1.18),
            (-1.58, side * 0.889, 1.86),
            0.010,
            chrome,
        )
        rod(
            f"Trim_WindowTop_{side}",
            (-1.50, side * 0.885, 1.875),
            (0.56, side * 0.885, 1.875),
            0.014,
            chrome,
        )

    # Roof rails and two crossbars.
    for y in (-0.58, 0.58):
        rod(f"Rack_Rail_{y}", (-1.65, y, 1.955), (0.62, y, 1.955), 0.028, chrome)
        for x in (-1.35, 0.35):
            rod(f"Rack_Foot_{x}_{y}", (x, y, 1.90), (x, y, 1.955), 0.022, paint_dark)
    for x in (-0.9, 0.15):
        rod(f"Rack_Cross_{x}", (x, -0.62, 1.955), (x, 0.62, 1.955), 0.018, paint_dark)

    # Rear spoiler.
    box("Shell_RearSpoiler", (0.38, 1.55, 0.06), (-1.67, 0, 1.965), paint, bevel=0.02)

    # ------------------------------------------------------------ side details
    for side in (-1, 1):
        y = side * 1.0
        box(f"Mirror_Arm_{side}", (0.09, 0.18, 0.055), (0.87, side * 0.96, 1.33), paint_dark, bevel=0.01)
        box(f"Mirror_{side}", (0.18, 0.24, 0.11), (1.0, side * 1.05, 1.37), paint, bevel=0.035)
        box(f"Mirror_Glass_{side}", (0.02, 0.18, 0.08), (1.09, side * 1.06, 1.37), glass, bevel=0.01)
        for x in (-1.02, -0.34, 0.42):
            box(f"Handle_{x}_{side}", (0.22, 0.045, 0.04), (x, side * 0.93, 1.16), chrome, bevel=0.005)
        box(
            f"Trim_RunningBoard_{side}",
            (2.8, 0.14, 0.075),
            (-0.02, side * 0.99, 0.48),
            paint_dark,
            bevel=0.02,
        )
        rod(
            f"Trim_SideMolding_{side}",
            (-1.95, side * 0.994, 1.01),
            (1.90, side * 0.994, 1.01),
            0.012,
            chrome,
        )

    # Door shut lines.
    for x in (-0.30, -1.02):
        for side in (-1, 1):
            rod(
                f"Trim_DoorSeam_{x}_{side}",
                (x, side * 0.985, 0.40),
                (x, side * 0.985, 1.16),
                0.006,
                paint_dark,
            )

    # ------------------------------------------------------------ front and rear
    # LC200 pre-facelift: tall chrome three-bar grille, swept headlamps,
    # body-colour bumper with fog lamps.
    box("Trim_Grille", (0.07, 1.32, 0.46), (2.50, 0, 0.95), paint_dark, bevel=0.02)
    box("Trim_GrilleSurroundTop", (0.06, 1.40, 0.05), (2.545, 0, 1.19), chrome, bevel=0.01)
    box("Trim_GrilleSurroundBottom", (0.06, 1.40, 0.05), (2.545, 0, 0.71), chrome, bevel=0.01)
    for y in (-0.675, 0.675):
        box(f"Trim_GrilleSurroundSide_{y}", (0.06, 0.05, 0.49), (2.545, y, 0.95), chrome, bevel=0.01)
    for z in (0.80, 0.95, 1.10):
        box(f"Trim_GrilleBar_{z}", (0.07, 1.24, 0.075), (2.56, 0, z), chrome, bevel=0.01)
    box("Trim_GrilleBadge", (0.05, 0.20, 0.14), (2.575, 0, 0.98), chrome, bevel=0.04)

    for side in (-1, 1):
        y = side * 0.82
        box(f"Light_HeadSurround_{side}", (0.07, 0.44, 0.34), (2.46, y, 1.06), paint_dark, bevel=0.03, rotation=(0, 0, side * 0.10))
        box(f"Light_Head_{side}", (0.09, 0.40, 0.28), (2.51, y, 1.06), headlight, bevel=0.04, rotation=(0, 0, side * 0.10))
        cylinder(
            f"Light_Projector_{side}",
            0.11,
            0.03,
            (2.57, y, 1.06),
            glass,
            axis="X",
            vertices=18,
            bevel=0,
        )
        cylinder(
            f"Light_Fog_{side}",
            0.06,
            0.035,
            (2.56, side * 0.80, 0.68),
            headlight,
            axis="X",
            vertices=14,
            bevel=0,
        )

    box("Shell_BumperFront", (0.22, 2.02, 0.28), (2.46, 0, 0.65), paint, bevel=0.05)
    box("Trim_BumperLowerFront", (0.20, 1.72, 0.13), (2.47, 0, 0.50), paint_dark, bevel=0.03)
    box("Trim_LowerIntake", (0.10, 1.28, 0.13), (2.52, 0, 0.58), paint_dark, bevel=0.02)
    for y in (-0.80, 0.80):
        box(f"Trim_IntakeDivider_{y}", (0.11, 0.05, 0.13), (2.53, y, 0.58), chrome, bevel=0.01)
    box("Trim_HoodEdge", (0.04, 1.72, 0.035), (2.43, 0, 1.20), chrome, bevel=0.01)
    box("Shell_BumperRear", (0.22, 2.02, 0.28), (-2.46, 0, 0.65), paint, bevel=0.05)
    box("Trim_BumperLowerRear", (0.20, 1.72, 0.13), (-2.47, 0, 0.50), paint_dark, bevel=0.03)
    box("Trim_RearStep", (0.14, 1.5, 0.05), (-2.55, 0, 0.55), chrome, bevel=0.01)

    # Tailgate seams, chrome strip, vertical tail lamps.
    box("Trim_TailgateSeam", (0.035, 1.58, 0.015), (-2.435, 0, 1.10), paint_dark, bevel=0)
    box("Trim_RearChrome", (0.04, 1.70, 0.05), (-2.44, 0, 1.02), chrome, bevel=0.01)
    for side in (-1, 1):
        y = side * 0.79
        box(f"Light_Tail_{side}", (0.06, 0.20, 0.48), (-2.44, y, 1.02), taillight, bevel=0.02)
        box(f"Light_TailClear_{side}", (0.065, 0.10, 0.12), (-2.442, y, 0.93), headlight, bevel=0.01)
    box("Trim_TailgateHandle", (0.04, 0.42, 0.05), (-2.45, 0, 0.92), chrome, bevel=0.01)

    # ------------------------------------------------------------------ wheels
    # 18-inch alloys with five spokes.
    for index, (x, side) in enumerate(
        [(1.55, -1), (1.55, 1), (-1.30, -1), (-1.30, 1)]
    ):
        y = side * 0.82
        outer = side * 1.0
        cylinder(f"Tire_{index}", 0.405, 0.29, (x, y, 0.405), rubber, axis="Y", vertices=36, bevel=0.03)
        torus(
            f"Rim_Lip_{index}",
            0.275,
            0.022,
            (x, outer, 0.405),
            chrome,
            rotation=(math.pi / 2, 0, 0),
        )
        cylinder(f"Rim_Face_{index}", 0.265, 0.025, (x, outer, 0.405), chrome, axis="Y", vertices=28, bevel=0.008)
        for spoke in range(5):
            angle = 2 * math.pi * spoke / 5
            rod(
                f"Rim_Spoke_{index}_{spoke}",
                (x, outer, 0.405),
                (
                    x + math.sin(angle) * 0.235,
                    outer,
                    0.405 + math.cos(angle) * 0.235,
                ),
                0.026,
                chrome,
            )
        cylinder(f"Hub_{index}", 0.08, 0.04, (x, outer, 0.405), engine_dark, axis="Y", vertices=14, bevel=0.005)
        cylinder(
            f"BrakeDisc_{index}",
            0.285,
            0.028,
            (x, side * 0.70, 0.405),
            chrome,
            axis="Y",
            vertices=32,
            bevel=0,
        )
        box(
            f"BrakeCaliper_{index}",
            (0.11, 0.06, 0.20),
            (x + 0.22, side * 0.70, 0.49),
            brake_red,
            bevel=0.015,
        )
        rod(
            f"Suspension_Shock_{index}",
            (x, side * 0.74, 0.30),
            (x, side * 0.74, 0.74),
            0.045,
            accent,
        )
        box(
            f"Suspension_Arm_{index}",
            (0.52, 0.14, 0.07),
            (x * 0.82, side * 0.70, 0.30),
            engine_dark,
            bevel=0.01,
        )

    # Under-body spare.
    cylinder("Spare_Under", 0.36, 0.20, (-1.95, 0, 0.30), rubber, axis="X", vertices=24, bevel=0.02)

    # --------------------------------------------------------------- engine bay
    box("Engine_Block", (0.80, 1.00, 0.46), (1.56, 0, 0.83), engine_metal, bevel=0.04)
    box("Engine_ValveCover", (0.72, 0.84, 0.16), (1.56, 0, 1.08), engine_dark, bevel=0.03)
    for y in (-0.3, -0.1, 0.1, 0.3):
        cylinder(f"Engine_Runner_{y}", 0.045, 0.34, (1.30, y, 1.03), chrome, axis="X", vertices=10, bevel=0)
    for y in (-0.36, 0.36):
        cylinder(f"Engine_Cap_{y}", 0.07, 0.08, (1.56, y, 1.19), engine_dark, axis="Z", vertices=12, bevel=0)
    box("Engine_OilPan", (0.66, 0.78, 0.18), (1.56, 0, 0.55), engine_dark, bevel=0.025)
    cylinder("Engine_OilFilter", 0.11, 0.22, (1.13, -0.56, 0.62), copper, axis="Z", vertices=18, bevel=0.01)

    box("AirFilter_Box", (0.55, 0.52, 0.22), (0.86, -0.26, 1.04), engine_dark, bevel=0.03)
    cylinder("AirFilter_Intake", 0.10, 0.55, (0.66, -0.26, 1.05), engine_dark, axis="X", vertices=14, bevel=0.01)
    box("Battery_Box", (0.34, 0.30, 0.24), (0.48, -0.58, 1.02), battery_red, bevel=0.02)
    box("Battery_Top", (0.30, 0.26, 0.03), (0.48, -0.58, 1.15), battery_dark, bevel=0.005)
    for y in (-0.52, -0.64):
        cylinder(f"Battery_Terminal_{y}", 0.03, 0.06, (0.48, y, 1.18), chrome, axis="Z", vertices=10, bevel=0)
    cylinder("Coolant_Reservoir", 0.15, 0.30, (1.82, -0.56, 1.03), coolant, axis="Z", vertices=18, bevel=0.02)
    box("Radiator", (0.10, 1.24, 0.42), (2.22, 0, 0.88), engine_dark, bevel=0.02)

    # ---------------------------------------------------------------- drivetrain
    box("Transmission", (0.86, 0.48, 0.30), (0.55, 0, 0.52), engine_metal, bevel=0.04)
    cylinder("Transmission_Bell", 0.28, 0.22, (1.04, 0, 0.55), engine_metal, axis="X", vertices=20, bevel=0.02)
    box("TransferCase", (0.36, 0.46, 0.24), (0.02, 0, 0.42), engine_dark, bevel=0.02)
    cylinder("Driveshaft_Rear", 0.05, 1.25, (-0.68, 0, 0.40), chrome, axis="X", vertices=12, bevel=0)
    cylinder("Driveshaft_Front", 0.05, 0.85, (0.78, 0, 0.40), chrome, axis="X", vertices=12, bevel=0)
    sphere("Differential_Rear", 0.20, (-1.30, 0, 0.41), engine_metal)
    for y in (-0.78, 0.78):
        cylinder(f"Axle_Rear_{y}", 0.07, 0.72, (-1.30, y, 0.42), engine_dark, axis="Y", vertices=12, bevel=0)
    sphere("Differential_Front", 0.16, (1.25, 0, 0.40), engine_metal)
    for y in (-0.78, 0.78):
        cylinder(f"Axle_Front_{y}", 0.06, 0.70, (1.25, y, 0.41), engine_dark, axis="Y", vertices=12, bevel=0)
    box("FuelTank", (0.82, 1.04, 0.24), (-0.72, 0, 0.48), paint_dark, bevel=0.04)
    for x in (-1.02, -0.42):
        box(f"FuelTank_Strap_{x}", (0.06, 1.10, 0.30), (x, 0, 0.46), chrome, bevel=0.01)
    cylinder("FuelFilter", 0.08, 0.24, (-0.36, -0.58, 0.51), copper, axis="X", vertices=14, bevel=0.01)
    cylinder("Exhaust_Pipe", 0.045, 3.1, (-0.25, 0.58, 0.30), chrome, axis="X", vertices=10, bevel=0)
    box("Exhaust_Muffler", (0.55, 0.34, 0.18), (-1.3, 0.58, 0.30), engine_dark, bevel=0.03)

    # ------------------------------------------------------------------ anchors
    anchor("POINT_oil_change", (1.13, -0.56, 0.62))
    anchor("POINT_air_filter", (0.86, -0.26, 1.02))
    anchor("POINT_coolant", (1.82, -0.56, 1.03))
    anchor("POINT_battery", (0.48, -0.58, 1.02))
    anchor("POINT_tires", (1.55, -1.0, 0.405))
    anchor("POINT_brakes", (-1.30, -1.0, 0.405))
    anchor("POINT_transmission", (0.55, 0.0, 0.52))
    anchor("POINT_differential", (-1.425, 0.0, 0.41))
    anchor("POINT_suspension", (1.55, -0.74, 0.55))
    anchor("POINT_fuel_filter", (-0.36, -0.58, 0.51))

    # ------------------------------------------------------------------- export
    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = ROOT
    bpy.ops.export_scene.gltf(
        filepath=OUTPUT,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_extras=True,
    )
    print(f"wrote {OUTPUT}")


build()
