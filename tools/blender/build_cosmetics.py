#!/usr/bin/env python3
"""Build Orbit Look-studio cosmetics in Blender (headless).

Produces:
  - PNG sprites (transparent) for hat overlays on Avatar Lab pets
  - GLB meshes for future WebGL / tooling
  - Hero stills of hats (+ optional Dino/Drone concept renders)

Usage:
  blender --background --python tools/blender/build_cosmetics.py

Outputs land under:
  src/cosmetics/hats/*.png
  assets/blender/glb/*.glb
  assets/blender/stills/*.png
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Vector

# --------------------------------------------------------------------------- paths

ROOT = Path(__file__).resolve().parents[2]
HAT_PNG = ROOT / "src" / "cosmetics" / "hats"
GLB_DIR = ROOT / "assets" / "blender" / "glb"
STILL_DIR = ROOT / "assets" / "blender" / "stills"


def ensure_dirs() -> None:
    for d in (HAT_PNG, GLB_DIR, STILL_DIR):
        d.mkdir(parents=True, exist_ok=True)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Blender 5 may leave a default collection; clear meshes.
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)


def mat(name: str, color: tuple[float, float, float, float], rough: float = 0.45) -> bpy.types.Material:
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = rough
        # Specular / metallic defaults keep a soft plastic look for desktop pets.
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.05
    return m


def link(obj: bpy.types.Object) -> None:
    if bpy.context.collection.objects.find(obj.name) < 0:
        bpy.context.collection.objects.link(obj)


def shade_smooth(obj: bpy.types.Object) -> None:
    mesh = obj.data
    if hasattr(mesh, "polygons"):
        for p in mesh.polygons:
            p.use_smooth = True


# --------------------------------------------------------------------------- hats


def build_party_hat() -> list[bpy.types.Object]:
    """Yellow cone party hat + pink pom + brim — stylized, readable at ~64–128px."""
    objs: list[bpy.types.Object] = []

    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.55, depth=1.15, location=(0, 0, 0.55))
    cone = bpy.context.active_object
    cone.name = "hat_starter_cone"
    # Saturated candy yellow (sRGB-ish values for Principled Base Color).
    cone.data.materials.append(mat("PartyYellow", (1.0, 0.78, 0.08, 1.0), 0.32))
    shade_smooth(cone)
    objs.append(cone)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.16, location=(0, 0, 1.22))
    pom = bpy.context.active_object
    pom.name = "hat_starter_pom"
    pom.data.materials.append(mat("PartyPink", (1.0, 0.28, 0.62, 1.0), 0.28))
    shade_smooth(pom)
    objs.append(pom)

    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.58, minor_radius=0.08, major_segments=32, minor_segments=12, location=(0, 0, 0.05)
    )
    brim = bpy.context.active_object
    brim.name = "hat_starter_brim"
    brim.data.materials.append(mat("PartyYellowDark", (0.92, 0.55, 0.05, 1.0), 0.4))
    shade_smooth(brim)
    objs.append(brim)

    return objs


def build_cap() -> list[bpy.types.Object]:
    """Soft blue cap with brim + gold button."""
    objs: list[bpy.types.Object] = []

    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.62, location=(0, 0, 0.28))
    crown = bpy.context.active_object
    crown.name = "hat_2_crown"
    # Flatten bottom / squash into a cap silhouette.
    crown.scale = (1.05, 1.05, 0.62)
    bpy.ops.object.transform_apply(scale=True)
    # Carve bottom: boolean-ish by deleting lower verts via scale clip — use solidify look instead.
    crown.data.materials.append(mat("CapBlue", (0.32, 0.45, 0.95, 1.0), 0.38))
    shade_smooth(crown)
    objs.append(crown)

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.72, depth=0.06, location=(0.28, 0, 0.08))
    peak = bpy.context.active_object
    peak.name = "hat_2_brim"
    peak.scale = (1.15, 0.55, 1.0)
    peak.rotation_euler = Euler((0.0, math.radians(12), 0.0))
    bpy.ops.object.transform_apply(scale=True, rotation=True)
    peak.data.materials.append(mat("CapBlueDark", (0.22, 0.32, 0.72, 1.0), 0.42))
    shade_smooth(peak)
    objs.append(peak)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.08, location=(0.42, 0.05, 0.22))
    button = bpy.context.active_object
    button.name = "hat_2_button"
    button.data.materials.append(mat("CapGold", (1.0, 0.82, 0.28, 1.0), 0.25))
    shade_smooth(button)
    objs.append(button)

    return objs


# --------------------------------------------------------------------------- concept creatures (preview stills)


def build_dino_concept() -> list[bpy.types.Object]:
    objs: list[bpy.types.Object] = []
    green = mat("DinoGreen", (0.35, 0.72, 0.38, 1.0), 0.5)
    dark = mat("DinoDark", (0.22, 0.48, 0.28, 1.0), 0.55)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.7, location=(0, 0, 0.55))
    body = bpy.context.active_object
    body.name = "dino_body"
    body.scale = (1.15, 0.85, 0.9)
    bpy.ops.object.transform_apply(scale=True)
    body.data.materials.append(green)
    shade_smooth(body)
    objs.append(body)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.38, location=(0.55, 0, 1.05))
    head = bpy.context.active_object
    head.name = "dino_head"
    head.data.materials.append(green)
    shade_smooth(head)
    objs.append(head)

    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.12, depth=0.35, location=(-0.15, 0, 1.15))
    for i, x in enumerate((-0.25, 0.0, 0.25)):
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.1, depth=0.28, location=(x, 0, 1.05 + abs(x) * 0.1))
        spike = bpy.context.active_object
        spike.name = f"dino_spike_{i}"
        spike.rotation_euler = Euler((math.radians(-20), 0, 0))
        spike.data.materials.append(dark)
        objs.append(spike)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.12, depth=0.9, location=(-0.75, 0, 0.35))
    tail = bpy.context.active_object
    tail.name = "dino_tail"
    tail.rotation_euler = Euler((0, math.radians(70), 0))
    tail.scale = (1.0, 1.0, 1.0)
    tail.data.materials.append(green)
    shade_smooth(tail)
    objs.append(tail)

    return objs


def build_drone_concept() -> list[bpy.types.Object]:
    objs: list[bpy.types.Object] = []
    hull = mat("DroneHull", (0.55, 0.62, 0.72, 1.0), 0.35)
    dark = mat("DroneDark", (0.12, 0.14, 0.18, 1.0), 0.3)
    glow = mat("DroneGlow", (0.35, 0.85, 1.0, 1.0), 0.2)

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.7, depth=0.35, location=(0, 0, 0.5))
    body = bpy.context.active_object
    body.name = "drone_body"
    body.scale = (1.1, 0.85, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    body.data.materials.append(hull)
    shade_smooth(body)
    objs.append(body)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.35, 0.55))
    visor = bpy.context.active_object
    visor.name = "drone_visor"
    visor.scale = (0.85, 0.08, 0.22)
    bpy.ops.object.transform_apply(scale=True)
    visor.data.materials.append(dark)
    objs.append(visor)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.035, depth=0.45, location=(0, 0, 0.95))
    antenna = bpy.context.active_object
    antenna.name = "drone_antenna"
    antenna.data.materials.append(dark)
    objs.append(antenna)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.08, location=(0, 0, 1.2))
    tip = bpy.context.active_object
    tip.name = "drone_light"
    tip.data.materials.append(glow)
    shade_smooth(tip)
    objs.append(tip)

    return objs


# --------------------------------------------------------------------------- render / export


def setup_camera_light(framing: str = "hat") -> None:
    cam_data = bpy.data.cameras.new("OrbitCam")
    cam = bpy.data.objects.new("OrbitCam", cam_data)
    link(cam)
    bpy.context.scene.camera = cam

    if framing == "hat":
        # Pull back so the pom stays inside the square frame.
        cam.location = Vector((1.85, -2.45, 1.35))
        cam.rotation_euler = Euler((math.radians(58), 0, math.radians(32)))
        cam_data.lens = 50
    else:
        cam.location = Vector((2.4, -3.2, 1.8))
        cam.rotation_euler = Euler((math.radians(65), 0, math.radians(38)))
        cam_data.lens = 45

    light_data = bpy.data.lights.new(name="Key", type="AREA")
    light_data.energy = 420
    light_data.size = 2.5
    key = bpy.data.objects.new("Key", light_data)
    key.location = Vector((2.2, -1.2, 3.2))
    link(key)

    fill_data = bpy.data.lights.new(name="Fill", type="AREA")
    fill_data.energy = 140
    fill_data.size = 4.0
    fill = bpy.data.objects.new("Fill", fill_data)
    fill.location = Vector((-2.2, 1.2, 2.2))
    link(fill)

    rim_data = bpy.data.lights.new(name="Rim", type="AREA")
    rim_data.energy = 90
    rim_data.size = 2.0
    rim = bpy.data.objects.new("Rim", rim_data)
    rim.location = Vector((-1.0, -2.5, 1.8))
    link(rim)


def configure_render(path: Path, size: int = 512) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in dir(bpy.types) or True else "CYCLES"
    # Prefer EEVEE Next / EEVEE for speed on stills.
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except Exception:
        try:
            scene.render.engine = "BLENDER_EEVEE"
        except Exception:
            scene.render.engine = "CYCLES"

    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(path)


def render_png(path: Path, size: int = 512) -> None:
    configure_render(path, size=size)
    bpy.ops.render.render(write_still=True)
    print(f"wrote {path}")


def export_glb(path: Path, objects: list[bpy.types.Object]) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
    )
    print(f"wrote {path}")


def build_and_export(name: str, builder, framing: str, png_size: int = 512) -> None:
    reset_scene()
    objs = builder()
    setup_camera_light(framing=framing)
    # Center-ish framing helper: move camera target by framing already.
    still = STILL_DIR / f"{name}.png"
    render_png(still, size=png_size if framing != "hat" else 640)
    if framing == "hat":
        # Smaller overlay sprite for the pet host.
        sprite = HAT_PNG / f"{name}.png"
        render_png(sprite, size=256)
        export_glb(GLB_DIR / f"{name}.glb", objs)
    else:
        export_glb(GLB_DIR / f"{name}.glb", objs)


def main() -> None:
    ensure_dirs()
    build_and_export("hat_starter", build_party_hat, "hat")
    build_and_export("hat_2", build_cap, "hat")
    build_and_export("dino", build_dino_concept, "creature", png_size=640)
    build_and_export("drone", build_drone_concept, "creature", png_size=640)
    print("Orbit Blender cosmetics build complete.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
