"""Blender-side worker for tools/lod_processor.py. Run only through Blender."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import bpy


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--ratios", required=True)
    return parser.parse_args(argv)


def import_source(source: Path) -> None:
    if source.suffix.lower() == ".glb":
        bpy.ops.import_scene.gltf(filepath=str(source))
    else:
        bpy.ops.import_scene.gltf(filepath=str(source))


def process_ratio(source: Path, output_dir: Path, ratio: float) -> dict:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import_source(source)
    processed = []
    skipped = []
    before_triangles = 0
    after_triangles = 0

    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        mesh_before = sum(max(0, len(poly.vertices) - 2) for poly in obj.data.polygons)
        before_triangles += mesh_before
        has_shape_keys = obj.data.shape_keys is not None
        has_armature = any(mod.type == "ARMATURE" for mod in obj.modifiers)
        if has_shape_keys or has_armature:
            skipped.append({
                "object": obj.name,
                "reason": "shape keys or armature deformation detected; left unchanged to protect animation/skin data",
                "triangles": mesh_before,
            })
            after_triangles += mesh_before
            continue

        modifier = obj.modifiers.new(name="IGS_LOD_Decimate", type="DECIMATE")
        modifier.decimate_type = "COLLAPSE"
        modifier.ratio = ratio
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        mesh_after = sum(max(0, len(poly.vertices) - 2) for poly in obj.data.polygons)
        after_triangles += mesh_after
        processed.append({
            "object": obj.name,
            "triangles_before": mesh_before,
            "triangles_after": mesh_after,
        })

    if not processed:
        raise RuntimeError("No eligible static mesh objects found; all meshes were skipped or absent.")

    percent = round(ratio * 100)
    output = output_dir / f"{source.stem}_LOD{percent:02d}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        export_animations=True,
        export_skins=True,
        export_morph=True,
        export_materials="EXPORT",
    )
    return {
        "ratio": ratio,
        "output": str(output),
        "bytes": output.stat().st_size,
        "triangles_before": before_triangles,
        "triangles_after": after_triangles,
        "processed_meshes": processed,
        "skipped_meshes": skipped,
    }


def main() -> int:
    args = parse_args()
    source = Path(args.input).resolve()
    output_dir = Path(args.output_dir).resolve()
    ratios = [float(value) for value in args.ratios.split(",")]
    results = []
    for ratio in ratios:
        results.append(process_ratio(source, output_dir, ratio))
    report = {
        "tool": "IGS LOD Mesh Processor",
        "tool_version": "1.0.0",
        "source": str(source),
        "outputs": results,
        "limitations": [
            "Mesh objects with armature modifiers or shape keys are preserved unchanged in each exported variant.",
            "Decimation may affect silhouette, UVs, normals, material boundaries, and small details; inspect every output.",
            "Generated LODs are separate files; runtime switching/fading must be configured in the game engine.",
            "Validate animations, collisions, normals, and target-device performance after export.",
        ],
    }
    report_path = output_dir / f"{source.stem}_lod_report.json"
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Generated {len(results)} LOD variant(s); source file was not modified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
