#!/usr/bin/env python3
"""Generate an original, low-mid poly rally vehicle with Blender in background mode.

Usage:
  blender --background --factory-startup --python tools/blender/generate_rally_vehicle.py -- --output-dir artifacts/igs-3d-pipeline
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from array import array
from pathlib import Path


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate the IGS procedural rally vehicle demo.")
    parser.add_argument("--output-dir", required=True, help="Destination directory for BLEND, GLB and PNG files.")
    values = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return parser.parse_args(values)


def main() -> int:
    try:
        import bpy
        from mathutils import Vector
    except ImportError as exc:
        print(f"Blender Python API is unavailable: {exc}", file=sys.stderr)
        return 2

    args = arguments()
    output_dir = Path(args.output_dir).expanduser().resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        # Remove unused datablocks left by factory startup or repeated local runs.
        for item in list(datablocks):
            if item.users == 0:
                datablocks.remove(item)

    scene = bpy.context.scene
    scene.render.resolution_x = 800
    scene.render.resolution_y = 533
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    # Keep the .blend ready for a user's local render, but create the CI preview
    # with a small CPU rasterizer below. Some distro Blender builds omit Cycles,
    # and EEVEE requires an EGL/OpenGL device that hosted runners may not expose.
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "Medium High Contrast"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    vehicle_collection = bpy.data.collections.new("IGS_Rally_Vehicle")
    scene.collection.children.link(vehicle_collection)
    studio_collection = bpy.data.collections.new("Studio_Preview_Only")
    scene.collection.children.link(studio_collection)

    def material(name: str, color: tuple[float, float, float, float], metallic: float = 0.0, roughness: float = 0.42):
        mat = bpy.data.materials.new(name=name)
        mat.diffuse_color = color
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get("Principled BSDF")
        if shader:
            shader.inputs["Base Color"].default_value = color
            shader.inputs["Metallic"].default_value = metallic
            shader.inputs["Roughness"].default_value = roughness
        return mat

    paint = material("IGS_Sunset_Orange_Paint", (0.82, 0.12, 0.035, 1.0), 0.72, 0.24)
    dark = material("IGS_Graphite_Trim", (0.035, 0.045, 0.055, 1.0), 0.28, 0.34)
    glass = material("IGS_Tinted_Glass", (0.018, 0.09, 0.13, 1.0), 0.48, 0.19)
    rubber = material("IGS_Tire_Rubber", (0.012, 0.014, 0.017, 1.0), 0.0, 0.86)
    alloy = material("IGS_Brushed_Aluminum", (0.48, 0.54, 0.59, 1.0), 0.88, 0.22)
    light_mat = material("IGS_LED_Headlights", (0.82, 0.94, 1.0, 1.0), 0.15, 0.16)
    red_mat = material("IGS_Rear_Lamps", (0.72, 0.018, 0.012, 1.0), 0.18, 0.22)
    accent = material("IGS_Rally_Accent", (0.96, 0.59, 0.04, 1.0), 0.42, 0.28)

    vehicle_objects = []

    def move_to_collection(obj, collection):
        for owner in list(obj.users_collection):
            owner.objects.unlink(obj)
        collection.objects.link(obj)
        return obj

    def cube(name, location, dimensions, mat, bevel=0.06, collection=vehicle_collection):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
        obj = bpy.context.object
        obj.name = name
        obj.dimensions = dimensions
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        move_to_collection(obj, collection)
        if mat:
            obj.data.materials.append(mat)
        if bevel > 0:
            modifier = obj.modifiers.new("Soft_Edge_Bevel", "BEVEL")
            modifier.width = bevel
            modifier.segments = 3
            modifier.profile = 0.5
            modifier2 = obj.modifiers.new("Weighted_Corner_Normals", "WEIGHTED_NORMAL")
            modifier2.keep_sharp = True
        if collection == vehicle_collection:
            vehicle_objects.append(obj)
        return obj

    def cylinder(name, location, radius, depth, mat, rotation=(0.0, 0.0, 0.0), vertices=48):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=vertices, radius=radius, depth=depth, location=location, rotation=rotation
        )
        obj = bpy.context.object
        obj.name = name
        move_to_collection(obj, vehicle_collection)
        obj.data.materials.append(mat)
        bevel = obj.modifiers.new("Rounded_Rim_Edges", "BEVEL")
        bevel.width = 0.025
        bevel.segments = 3
        obj.modifiers.new("Weighted_Normals", "WEIGHTED_NORMAL")
        vehicle_objects.append(obj)
        return obj

    # Vehicle forward is +Y; world up is +Z.
    cube("Lower_Protective_Chassis", (0, 0, 0.68), (1.72, 3.78, 0.28), dark, 0.08)
    cube("Main_Rally_Body", (0, 0, 1.00), (1.88, 4.18, 0.60), paint, 0.18)
    cube("Front_Hood", (0, 1.34, 1.34), (1.78, 1.28, 0.13), paint, 0.09)
    cube("Rear_Deck", (0, -1.55, 1.33), (1.75, 0.78, 0.12), paint, 0.07)
    cube("Front_Bumper", (0, 2.14, 0.72), (2.02, 0.20, 0.22), dark, 0.06)
    cube("Rear_Bumper", (0, -2.13, 0.72), (2.02, 0.20, 0.22), dark, 0.06)
    cube("Front_Skid_Plate", (0, 2.05, 0.57), (1.48, 0.24, 0.09), alloy, 0.025)

    # Cabin, windows, roof and visible rally safety details.
    cube("Cabin_Frame", (0, -0.08, 1.72), (1.43, 1.78, 0.78), dark, 0.10)
    cube("Windshield", (0, 0.84, 1.79), (1.28, 0.045, 0.57), glass, 0.025)
    cube("Rear_Window", (0, -1.00, 1.78), (1.25, 0.045, 0.53), glass, 0.02)
    for side in (-1, 1):
        x = side * 0.73
        cube(f"Side_Window_{side}", (x, -0.10, 1.80), (0.035, 1.27, 0.48), glass, 0.02)
        cube(f"Door_Armor_{side}", (side * 0.945, -0.12, 1.03), (0.07, 1.18, 0.37), dark, 0.025)
        cube(f"Side_Mirror_{side}", (side * 0.91, 0.72, 1.66), (0.23, 0.18, 0.12), dark, 0.045)
        cube(f"Rally_Side_Stripe_{side}", (side * 0.953, -0.12, 1.22), (0.018, 1.25, 0.055), accent, 0.008)
    cube("Roof", (0, -0.08, 2.13), (1.48, 1.52, 0.16), paint, 0.09)
    cube("Front_Roof_Light_Bar", (0, 0.67, 2.28), (1.12, 0.12, 0.09), dark, 0.035)
    for index, x in enumerate((-0.39, -0.13, 0.13, 0.39), start=1):
        cylinder(f"Roof_LED_{index}", (x, 0.68, 2.34), 0.055, 0.035, light_mat, rotation=(math.pi / 2, 0, 0), vertices=24)
    for side in (-1, 1):
        cube(f"Roof_Rack_Rail_{side}", (side * 0.57, -0.17, 2.26), (0.055, 1.18, 0.07), dark, 0.02)
    for y in (-0.55, 0.30):
        cube(f"Roof_Rack_Crossbar_{y}", (0, y, 2.25), (1.22, 0.07, 0.07), alloy, 0.02)

    # Four separate wheels with alloy hubs; names are stable for animation/rigging later.
    for axle, y in (("Front", 1.34), ("Rear", -1.36)):
        for side_name, side in (("Left", -1), ("Right", 1)):
            x = side * 1.00
            cylinder(f"{axle}_{side_name}_Tire", (x, y, 0.60), 0.51, 0.29, rubber, rotation=(0, math.pi / 2, 0))
            hub_x = side * 1.155
            cylinder(f"{axle}_{side_name}_Alloy_Hub", (hub_x, y, 0.60), 0.285, 0.045, alloy, rotation=(0, math.pi / 2, 0), vertices=40)
            cylinder(f"{axle}_{side_name}_Center_Cap", (side * 1.185, y, 0.60), 0.095, 0.05, dark, rotation=(0, math.pi / 2, 0), vertices=32)
            for spoke in range(6):
                angle = (math.tau * spoke) / 6
                spoke_obj = cube(
                    f"{axle}_{side_name}_Spoke_{spoke + 1}",
                    (side * 1.19, y + math.cos(angle) * 0.16, 0.60 + math.sin(angle) * 0.16),
                    (0.026, 0.24, 0.045), dark, 0.012
                )
                spoke_obj.rotation_euler[0] = angle

    # Lights, grille, recovery hooks, exhausts, fender guards and subtle decals.
    for side in (-1, 1):
        cube(f"Headlight_{side}", (side * 0.62, 2.105, 1.18), (0.34, 0.055, 0.16), light_mat, 0.045)
        cube(f"Fog_Light_{side}", (side * 0.70, 2.20, 0.82), (0.12, 0.055, 0.09), accent, 0.025)
        cube(f"Tail_Light_{side}", (side * 0.69, -2.105, 1.16), (0.22, 0.055, 0.17), red_mat, 0.03)
        cube(f"Wheel_Arch_Trim_Front_{side}", (side * 0.96, 1.32, 0.88), (0.10, 1.17, 0.48), dark, 0.05)
        cube(f"Wheel_Arch_Trim_Rear_{side}", (side * 0.96, -1.34, 0.88), (0.10, 1.17, 0.48), dark, 0.05)
    cube("Front_Grille", (0, 2.112, 0.98), (0.62, 0.045, 0.18), dark, 0.025)
    cube("Rear_Spoiler_Blade", (0, -1.92, 1.69), (1.55, 0.20, 0.09), dark, 0.035)
    for side in (-1, 1):
        cube(f"Spoiler_Support_{side}", (side * 0.48, -1.86, 1.58), (0.06, 0.10, 0.22), alloy, 0.015)
        cylinder(f"Recovery_Hook_{side}", (side * 0.57, 2.24, 0.61), 0.065, 0.07, accent, rotation=(0, math.pi / 2, 0), vertices=24)
        cylinder(f"Exhaust_Tip_{side}", (side * 0.48, -2.20, 0.57), 0.07, 0.12, alloy, rotation=(math.pi / 2, 0, 0), vertices=24)

    # A simple studio stage is saved in the .blend but deliberately excluded from the GLB export.
    floor_mat = material("Studio_Floor", (0.035, 0.045, 0.060, 1.0), 0.15, 0.7)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0.0))
    floor = move_to_collection(bpy.context.object, studio_collection)
    floor.name = "Studio_Floor_Preview_Only"
    floor.data.materials.append(floor_mat)

    def aim(obj, target):
        obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()

    bpy.ops.object.camera_add(location=(7.8, 8.4, 5.7))
    camera = move_to_collection(bpy.context.object, studio_collection)
    camera.name = "Preview_Camera"
    camera.data.lens = 54
    aim(camera, (0, 0, 0.95))
    scene.camera = camera

    def area_light(name, location, energy, size, target):
        bpy.ops.object.light_add(type="AREA", location=location)
        light = move_to_collection(bpy.context.object, studio_collection)
        light.name = name
        light.data.energy = energy
        light.data.shape = "DISK"
        light.data.size = size
        aim(light, target)

    area_light("Key_Softbox", (3.5, 4.5, 8.0), 1500, 6.0, (0, 0, 0.7))
    area_light("Fill_Softbox", (-5.0, 1.0, 4.0), 950, 5.0, (0, 0, 0.8))
    area_light("Rear_Rim_Light", (0.0, -5.5, 6.0), 1800, 4.0, (0, 0, 1.0))
    world = scene.world
    if world:
        world.color = (0.12, 0.12, 0.12)
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.11, 0.14, 0.20, 1.0)
        world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.45

    # Produce a true geometry-derived preview without initializing a GPU render
    # backend. This deterministic CPU rasterizer projects the exported mesh faces
    # using the same studio camera, z-buffering triangles and shading material colors.
    preview_path = output_dir / "rally_vehicle_preview.png"

    def write_cpu_preview(objects, destination, width=800, height=533):
        background = array("f")
        for y in range(height):
            blend = y / max(1, height - 1)
            for x in range(width):
                glow = max(0.0, 1.0 - math.sqrt(((x - width * 0.28) / (width * 0.9)) ** 2 + ((y - height * 0.86) / (height * 1.2)) ** 2))
                background.extend((
                    0.025 + 0.035 * blend + 0.018 * glow,
                    0.035 + 0.045 * blend + 0.020 * glow,
                    0.055 + 0.070 * blend + 0.028 * glow,
                    1.0,
                ))
        depth_buffer = [float("inf")] * (width * height)

        eye = Vector((7.8, 8.4, 5.7))
        target = Vector((0.0, 0.0, 0.95))
        forward = (target - eye).normalized()
        right = forward.cross(Vector((0.0, 0.0, 1.0))).normalized()
        up = right.cross(forward).normalized()
        focal = 1550.0
        light_direction = Vector((-0.35, -0.45, 0.82)).normalized()

        def project(point):
            relative = point - eye
            depth = relative.dot(forward)
            if depth <= 0.05:
                return None
            screen_x = width * 0.5 + (relative.dot(right) * focal / depth)
            screen_y = height * 0.48 + (relative.dot(up) * focal / depth)
            return (screen_x, screen_y, depth)

        # Soft contact shadow under the vehicle silhouette.
        shadow_x, shadow_y = width * 0.50, height * 0.19
        shadow_rx, shadow_ry = width * 0.25, height * 0.065
        for py in range(max(0, int(shadow_y - shadow_ry)), min(height, int(shadow_y + shadow_ry) + 1)):
            ny = (py + 0.5 - shadow_y) / shadow_ry
            for px in range(max(0, int(shadow_x - shadow_rx)), min(width, int(shadow_x + shadow_rx) + 1)):
                nx = (px + 0.5 - shadow_x) / shadow_rx
                distance = nx * nx + ny * ny
                if distance <= 1.0:
                    opacity = (1.0 - distance) * 0.24
                    offset = (py * width + px) * 4
                    for channel, floor_value in enumerate((0.006, 0.009, 0.014)):
                        background[offset + channel] = background[offset + channel] * (1.0 - opacity) + floor_value * opacity

        projected_by_object = {}
        for obj in objects:
            if obj.type != "MESH":
                continue
            world_matrix = obj.matrix_world
            points = [project(world_matrix @ vertex.co) for vertex in obj.data.vertices]
            normal_matrix = world_matrix.to_3x3()
            projected_by_object[obj.name] = (obj, points, normal_matrix)

        for obj, points, normal_matrix in projected_by_object.values():
            mesh_materials = list(obj.data.materials)
            for polygon in obj.data.polygons:
                indices = list(polygon.vertices)
                if len(indices) < 3:
                    continue
                material_index = polygon.material_index
                mat = mesh_materials[material_index] if 0 <= material_index < len(mesh_materials) else None
                base_color = tuple(mat.diffuse_color[:3]) if mat else (0.34, 0.38, 0.43)
                normal = (normal_matrix @ polygon.normal).normalized()
                illumination = 0.30 + 0.70 * max(0.0, normal.dot(light_direction))
                color = tuple(min(1.0, max(0.0, value * illumination)) for value in base_color)

                for fan_index in range(1, len(indices) - 1):
                    p0 = points[indices[0]]
                    p1 = points[indices[fan_index]]
                    p2 = points[indices[fan_index + 1]]
                    if p0 is None or p1 is None or p2 is None:
                        continue
                    x0, y0, z0 = p0
                    x1, y1, z1 = p1
                    x2, y2, z2 = p2
                    denominator = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
                    if abs(denominator) < 1e-7:
                        continue
                    min_x = max(0, int(math.floor(min(x0, x1, x2))))
                    max_x = min(width - 1, int(math.ceil(max(x0, x1, x2))))
                    min_y = max(0, int(math.floor(min(y0, y1, y2))))
                    max_y = min(height - 1, int(math.ceil(max(y0, y1, y2))))
                    for py in range(min_y, max_y + 1):
                        sample_y = py + 0.5
                        for px in range(min_x, max_x + 1):
                            sample_x = px + 0.5
                            w0 = ((y1 - y2) * (sample_x - x2) + (x2 - x1) * (sample_y - y2)) / denominator
                            w1 = ((y2 - y0) * (sample_x - x2) + (x0 - x2) * (sample_y - y2)) / denominator
                            w2 = 1.0 - w0 - w1
                            if w0 < -1e-6 or w1 < -1e-6 or w2 < -1e-6:
                                continue
                            depth = w0 * z0 + w1 * z1 + w2 * z2
                            pixel_index = py * width + px
                            if depth >= depth_buffer[pixel_index]:
                                continue
                            depth_buffer[pixel_index] = depth
                            offset = pixel_index * 4
                            background[offset] = color[0]
                            background[offset + 1] = color[1]
                            background[offset + 2] = color[2]
                            background[offset + 3] = 1.0

        image = bpy.data.images.new("IGS_Rally_Vehicle_CPU_Preview", width=width, height=height, alpha=False)
        try:
            image.pixels.foreach_set(background)
            image.filepath_raw = str(destination)
            image.file_format = "PNG"
            image.save()
        finally:
            bpy.data.images.remove(image)

    write_cpu_preview(vehicle_objects, preview_path)

    # Export only the vehicle objects as a portable GLB, not the preview stage/camera/lights.
    bpy.ops.object.select_all(action="DESELECT")
    for obj in vehicle_objects:
        obj.select_set(True)
    if vehicle_objects:
        bpy.context.view_layer.objects.active = vehicle_objects[0]
    glb_path = output_dir / "rally_vehicle.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
    )

    blend_path = output_dir / "rally_vehicle.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    result = {
        "status": "generated",
        "blender_version": bpy.app.version_string,
        "vehicle_objects": len(vehicle_objects),
        "artifacts": {
            "glb": str(glb_path),
            "blend": str(blend_path),
            "preview": str(preview_path),
        },
    }
    print("IGS_BLENDER_RESULT=" + json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
