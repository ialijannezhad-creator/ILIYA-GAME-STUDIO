#!/usr/bin/env python3
"""Static structural audit for Godot and Unity projects."""

from __future__ import annotations
import argparse
import json
import os
import re
import sys
from dataclasses import asdict, dataclass
from pathlib import Path

SKIP = {".git", ".godot", "Library", "Temp", "Logs", "obj", "bin", "Build", "build", "node_modules"}

@dataclass
class Finding:
    level: str
    code: str
    message: str
    path: str = ""

def files_under(root: Path):
    for current, dirs, names in os.walk(root):
        dirs[:] = [d for d in dirs if d not in SKIP]
        for name in names:
            yield Path(current) / name

def detect_engines(root: Path) -> list[str]:
    result = []
    if (root / "project.godot").is_file():
        result.append("godot")
    if (root / "ProjectSettings/ProjectVersion.txt").is_file() and (root / "Assets").is_dir():
        result.append("unity")
    return result

def safe_path(root: Path, raw: str):
    value = raw.strip().replace("\\", "/")
    if value.startswith("res://"):
        value = value[6:]
    value = value.lstrip("/")
    if not value:
        return None, "empty resource path"
    path = (root / value).resolve()
    try:
        path.relative_to(root.resolve())
    except ValueError:
        return None, "path escapes project root"
    return path, None

def check_path(root, raw, source, findings, prefix):
    if raw.startswith(("uid://", "local://")):
        return
    path, error = safe_path(root, raw)
    owner = source.relative_to(root).as_posix()
    if error:
        findings.append(Finding("error", prefix + "_PATH_ESCAPE", raw + ": " + error, owner))
    elif path is not None and not path.exists():
        findings.append(Finding("error", prefix + "_MISSING", "Referenced file does not exist: " + raw, owner))

def audit_godot(root: Path):
    findings = []
    project = root / "project.godot"
    if not project.is_file():
        return findings, {}
    text = project.read_text(encoding="utf-8", errors="replace")
    main = re.search(r'^\\s*run/main_scene\\s*=\\s*"([^"]+)"', text, re.M)
    if main:
        check_path(root, main.group(1), project, findings, "GODOT_MAIN_SCENE")
    else:
        findings.append(Finding("error", "GODOT_MAIN_SCENE_UNSET", "application/run/main_scene is not configured.", "project.godot"))

    in_autoload = False
    for line in text.splitlines():
        value = line.strip()
        section = re.match(r"^\\[([^]]+)\\]$", value)
        if section:
            in_autoload = section.group(1).lower() == "autoload"
        elif in_autoload and "=" in value and not value.startswith(";"):
            rhs = value.split("=", 1)[1].strip()
            match = re.search(r'"(res://[^"]+)"', rhs)
            if match:
                check_path(root, match.group(1), project, findings, "GODOT_AUTOLOAD")

    scenes = 0
    scripts = 0
    refs = set()
    resource_re = re.compile(r'"(res://[^"]+)"')
    for path in files_under(root):
        suffix = path.suffix.lower()
        if suffix in {".tscn", ".tres", ".gd", ".gdshader", ".shader"}:
            if suffix in {".tscn", ".tres"}:
                scenes += 1
            if suffix == ".gd":
                scripts += 1
            source = path.read_text(encoding="utf-8", errors="replace")
            for match in resource_re.finditer(source):
                key = (path, match.group(1))
                if key not in refs:
                    refs.add(key)
                    check_path(root, match.group(1), path, findings, "GODOT_RESOURCE")
    if not scenes:
        findings.append(Finding("warning", "GODOT_NO_SCENES", "No text .tscn or .tres resources were found."))
    return findings, {"scene_resource_files": scenes, "gdscript_files": scripts, "resource_references_checked": len(refs)}

def audit_unity(root: Path):
    findings = []
    version = root / "ProjectSettings/ProjectVersion.txt"
    if not version.is_file():
        findings.append(Finding("error", "UNITY_VERSION_FILE_MISSING", "ProjectSettings/ProjectVersion.txt was not found."))
    elif not re.search(r"^m_EditorVersion:\\s*\\S+", version.read_text(encoding="utf-8", errors="replace"), re.M):
        findings.append(Finding("error", "UNITY_VERSION_INVALID", "m_EditorVersion is missing.", "ProjectSettings/ProjectVersion.txt"))
    if not (root / "Assets").is_dir():
        findings.append(Finding("error", "UNITY_ASSETS_MISSING", "Assets/ directory was not found."))

    manifest = root / "Packages/manifest.json"
    packages = 0
    if manifest.is_file():
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
            deps = data.get("dependencies") if isinstance(data, dict) else None
            if not isinstance(deps, dict):
                raise ValueError("dependencies must be a JSON object")
            packages = len(deps)
        except (OSError, json.JSONDecodeError, ValueError) as exc:
            findings.append(Finding("error", "UNITY_MANIFEST_INVALID", "Invalid Packages/manifest.json: " + str(exc), "Packages/manifest.json"))
    else:
        findings.append(Finding("warning", "UNITY_MANIFEST_MISSING", "Packages/manifest.json was not found."))

    build = root / "ProjectSettings/EditorBuildSettings.asset"
    scenes = []
    if build.is_file():
        content = build.read_text(encoding="utf-8", errors="replace")
        block = re.search(r"(?ms)^\\s*m_Scenes:\\s*(.*?)(?=^\\S|\\Z)", content)
        if block:
            scenes = re.findall(r"(?m)^\\s*path:\\s*(.+?)\\s*$", block.group(1))
        for raw in scenes:
            raw = raw.strip().strip('"').strip("'")
            target, error = safe_path(root, raw)
            if error:
                findings.append(Finding("error", "UNITY_SCENE_PATH_ESCAPE", raw + ": " + error, "ProjectSettings/EditorBuildSettings.asset"))
            elif target is not None and not target.is_file():
                findings.append(Finding("error", "UNITY_BUILD_SCENE_MISSING", "Build scene does not exist: " + raw, "ProjectSettings/EditorBuildSettings.asset"))
        if not scenes:
            findings.append(Finding("warning", "UNITY_NO_BUILD_SCENES", "No scene paths were found in EditorBuildSettings.asset."))
    else:
        findings.append(Finding("warning", "UNITY_BUILD_SETTINGS_MISSING", "EditorBuildSettings.asset was not found."))

    asmdefs = 0
    scripts = 0
    guids = {}
    for path in files_under(root):
        rel = path.relative_to(root).as_posix()
        if path.suffix.lower() == ".asmdef":
            asmdefs += 1
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                if not isinstance(data, dict) or ("references" in data and not isinstance(data["references"], list)):
                    raise ValueError("expected an object with an optional references array")
            except (OSError, json.JSONDecodeError, ValueError) as exc:
                findings.append(Finding("error", "UNITY_ASMDEF_INVALID", str(exc), rel))
        elif path.suffix.lower() == ".cs":
            scripts += 1
        elif path.name.endswith(".meta"):
            content = path.read_text(encoding="utf-8", errors="replace")
            match = re.search(r"^guid:\\s*([0-9a-fA-F]{32})\\s*$", content, re.M)
            if match:
                guid = match.group(1).lower()
                if guid in guids:
                    findings.append(Finding("error", "UNITY_DUPLICATE_GUID", "Duplicate GUID also used by " + guids[guid], rel))
                else:
                    guids[guid] = rel
    return findings, {"build_scenes": len(scenes), "package_dependencies": packages, "assembly_definitions": asmdefs, "csharp_files": scripts, "meta_guids": len(guids)}

def run_audit(root: Path, engines: list[str]):
    reports = []
    for engine in engines:
        findings, metrics = audit_godot(root) if engine == "godot" else audit_unity(root)
        reports.append({"engine": engine, "metrics": metrics, "findings": [asdict(x) for x in findings]})
    if len(engines) > 1:
        reports.append({"engine": "workspace", "metrics": {}, "findings": [asdict(Finding("warning", "MULTIPLE_ENGINES_DETECTED", "Both native engine markers exist at this root; consider auditing separate project folders."))]})
    all_findings = [x for report in reports for x in report["findings"]]
    errors = sum(x["level"] == "error" for x in all_findings)
    warnings = sum(x["level"] == "warning" for x in all_findings)
    return {
        "project": str(root.resolve()), "engines": engines, "engine_reports": reports,
        "summary": {"errors": errors, "warnings": warnings, "passed": errors == 0},
        "scope": "Static structure only. This tool does not run an engine editor, compile scripts, import assets, build exports, launch gameplay, or benchmark a device."
    }

def as_markdown(report):
    lines = [
        "# ILIYA GAME STUDIO — Native Engine Audit", "",
        "Project: " + report["project"],
        "Engines: " + ", ".join(report["engines"]),
        "Errors: " + str(report["summary"]["errors"]),
        "Warnings: " + str(report["summary"]["warnings"]),
        "Status: " + ("PASS" if report["summary"]["passed"] else "FAIL"), "",
        "> Static inspection only; native builds, runtime behavior, and device performance are not verified."
    ]
    for item in report["engine_reports"]:
        lines.extend(["", "## " + item["engine"].title(), "", "### Metrics"])
        for key, value in item["metrics"].items():
            lines.append("- " + key.replace("_", " ").title() + ": " + str(value))
        lines.extend(["", "### Findings"])
        if not item["findings"]:
            lines.append("- No structural issues detected.")
        for finding in item["findings"]:
            lines.append("- **" + finding["level"].upper() + " · " + finding["code"] + "** " + finding["message"])
    return "\\n".join(lines) + "\\n"

def main(argv=None):
    parser = argparse.ArgumentParser(description="Static Godot and Unity project audit.")
    parser.add_argument("--project", type=Path, default=Path("."))
    parser.add_argument("--engine", choices=("auto", "godot", "unity"), default="auto")
    parser.add_argument("--format", choices=("json", "markdown"), default="json")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--strict", action="store_true", help="Treat warnings as failures.")
    args = parser.parse_args(argv)
    root = args.project.expanduser().resolve()
    if not root.is_dir():
        print("Project directory not found: " + str(root), file=sys.stderr)
        return 2
    engines = detect_engines(root) if args.engine == "auto" else [args.engine]
    if not engines:
        print("No Godot or Unity markers detected; use --engine for a partial audit.", file=sys.stderr)
        return 2
    report = run_audit(root, engines)
    output = json.dumps(report, indent=2) if args.format == "json" else as_markdown(report)
    if args.output:
        destination = args.output.expanduser()
        if not destination.is_absolute():
            destination = Path.cwd() / destination
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(output, encoding="utf-8")
        print("Report written to: " + str(destination.resolve()))
        print(json.dumps(report["summary"]))
    else:
        print(output)
    return 1 if report["summary"]["errors"] or (args.strict and report["summary"]["warnings"]) else 0

if __name__ == "__main__":
    raise SystemExit(main())
