"""Create a deterministic mesh fixture for the Blender LOD integration job."""
import argparse
import sys
from pathlib import Path

import bpy


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    args = parser.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.0)
    obj = bpy.context.object
    obj.name = "IGS_LOD_TestSphere"
    output = Path(args.output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB")
    if not output.is_file() or output.stat().st_size == 0:
        raise RuntimeError(f"Blender failed to write the GLB fixture: {output}")
    print(f"Created deterministic LOD fixture: {output}")


if __name__ == "__main__":
    main()
