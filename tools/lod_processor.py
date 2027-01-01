#!/usr/bin/env python3
"""Create real GLB LOD variants by running Blender's Decimate modifier.

This launcher uses system Python; Blender performs the actual import, mesh
processing, and glTF export in a separate worker process.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

SUPPORTED = {".glb", ".gltf"}


def parse_ratios(value: str) -> list[float]:
    try:
        ratios = [float(part.strip()) for part in value.split(",") if part.strip()]
    except ValueError as exc:
        raise argparse.ArgumentTypeError("LOD ratios must be comma-separated numbers.") from exc
    if not ratios:
        raise argparse.ArgumentTypeError("At least one LOD ratio is required.")
    if any(not 0.01 <= ratio < 1.0 for ratio in ratios):
        raise argparse.ArgumentTypeError("Each LOD ratio must be >= 0.01 and < 1.0.")
    if len(set(ratios)) != len(ratios):
        raise argparse.ArgumentTypeError("LOD ratios must be unique.")
    if len({round(ratio * 100) for ratio in ratios}) != len(ratios):
        raise argparse.ArgumentTypeError("LOD ratios must produce unique percentage-based output names.")
    return sorted(ratios, reverse=True)


def output_name(source: Path, ratio: float) -> str:
    percent = round(ratio * 100)
    return f"{source.stem}_LOD{percent:02d}.glb"


def build_command(blender: str, worker: Path, source: Path, output_dir: Path,
                  ratios: list[float]) -> list[str]:
    return [
        blender, "--background", "--factory-startup", "--python", str(worker),
        "--", "--input", str(source), "--output-dir", str(output_dir),
        "--ratios", ",".join(f"{ratio:.6g}" for ratio in ratios),
    ]


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate real static-mesh LOD variants from GLB/glTF using Blender."
    )
    parser.add_argument("--input", required=True, help="Source .glb or .gltf file; never overwritten.")
    parser.add_argument("--output-dir", default="artifacts/lod", help="Output folder for generated GLB variants.")
    parser.add_argument("--ratios", type=parse_ratios, default=parse_ratios("0.5,0.25"),
                        help="Comma-separated Decimate ratios in [0.01, 1), e.g. 0.5,0.25.")
    parser.add_argument("--blender", help="Blender executable path; otherwise searches PATH.")
    parser.add_argument("--dry-run", action="store_true", help="Print the Blender command without running it.")
    args = parser.parse_args()

    source = Path(args.input).expanduser().resolve()
    if not source.is_file() or source.suffix.lower() not in SUPPORTED:
        print("Input must be an existing .glb or .gltf file.", file=sys.stderr)
        return 2
    output_dir = Path(args.output_dir).expanduser().resolve()
    worker = Path(__file__).with_name("lod_processor_worker.py").resolve()
    blender = args.blender or shutil.which("blender")
    if not blender:
        print("Blender was not found. Install Blender or pass --blender /path/to/blender.", file=sys.stderr)
        return 3

    command = build_command(blender, worker, source, output_dir, args.ratios)
    if args.dry_run:
        print(json.dumps({"command": command, "outputs": [str(output_dir / output_name(source, r)) for r in args.ratios]}, indent=2))
        return 0
    output_dir.mkdir(parents=True, exist_ok=True)
    completed = subprocess.run(command, check=False)
    if completed.returncode:
        return completed.returncode
    expected = [output_dir / output_name(source, ratio) for ratio in args.ratios]
    expected.append(output_dir / f"{source.stem}_lod_report.json")
    missing = [str(path) for path in expected if not path.is_file() or path.stat().st_size == 0]
    if missing:
        print("Blender exited without producing all expected outputs: " + ", ".join(missing), file=sys.stderr)
        return 4
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
