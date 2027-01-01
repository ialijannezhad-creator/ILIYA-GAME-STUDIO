#!/usr/bin/env python3
"""Manifest-driven intake and structural QA for the IGS 3D asset library."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

try:
    from .asset_audit import inspect_asset
except ImportError:  # direct script execution
    from asset_audit import inspect_asset

SUPPORTED = {".glb", ".gltf"}
REQUIRED = ("path", "creator", "source_url", "license", "intended_role", "redistribution_approved")


def add_issue(items: list[dict[str, str]], severity: str, code: str, message: str) -> None:
    items.append({"severity": severity, "code": code, "message": message})


def safe_asset_path(library: Path, relative: Any) -> Path | None:
    if not isinstance(relative, str) or not relative.strip():
        return None
    candidate = Path(relative)
    if candidate.is_absolute():
        return None
    resolved = (library / candidate).resolve()
    try:
        resolved.relative_to(library.resolve())
    except ValueError:
        return None
    return resolved


def load_manifest(path: Path) -> tuple[dict[str, Any], list[dict[str, str]]]:
    issues: list[dict[str, str]] = []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        add_issue(issues, "error", "MANIFEST_MISSING", f"Manifest not found: {path}")
        return {"schema_version": 1, "assets": []}, issues
    except (OSError, json.JSONDecodeError) as exc:
        add_issue(issues, "error", "MANIFEST_INVALID", f"Could not read manifest: {exc}")
        return {"schema_version": 1, "assets": []}, issues
    if not isinstance(data, dict) or data.get("schema_version") != 1 or not isinstance(data.get("assets"), list):
        add_issue(issues, "error", "MANIFEST_SCHEMA_INVALID", "Manifest must be an object with schema_version=1 and an assets array.")
        return {"schema_version": 1, "assets": []}, issues
    return data, issues


def process_library(library: Path, manifest_path: Path, budgets: dict[str, Any]) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    manifest, load_issues = load_manifest(manifest_path)
    issues.extend(load_issues)
    entries: list[dict[str, Any]] = []
    seen: set[str] = set()
    audited: list[dict[str, Any]] = []
    for index, entry in enumerate(manifest.get("assets", [])):
        if not isinstance(entry, dict):
            add_issue(issues, "error", "ENTRY_INVALID", f"assets[{index}] must be an object.")
            continue
        missing = [key for key in REQUIRED if key not in entry]
        if missing:
            add_issue(issues, "error", "METADATA_MISSING", f"assets[{index}] is missing: {', '.join(missing)}.")
            continue
        rel = entry["path"]
        asset_path = safe_asset_path(library, rel)
        if asset_path is None:
            add_issue(issues, "error", "PATH_UNSAFE", f"assets[{index}] has an unsafe or invalid path.")
            continue
        normalized = asset_path.relative_to(library.resolve()).as_posix()
        if normalized in seen:
            add_issue(issues, "error", "PATH_DUPLICATE", f"Asset path is registered more than once: {normalized}")
            continue
        seen.add(normalized)
        if asset_path.suffix.lower() not in SUPPORTED:
            add_issue(issues, "error", "FORMAT_UNSUPPORTED", f"{normalized} is not .glb or .gltf.")
            continue
        if not asset_path.is_file():
            add_issue(issues, "error", "ASSET_FILE_MISSING", f"Registered asset does not exist: {normalized}")
            continue
        if not all(isinstance(entry.get(key), str) and entry[key].strip() for key in ("creator", "source_url", "license", "intended_role")):
            add_issue(issues, "error", "METADATA_VALUE_INVALID", f"{normalized} needs non-empty creator, source_url, license, and intended_role.")
        if entry.get("redistribution_approved") is not True:
            add_issue(issues, "error", "REDISTRIBUTION_NOT_APPROVED", f"{normalized} is not explicitly approved for redistribution.")
        audited.append(inspect_asset(asset_path, budgets))
        entries.append({key: entry.get(key) for key in REQUIRED})
    discovered = {
        p.resolve().relative_to(library.resolve()).as_posix()
        for p in library.rglob("*")
        if p.is_file() and p.suffix.lower() in SUPPORTED
        and not any(part in {".git", "node_modules"} for part in p.relative_to(library).parts[:-1])
    }
    for unregistered in sorted(discovered - seen):
        add_issue(issues, "error", "ASSET_UNREGISTERED", f"3D asset is not listed in the manifest: {unregistered}")
    for asset in audited:
        for finding in asset.get("issues", []):
            issues.append({**finding, "asset": Path(asset["file"]).name})
    errors = sum(item["severity"] == "error" for item in issues)
    warnings = sum(item["severity"] == "warning" for item in issues)
    return {
        "tool": "IGS 3D Asset Production Intake",
        "tool_version": "1.0.0",
        "library": str(library),
        "manifest": str(manifest_path),
        "registered_assets": entries,
        "assets_audited": audited,
        "files_discovered": len(discovered),
        "files_audited": len(audited),
        "errors": errors,
        "warnings": warnings,
        "status": "blocked" if errors else ("ready-for-visual-review" if audited else "empty-library"),
        "issues": issues,
        "limitations": [
            "This pipeline validates metadata, file references, and glTF structure; it does not generate or render 3D models.",
            "A successful audit does not prove visual quality, license ownership, shader performance, or physical-device frame rate.",
            "A human must verify provenance, license terms, appearance, scale, rigging, and animation behavior before shipping."
        ]
    }


def markdown_report(report: dict[str, Any]) -> str:
    lines = ["# IGS 3D Asset Intake Report", "", f"- **Status:** {report['status']}",
             f"- **Registered and audited:** {report['files_audited']}",
             f"- **Discovered files:** {report['files_discovered']}",
             f"- **Errors:** {report['errors']}", f"- **Warnings:** {report['warnings']}", ""]
    for asset in report["assets_audited"]:
        summary = asset.get("summary", {})
        lines.extend([f"## {Path(asset['file']).name}", "",
                      f"- Meshes: {summary.get('meshes', 0)}",
                      f"- Estimated triangles: {summary.get('triangles_estimated', 0)}",
                      f"- Materials / images: {summary.get('materials', 0)} / {summary.get('images', 0)}",
                      f"- Skins / animation clips: {summary.get('skins', 0)} / {summary.get('animations', 0)}", ""])
    if report["issues"]:
        lines.extend(["## Findings", ""])
        lines.extend(f"- **{item['severity'].upper()} / {item['code']}** — {item['message']}" for item in report["issues"])
        lines.append("")
    lines.extend(["## Limits", ""] + [f"- {item}" for item in report["limitations"]])
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate asset provenance manifest and audit registered GLB/glTF files.")
    parser.add_argument("--library", default="assets/game-library")
    parser.add_argument("--manifest", default="assets/game-library/asset-manifest.json")
    parser.add_argument("--output", default="artifacts/asset-production/report.json")
    parser.add_argument("--markdown", default="artifacts/asset-production/report.md")
    parser.add_argument("--max-triangles", type=int)
    parser.add_argument("--max-texture-mb", type=float)
    parser.add_argument("--max-joints", type=int)
    args = parser.parse_args()
    library = Path(args.library)
    if not library.is_dir():
        print(f"Asset library directory not found: {library}", file=sys.stderr)
        return 2
    report = process_library(library, Path(args.manifest), {
        "max_triangles": args.max_triangles,
        "max_texture_mb": args.max_texture_mb,
        "max_joints": args.max_joints,
    })
    output = Path(args.output)
    markdown = Path(args.markdown)
    output.parent.mkdir(parents=True, exist_ok=True)
    markdown.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    markdown.write_text(markdown_report(report), encoding="utf-8")
    print(f"Asset intake: {report['status']} — {report['files_audited']} audited, {report['errors']} error(s), {report['warnings']} warning(s).")
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
