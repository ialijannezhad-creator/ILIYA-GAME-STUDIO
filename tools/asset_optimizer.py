#!/usr/bin/env python3
"""Mobile-first GLB/glTF optimization advisor. Reports recommendations; never rewrites assets."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

try:
    from .asset_audit import inspect_asset
except ImportError:
    from asset_audit import inspect_asset

PROFILES: dict[str, dict[str, int]] = {
    "mobile-low": {"triangles": 20_000, "primitives": 20, "materials": 8, "texture_edge": 1024, "joints": 64},
    "mobile-mid": {"triangles": 50_000, "primitives": 40, "materials": 12, "texture_edge": 2048, "joints": 96},
    "desktop": {"triangles": 250_000, "primitives": 120, "materials": 32, "texture_edge": 4096, "joints": 128},
}
SUPPORTED = {".glb", ".gltf"}


def recommend(asset: dict[str, Any], budget: dict[str, int], profile: str) -> list[dict[str, str]]:
    summary = asset.get("summary", {})
    findings: list[dict[str, str]] = []

    def add(priority: str, code: str, action: str) -> None:
        findings.append({"priority": priority, "code": code, "recommendation": action})

    triangles = summary.get("triangles_estimated", 0)
    primitives = summary.get("primitives", 0)
    materials = summary.get("materials", 0)
    if triangles > budget["triangles"]:
        add("high", "TRIANGLE_BUDGET", f"Estimated triangles ({triangles:,}) exceed the {profile} profile ({budget['triangles']:,}). Review silhouette importance and create tested LOD variants.")
    if primitives > budget["primitives"]:
        add("high", "PRIMITIVE_COUNT", f"{primitives} primitives exceed the profile target ({budget['primitives']}); combine compatible geometry where it does not harm culling or material behavior.")
    if materials > budget["materials"]:
        add("medium", "MATERIAL_COUNT", f"{materials} materials exceed the profile target ({budget['materials']}); audit duplicate materials and consolidate only equivalent settings.")
    dimensions = asset.get("texture_dimensions", [])
    oversized = [item for item in dimensions if max(item.get("width", 0), item.get("height", 0)) > budget["texture_edge"]]
    if oversized:
        add("high", "TEXTURE_RESOLUTION", f"{len(oversized)} image(s) exceed {budget['texture_edge']} px on at least one edge; generate lower-resolution variants and visually compare them.")
    if summary.get("max_joints_per_skin", 0) > budget["joints"]:
        add("medium", "SKIN_JOINT_BUDGET", f"Largest skin has {summary['max_joints_per_skin']} joints; inspect unused bones and animation requirements before reducing the rig.")
    known_bytes = summary.get("texture_bytes_known", 0)
    if known_bytes > 8 * 1024 * 1024 and profile.startswith("mobile"):
        add("medium", "TEXTURE_MEMORY", f"Known image payload is {known_bytes / (1024 * 1024):.1f} MiB; consider platform-specific texture formats and mipmaps in the target engine.")
    if summary.get("double_sided_materials", 0):
        add("low", "DOUBLE_SIDED_MATERIALS", f"{summary['double_sided_materials']} material(s) are double-sided; verify whether back-face rendering is needed.")
    if not findings:
        add("info", "WITHIN_STATIC_BUDGETS", "No configured static budget was exceeded. This is not proof of smooth frame rate; test in the target engine on the target device.")
    return findings


def analyze(paths: list[Path], profile: str) -> dict[str, Any]:
    budget = PROFILES[profile]
    assets = []
    for path in paths:
        audited = inspect_asset(path, {
            "max_triangles": budget["triangles"],
            "max_texture_mb": 8 if profile.startswith("mobile") else 64,
            "max_joints": budget["joints"],
        })
        summary = audited.get("summary", {})
        material_details = audited.get("materials", [])
        summary["double_sided_materials"] = sum(1 for item in material_details if item.get("double_sided"))
        assets.append({
            "file": str(path),
            "format": audited.get("format"),
            "summary": summary,
            "issues": audited.get("issues", []),
            "recommendations": recommend(audited, budget, profile),
        })
    return {
        "tool": "IGS 3D Asset Optimization Studio",
        "tool_version": "1.0.0",
        "profile": profile,
        "profile_budget": budget,
        "files_analyzed": len(assets),
        "assets": assets,
        "limitations": [
            "Analysis only: source GLB/glTF files are never modified.",
            "Triangle, primitive, joint, and texture-size figures are static estimates from the glTF structure; unknown embedded or remote resources may be omitted.",
            "Recommendations are review targets, not automatic transformations or guaranteed performance improvements.",
            "Final validation requires visual inspection, target-engine import, and profiling on the actual target device."
        ]
    }


def markdown_report(report: dict[str, Any]) -> str:
    lines = ["# IGS 3D Asset Optimization Report", "",
             f"- **Profile:** {report['profile']}",
             f"- **Files analyzed:** {report['files_analyzed']}", ""]
    for asset in report["assets"]:
        summary = asset.get("summary", {})
        lines += [f"## {Path(asset['file']).name}", "",
                  f"- Estimated triangles: {summary.get('triangles_estimated', 0):,}",
                  f"- Primitives / materials: {summary.get('primitives', 0)} / {summary.get('materials', 0)}",
                  f"- Known texture bytes: {summary.get('texture_bytes_known', 0):,}",
                  "", "### Recommendations", ""]
        lines += [f"- **{item['priority'].upper()} · {item['code']}** — {item['recommendation']}" for item in asset["recommendations"]]
        if asset["issues"]:
            lines += ["", "### Structural audit findings", ""]
            lines += [f"- **{item['severity'].upper()} · {item['code']}** — {item['message']}" for item in asset["issues"]]
        lines.append("")
    lines += ["## Limitations", ""] + [f"- {item}" for item in report["limitations"]]
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate mobile/desktop optimization recommendations for GLB/glTF assets.")
    parser.add_argument("--input", required=True, help="A .glb/.gltf file or directory.")
    parser.add_argument("--profile", choices=sorted(PROFILES), default="mobile-low")
    parser.add_argument("--output", default="artifacts/asset-optimization/report.json")
    parser.add_argument("--markdown", default="artifacts/asset-optimization/report.md")
    args = parser.parse_args()
    root = Path(args.input)
    if not root.exists():
        print(f"Input does not exist: {root}", file=sys.stderr)
        return 2
    if root.is_file():
        paths = [root] if root.suffix.lower() in SUPPORTED else []
    else:
        excluded = {".git", "node_modules", ".venv", "venv", "dist", "build"}
        paths = sorted(p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in SUPPORTED
                       and not any(part in excluded for part in p.relative_to(root).parts[:-1]))
    report = analyze(paths, args.profile)
    output, markdown = Path(args.output), Path(args.markdown)
    output.parent.mkdir(parents=True, exist_ok=True)
    markdown.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    markdown.write_text(markdown_report(report), encoding="utf-8")
    print(f"Optimization analysis: {len(paths)} asset(s), profile={args.profile}; source files unchanged.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
