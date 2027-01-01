#!/usr/bin/env python3
"""ILIYA GAME STUDIO project inspector. Python standard library only."""

from __future__ import annotations

import argparse
import ast
import json
import re
import shutil
import sys
from dataclasses import asdict, dataclass
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


SKIP_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "vendor", "dist", "build",
    "Build", "Library", "Temp", "Logs", "obj", "bin", ".godot",
    ".venv", "venv", "__pycache__", ".cache", "coverage",
}
URL_ATTRIBUTES = {"src", "href", "poster", "data-src", "action"}
IMPORT_PATTERNS = [
    re.compile(r"""\b(?:from)\s*["']([^"']+)["']"""),
    re.compile(r"""\bimport\s*["']([^"']+)["']"""),
    re.compile(r"""\bimport\s*\(\s*["']([^"']+)["']\s*\)"""),
    re.compile(r"""\bnew\s+URL\s*\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url"""),
    re.compile(r"""\brequire\s*\(\s*["']([^"']+)["']\s*\)"""),
]


@dataclass
class Finding:
    level: str
    code: str
    message: str
    path: str = ""


class ReferenceParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.references: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for key, value in attrs:
            if key.lower() in URL_ATTRIBUTES and value:
                self.references.append(value.strip())

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)


def is_external_reference(value: str) -> bool:
    value = value.strip()
    if not value or value.startswith("#") or value.startswith("//"):
        return True
    parsed = urlsplit(value)
    if parsed.scheme or parsed.netloc:
        return True
    return False


def is_relative_module_reference(value: str) -> bool:
    value = value.strip()
    return value.startswith(("./", "../", "/"))


def resolve_reference(root: Path, owner_file: Path, value: str) -> tuple[Path | None, str | None]:
    """Resolve a local URL. Returns (path, error); external/empty values return (None, None)."""
    value = value.strip()
    if is_external_reference(value):
        return None, None
    parsed = urlsplit(value)
    raw_path = unquote(parsed.path)
    if not raw_path:
        return None, None
    candidate = (root / raw_path.lstrip("/")) if raw_path.startswith("/") else (owner_file.parent / raw_path)
    root_resolved = root.resolve()
    candidate_resolved = candidate.resolve()
    try:
        candidate_resolved.relative_to(root_resolved)
    except ValueError:
        return None, "reference escapes the project directory"
    return candidate_resolved, None


def detect_engines(root: Path) -> list[str]:
    engines: list[str] = []
    if (root / "project.godot").is_file():
        engines.append("Godot")
    if (root / "ProjectSettings" / "ProjectVersion.txt").is_file() and (root / "Assets").is_dir():
        engines.append("Unity")
    package_file = root / "package.json"
    if package_file.is_file():
        try:
            package = json.loads(package_file.read_text(encoding="utf-8"))
            deps = {}
            deps.update(package.get("dependencies", {}) if isinstance(package, dict) else {})
            deps.update(package.get("devDependencies", {}) if isinstance(package, dict) else {})
            if "three" in deps:
                engines.append("Three.js")
            elif (root / "index.html").is_file():
                engines.append("Web project")
        except (OSError, json.JSONDecodeError):
            pass
    elif (root / "index.html").is_file():
        engines.append("Web project")
    return engines


def iter_project_files(root: Path):
    for current, dirs, files in __import__("os").walk(root):
        dirs[:] = [name for name in dirs if name not in SKIP_DIRS and not name.startswith(".")]
        base = Path(current)
        for filename in files:
            yield base / filename


def add_local_reference_finding(
    root: Path, owner: Path, reference: str, findings: list[Finding], source_kind: str
) -> None:
    if is_external_reference(reference):
        return
    if source_kind == "module" and not is_relative_module_reference(reference):
        return
    target, error = resolve_reference(root, owner, reference)
    relative_owner = owner.relative_to(root).as_posix()
    if error:
        findings.append(Finding("error", "PATH_ESCAPE", f"{reference!r}: {error}", relative_owner))
    elif target is not None and not target.exists():
        findings.append(Finding("error", "MISSING_REFERENCE", f"Missing local reference: {reference}", relative_owner))


def scan_project(project_path: Path) -> tuple[list[str], list[Finding], int]:
    root = project_path.expanduser().resolve()
    findings: list[Finding] = []
    if not root.exists() or not root.is_dir():
        return [], [Finding("error", "INVALID_PROJECT_PATH", "Project path does not exist or is not a directory.", str(project_path))], 0

    files = list(iter_project_files(root))
    engines = detect_engines(root)

    package_path = root / "package.json"
    if package_path.is_file():
        try:
            package = json.loads(package_path.read_text(encoding="utf-8"))
            if not isinstance(package, dict):
                findings.append(Finding("error", "INVALID_PACKAGE_JSON", "package.json must contain a JSON object.", "package.json"))
        except (OSError, json.JSONDecodeError) as exc:
            findings.append(Finding("error", "INVALID_PACKAGE_JSON", f"Cannot parse package.json: {exc}", "package.json"))

    unity_manifest = root / "Packages" / "manifest.json"
    if unity_manifest.is_file():
        try:
            json.loads(unity_manifest.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            findings.append(Finding("error", "INVALID_UNITY_MANIFEST", f"Cannot parse Unity package manifest: {exc}", "Packages/manifest.json"))

    godot_config = root / "project.godot"
    if godot_config.is_file():
        try:
            config_text = godot_config.read_text(encoding="utf-8", errors="replace")
            match = re.search(r'^run/main_scene\s*=\s*"res://([^"]+)"', config_text, re.MULTILINE)
            if match:
                scene_path = root / unquote(match.group(1))
                if not scene_path.is_file():
                    findings.append(Finding("error", "MISSING_GODOT_MAIN_SCENE", f"Configured main scene not found: res://{match.group(1)}", "project.godot"))
        except OSError as exc:
            findings.append(Finding("error", "GODOT_CONFIG_READ", str(exc), "project.godot"))

    for file_path in files:
        suffix = file_path.suffix.lower()
        try:
            if suffix == ".html":
                parser = ReferenceParser()
                parser.feed(file_path.read_text(encoding="utf-8", errors="replace"))
                for reference in parser.references:
                    add_local_reference_finding(root, file_path, reference, findings, "html")
            elif suffix in {".js", ".mjs", ".cjs"}:
                source = file_path.read_text(encoding="utf-8", errors="replace")
                for pattern in IMPORT_PATTERNS:
                    for match in pattern.finditer(source):
                        add_local_reference_finding(root, file_path, match.group(1), findings, "module")
            elif suffix == ".py":
                source = file_path.read_text(encoding="utf-8", errors="replace")
                try:
                    ast.parse(source, filename=str(file_path))
                except SyntaxError as exc:
                    rel = file_path.relative_to(root).as_posix()
                    findings.append(Finding("error", "PYTHON_SYNTAX", f"Line {exc.lineno}: {exc.msg}", rel))
        except OSError as exc:
            findings.append(Finding("warning", "FILE_READ", str(exc), file_path.relative_to(root).as_posix()))

    if not engines:
        findings.append(Finding("info", "ENGINE_NOT_DETECTED", "No supported engine marker detected at the project root. This can be normal for a library or a custom layout."))
    if not findings:
        findings.append(Finding("info", "CLEAN_SCAN", "No structural issues were detected by the available checks."))
    return engines, findings, len(files)


def format_report(root: Path, engines: list[str], findings: list[Finding], file_count: int) -> str:
    errors = sum(item.level == "error" for item in findings)
    warnings = sum(item.level == "warning" for item in findings)
    lines = [
        "# ILIYA GAME STUDIO — Project Validation Report",
        "",
        f"- Project: `{root.resolve()}`",
        f"- Detected engine(s): {', '.join(engines) if engines else 'Not detected'}",
        f"- Files scanned: {file_count}",
        f"- Errors: {errors}",
        f"- Warnings: {warnings}",
        "",
        "> This is a static structural scan. It does not prove that the game runs, looks correct, or performs well on target hardware.",
        "",
        "## Findings",
    ]
    for item in findings:
        location = f" — `{item.path}`" if item.path else ""
        lines.append(f"- **{item.level.upper()} · {item.code}**{location}: {item.message}")
    return "\n".join(lines) + "\n"


def command_doctor(project_path: Path) -> int:
    root = project_path.expanduser().resolve()
    if not root.is_dir():
        print(f"Project directory not found: {root}", file=sys.stderr)
        return 2
    print("ILIYA GAME STUDIO — Environment Doctor")
    print(f"Project: {root}")
    engines = detect_engines(root)
    print("Detected engine(s): " + (", ".join(engines) if engines else "none"))
    candidates = {
        "Python": ["python3", "python"],
        "Node.js": ["node"],
        "npm": ["npm"],
        "Git": ["git"],
        "Godot": ["godot", "godot4"],
        "Unity": ["Unity", "unity"],
    }
    for label, names in candidates.items():
        found = next((shutil.which(name) for name in names if shutil.which(name)), None)
        print(f"{label}: {found if found else 'not found on PATH'}")
    print("\nDoctor checks tool availability only; it does not build or launch the game.")
    return 0


def command_validate(project_path: Path, as_json: bool, strict: bool) -> int:
    root = project_path.expanduser().resolve()
    engines, findings, file_count = scan_project(root)
    errors = sum(item.level == "error" for item in findings)
    warnings = sum(item.level == "warning" for item in findings)
    if as_json:
        payload = {
            "project": str(root),
            "engines": engines,
            "files_scanned": file_count,
            "summary": {"errors": errors, "warnings": warnings},
            "findings": [asdict(item) for item in findings],
            "scope": "Static structural checks only; no runtime or visual verification.",
        }
        print(json.dumps(payload, indent=2))
    else:
        print(format_report(root, engines, findings, file_count))
    return 1 if errors or (strict and warnings) else 0


def command_report(project_path: Path, output: Path | None) -> int:
    root = project_path.expanduser().resolve()
    engines, findings, file_count = scan_project(root)
    report = format_report(root, engines, findings, file_count)
    if output:
        destination = output.expanduser()
        if not destination.is_absolute():
            destination = Path.cwd() / destination
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(report, encoding="utf-8")
        print(f"Report written to: {destination.resolve()}")
    else:
        print(report)
    return 1 if any(item.level == "error" for item in findings) else 0


def command_serve(project_path: Path, port: int) -> int:
    root = project_path.expanduser().resolve()
    if not root.is_dir():
        print(f"Project directory not found: {root}", file=sys.stderr)
        return 2
    handler = lambda *args, **kwargs: SimpleHTTPRequestHandler(*args, directory=str(root), **kwargs)
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    print(f"Serving {root} at http://127.0.0.1:{port}/")
    print("Local-only preview. Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nPreview server stopped.")
    finally:
        server.server_close()
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="igs",
        description="Inspect and validate a game project with ILIYA GAME STUDIO.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    doctor = sub.add_parser("doctor", help="Show detected engine and local development tools.")
    doctor.add_argument("project", nargs="?", type=Path, default=Path("."))

    validate = sub.add_parser("validate", help="Check project structure and local references.")
    validate.add_argument("project", nargs="?", type=Path, default=Path("."))
    validate.add_argument("--json", action="store_true", help="Emit machine-readable JSON.")
    validate.add_argument("--strict", action="store_true", help="Return failure when warnings exist.")

    report = sub.add_parser("report", help="Create a Markdown validation report.")
    report.add_argument("project", nargs="?", type=Path, default=Path("."))
    report.add_argument("--output", type=Path, help="Write report to this file instead of stdout.")

    serve = sub.add_parser("serve", help="Serve a project on localhost for browser preview.")
    serve.add_argument("project", nargs="?", type=Path, default=Path("."))
    serve.add_argument("--port", type=int, default=8000)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "doctor":
        return command_doctor(args.project)
    if args.command == "validate":
        return command_validate(args.project, args.json, args.strict)
    if args.command == "report":
        return command_report(args.project, args.output)
    if args.command == "serve":
        if not 1 <= args.port <= 65535:
            print("Port must be between 1 and 65535.", file=sys.stderr)
            return 2
        return command_serve(args.project, args.port)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
