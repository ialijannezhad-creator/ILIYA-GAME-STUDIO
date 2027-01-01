"""Verify that Blender integration generated smaller, separate LOD files."""
import json
import sys
from pathlib import Path

source = Path(sys.argv[1]).resolve()
output_dir = Path(sys.argv[2]).resolve()
report_path = output_dir / f"{source.stem}_lod_report.json"
if not source.is_file() or not report_path.is_file():
    raise SystemExit("LOD integration output or report is missing.")
report = json.loads(report_path.read_text(encoding="utf-8"))
outputs = report.get("outputs", [])
if len(outputs) != 2:
    raise SystemExit(f"Expected 2 LOD outputs, received {len(outputs)}.")
for item in outputs:
    output = Path(item["output"])
    if not output.is_file() or output.stat().st_size == 0:
        raise SystemExit(f"Generated LOD file is missing or empty: {output}")
    if item["triangles_after"] >= item["triangles_before"]:
        raise SystemExit(f"Decimation did not reduce triangles for ratio {item['ratio']}.")
print("Blender LOD integration passed:")
for item in outputs:
    print(f"  ratio={item['ratio']}: {item['triangles_before']} -> {item['triangles_after']} triangles")
