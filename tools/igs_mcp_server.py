#!/usr/bin/env python3
"""Small, dependency-free MCP server exposing safe IGS production tools over stdio.

Only fixed, allow-listed project operations are exposed. There is deliberately no
arbitrary shell, Python, script-path, network, or secret-inspection tool.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
TOOLS_DIR = ROOT / "tools"
PROTOCOL_VERSION = "2024-11-05"
SERVER_NAME = "igs-production-toolchain"
SERVER_VERSION = "1.0.0"
MAX_OUTPUT_CHARS = 14000

TOOL_SCHEMAS: list[dict[str, Any]] = [
    {
        "name": "igs_toolchain_status",
        "description": "Read-only inventory of Blender, Godot, Unity, Unreal, Node.js, npm and Playwright availability in this agent environment. Does not install anything.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "igs_plan_game_production",
        "description": "Create a new, non-overwriting IGS production package from a structured game brief. Writes an engine-specific starter scaffold, production brief, specialist task graph, asset provenance manifest, QA acceptance checklist and Copilot build task under project_path/games/<safe-slug>. This prepares work; it does not generate a finished playable game or call an LLM.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_path": {"type": "string", "description": "Existing repository-relative workspace folder; use '.' for the repository root."},
                "title": {"type": "string", "maxLength": 80},
                "concept": {"type": "string", "maxLength": 4000},
                "genre": {"type": "string", "enum": ["racing", "platformer", "exploration", "puzzle", "adventure", "simulation", "arcade"]},
                "engine": {"type": "string", "enum": ["web-threejs", "godot", "unity", "unreal"]},
                "core_loop": {"type": "string", "maxLength": 1200},
                "target_platforms": {"type": "array", "items": {"type": "string", "enum": ["android-mobile", "desktop", "web", "ios", "console"]}, "minItems": 1, "maxItems": 5},
                "target_devices": {"type": "array", "items": {"type": "string", "maxLength": 100}, "minItems": 1, "maxItems": 8},
                "camera": {"type": "string", "maxLength": 100},
                "visual_direction": {"type": "string", "maxLength": 500},
                "features": {"type": "array", "items": {"type": "string", "maxLength": 240}, "minItems": 1, "maxItems": 12},
                "constraints": {"type": "array", "items": {"type": "string", "maxLength": 240}, "maxItems": 12},
                "performance_target": {"type": "string", "maxLength": 300},
                "notes": {"type": "string", "maxLength": 1000}
            },
            "required": ["project_path", "title", "concept", "genre", "engine", "core_loop"],
            "additionalProperties": false
        }
    },
    {
        "name": "igs_project_audit",
        "description": "Run IGS static project-structure audit for a repository-relative Godot or Unity project folder. Does not launch an engine.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_path": {"type": "string", "description": "Project folder relative to the IGS repository root; use '.' for the root."},
                "engine": {"type": "string", "enum": ["auto", "godot", "unity"], "default": "auto"},
            },
            "required": ["project_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "igs_asset_audit",
        "description": "Read-only structural audit of GLB/glTF files in a repository-contained asset file or folder. Reports meshes, estimated triangles, materials, textures, skins, animations and structural errors; it does not render.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_path": {"type": "string", "description": "Game project folder relative to the IGS repository root."},
                "asset_path": {"type": "string", "description": "GLB/glTF file or asset folder relative to project_path."},
                "max_triangles": {"type": "integer", "minimum": 1, "maximum": 2000000},
            },
            "required": ["project_path", "asset_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "igs_generate_demo_vehicle",
        "description": "Use an installed Blender executable and the repository-owned fixed procedural script to create an original rally vehicle .blend, .glb and geometry-derived CPU preview PNG. Writes only inside project_path/artifacts/igs-mcp/vehicle-demo. No arbitrary script execution.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_path": {"type": "string", "description": "Game project folder relative to the IGS repository root."},
            },
            "required": ["project_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "igs_web_qa",
        "description": "Run the existing local browser smoke-test runner against a repository-contained web game using its project-owned igs.webqa.json. Captures screenshots, console/network findings and browser-observed frame timing. Requires Node.js and Playwright.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_path": {"type": "string", "description": "Web game folder relative to the IGS repository root."},
                "config_path": {"type": "string", "default": "igs.webqa.json", "description": "QA config relative to project_path."},
            },
            "required": ["project_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "igs_godot_validate",
        "description": "Run the existing Godot headless import, GDScript check, configured test, main-scene smoke and optional configured export pipeline. Requires a matching Godot editor executable on PATH.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_path": {"type": "string", "description": "Folder containing project.godot, relative to the IGS repository root."},
                "timeout_seconds": {"type": "integer", "minimum": 30, "maximum": 900, "default": 180},
            },
            "required": ["project_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "igs_unity_validate",
        "description": "Run the existing Unity batch import/compilation and configured EditMode/PlayMode tests. A player build runs only if the project-owned igs.unity.json explicitly enables it. Requires a matching licensed Unity Editor on PATH.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_path": {"type": "string", "description": "Unity project folder relative to the IGS repository root."},
                "timeout_seconds": {"type": "integer", "minimum": 60, "maximum": 1800, "default": 900},
            },
            "required": ["project_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "igs_unreal_automation_test",
        "description": "Run a bounded Unreal Editor automation-test filter for a repository-contained .uproject. Requires UnrealEditor-Cmd or UnrealEditor installed. The returned status distinguishes process completion from a reviewed test report.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_file": {"type": "string", "description": "Path to a .uproject file relative to the IGS repository root."},
                "test_filter": {"type": "string", "description": "A single Unreal automation test/group filter; only letters, digits, underscore, dot, colon, plus, slash and hyphen are accepted."},
                "timeout_seconds": {"type": "integer", "minimum": 60, "maximum": 1800, "default": 900},
            },
            "required": ["project_file", "test_filter"],
            "additionalProperties": False,
        },
    },
]

TOOL_NAMES = {tool["name"] for tool in TOOL_SCHEMAS}


class ToolError(Exception):
    """An expected, user-correctable tool error."""


def _safe_path(base: Path, raw: Any, label: str, *, must_exist: bool = True, want_dir: bool | None = None) -> Path:
    if not isinstance(raw, str) or not raw.strip():
        raise ToolError(f"{label} must be a non-empty repository-relative path.")
    candidate = Path(raw)
    if candidate.is_absolute() or ".." in candidate.parts:
        raise ToolError(f"{label} must not be absolute or contain '..'.")
    resolved = (base.resolve() / candidate).resolve()
    try:
        resolved.relative_to(base.resolve())
    except ValueError as exc:
        raise ToolError(f"{label} resolves outside the permitted project folder.") from exc
    if must_exist and not resolved.exists():
        raise ToolError(f"{label} does not exist: {raw}")
    if want_dir is True and resolved.exists() and not resolved.is_dir():
        raise ToolError(f"{label} must be a directory.")
    if want_dir is False and resolved.exists() and not resolved.is_file():
        raise ToolError(f"{label} must be a file.")
    return resolved


def _project(raw: Any) -> Path:
    project = _safe_path(ROOT, raw, "project_path", want_dir=True)
    if not project.is_dir():
        raise ToolError("project_path must point to an existing directory.")
    return project


def _bounded_timeout(value: Any, default: int, minimum: int, maximum: int) -> int:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
        raise ToolError(f"timeout_seconds must be an integer between {minimum} and {maximum}.")
    return value


def _child_env() -> dict[str, str]:
    """Pass only ordinary runtime paths/localization, never agent/provider credentials."""
    allowed = {
        "PATH", "HOME", "TMPDIR", "TMP", "TEMP", "SystemRoot", "WINDIR",
        "USERPROFILE", "APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME",
        "XDG_CACHE_HOME", "XDG_DATA_HOME", "LANG", "LC_ALL",
    }
    env = {key: value for key, value in os.environ.items() if key in allowed or key.startswith("LC_")}
    env["PYTHONNOUSERSITE"] = "1"
    env["PYTHONUNBUFFERED"] = "1"
    return env


def _run(command: list[str], *, cwd: Path, timeout: int) -> dict[str, Any]:
    started = time.perf_counter()
    try:
        completed = subprocess.run(
            command,
            cwd=str(cwd),
            env=_child_env(),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            check=False,
            shell=False,
        )
    except FileNotFoundError:
        return {"status": "unavailable", "error": f"Executable not found: {command[0]}", "duration_seconds": round(time.perf_counter() - started, 3)}
    except subprocess.TimeoutExpired as exc:
        stdout = exc.stdout.decode(errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
        stderr = exc.stderr.decode(errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or "")
        return {
            "status": "timeout",
            "error": f"Process exceeded the {timeout}-second timeout.",
            "stdout": stdout[-MAX_OUTPUT_CHARS:],
            "stderr": stderr[-MAX_OUTPUT_CHARS:],
            "duration_seconds": round(time.perf_counter() - started, 3),
        }
    return {
        "status": "completed" if completed.returncode == 0 else "failed",
        "return_code": completed.returncode,
        "stdout": (completed.stdout or "")[-MAX_OUTPUT_CHARS:],
        "stderr": (completed.stderr or "")[-MAX_OUTPUT_CHARS:],
        "duration_seconds": round(time.perf_counter() - started, 3),
    }


def _toolchain_status(_: dict[str, Any]) -> dict[str, Any]:
    candidates = {
        "blender": ["blender"],
        "godot": ["godot", "godot4"],
        "unity": ["Unity", "unity-editor"],
        "unreal": ["UnrealEditor-Cmd", "UnrealEditor"],
        "node": ["node"],
        "npm": ["npm"],
    }
    found: dict[str, Any] = {}
    for label, names in candidates.items():
        executable = next((shutil.which(name) for name in names if shutil.which(name)), None)
        found[label] = {"available": executable is not None, "executable": executable}
    node = found["node"]["executable"]
    if node:
        probe = _run([node, "-e", "import('playwright').then(()=>process.exit(0)).catch(()=>process.exit(2))"], cwd=ROOT, timeout=8)
        found["playwright"] = {"available": probe["status"] == "completed", "probe": "node package import"}
    else:
        found["playwright"] = {"available": False, "probe": "Node.js not found"}
    return {
        "tool": SERVER_NAME,
        "status": "ok",
        "tools": found,
        "notes": [
            "Availability means an executable or package was found; it does not prove a project can build.",
            "Unreal and Unity may require large installations, matching versions, modules and valid licenses.",
            "This server does not install engines or access credentials."
        ],
    }


def _project_audit(args: dict[str, Any]) -> dict[str, Any]:
    project = _project(args.get("project_path"))
    engine = args.get("engine", "auto")
    if engine not in {"auto", "godot", "unity"}:
        raise ToolError("engine must be auto, godot, or unity.")
    command = [
        sys.executable, str(TOOLS_DIR / "engine_audit.py"),
        "--project", str(project), "--engine", engine, "--format", "json"
    ]
    result = _run(command, cwd=ROOT, timeout=60)
    result["tool"] = "IGS native engine static audit"
    result["scope"] = "Static structure only; this does not import assets, compile, launch gameplay, render, or benchmark a device."
    if result.get("stdout"):
        try:
            result["report"] = json.loads(result["stdout"])
        except json.JSONDecodeError:
            pass
    return result


def _asset_audit(args: dict[str, Any]) -> dict[str, Any]:
    project = _project(args.get("project_path"))
    asset_path = _safe_path(project, args.get("asset_path"), "asset_path")
    if not (asset_path.is_file() and asset_path.suffix.lower() in {".glb", ".gltf"}) and not asset_path.is_dir():
        raise ToolError("asset_path must be a .glb/.gltf file or a directory.")
    command = [
        sys.executable, str(TOOLS_DIR / "asset_audit.py"),
        "--input", str(asset_path),
    ]
    max_triangles = args.get("max_triangles")
    if max_triangles is not None:
        if isinstance(max_triangles, bool) or not isinstance(max_triangles, int) or not 1 <= max_triangles <= 2_000_000:
            raise ToolError("max_triangles must be an integer between 1 and 2,000,000.")
        command.extend(["--max-triangles", str(max_triangles)])
    output = project / "artifacts" / "igs-mcp" / "asset-audit.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    command.extend(["--output", str(output)])
    result = _run(command, cwd=project, timeout=120)
    result["report_path"] = output.relative_to(project).as_posix()
    if output.is_file():
        try:
            result["report"] = json.loads(output.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            result["report_readable"] = False
    return result


def _generate_demo_vehicle(args: dict[str, Any]) -> dict[str, Any]:
    project = _project(args.get("project_path"))
    blender = shutil.which("blender")
    if not blender:
        return {
            "status": "unavailable",
            "reason": "Blender is not installed in this agent environment.",
            "next_step": "Use the IGS 3D Asset Pipeline GitHub Actions workflow to generate the procedural GLB, BLEND and PNG artifact.",
        }
    script = TOOLS_DIR / "blender" / "generate_rally_vehicle.py"
    if not script.is_file():
        raise ToolError("The repository-owned Blender generator script is missing.")
    output = project / "artifacts" / "igs-mcp" / "vehicle-demo"
    output.mkdir(parents=True, exist_ok=True)
    command = [
        blender, "--background", "--factory-startup",
        "--python", str(script), "--", "--output-dir", str(output)
    ]
    result = _run(command, cwd=project, timeout=300)
    expected = ["rally_vehicle.glb", "rally_vehicle.blend", "rally_vehicle_preview.png"]
    result["artifacts"] = [
        {"path": (output / name).relative_to(project).as_posix(), "exists": (output / name).is_file()}
        for name in expected
    ]
    result["complete_asset_set"] = all(item["exists"] for item in result["artifacts"])
    return result


def _web_qa(args: dict[str, Any]) -> dict[str, Any]:
    project = _project(args.get("project_path"))
    config = _safe_path(project, args.get("config_path", "igs.webqa.json"), "config_path", want_dir=False)
    if not config.is_file():
        raise ToolError("The configured igs.webqa.json file was not found in the project.")
    node = shutil.which("node")
    if not node:
        return {"status": "unavailable", "reason": "Node.js is not installed."}
    runner = TOOLS_DIR / "web_qa.mjs"
    output = project / "artifacts" / "igs-mcp" / "web-qa"
    output.mkdir(parents=True, exist_ok=True)
    command = [
        node, str(runner),
        "--project", str(project),
        "--config", str(config),
        "--output", str(output),
    ]
    result = _run(command, cwd=project, timeout=180)
    result["report_path"] = (output / "report.json").relative_to(project).as_posix()
    result["screenshots_path"] = output.relative_to(project).as_posix()
    report = output / "report.json"
    if report.is_file():
        try:
            result["report"] = json.loads(report.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            result["report_readable"] = False
    return result


def _godot_validate(args: dict[str, Any]) -> dict[str, Any]:
    project = _project(args.get("project_path"))
    timeout = _bounded_timeout(args.get("timeout_seconds"), 180, 30, 900)
    godot = shutil.which("godot") or shutil.which("godot4")
    if not godot:
        return {"status": "unavailable", "reason": "Godot editor executable was not found on PATH."}
    output = project / "artifacts" / "igs-mcp" / "godot-report.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    command = [
        sys.executable, str(TOOLS_DIR / "godot_ci.py"),
        "--project", str(project), "--godot-bin", godot,
        "--timeout", str(timeout), "--output", str(output),
    ]
    result = _run(command, cwd=ROOT, timeout=timeout * 5 + 30)
    result["report_path"] = output.relative_to(project).as_posix()
    if output.is_file():
        try:
            result["report"] = json.loads(output.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            result["report_readable"] = False
    return result


def _unity_validate(args: dict[str, Any]) -> dict[str, Any]:
    project = _project(args.get("project_path"))
    timeout = _bounded_timeout(args.get("timeout_seconds"), 900, 60, 1800)
    unity = shutil.which("Unity") or shutil.which("unity-editor")
    if not unity:
        return {"status": "unavailable", "reason": "Unity Editor executable was not found on PATH."}
    output_dir = project / "artifacts" / "igs-mcp" / "unity"
    output_dir.mkdir(parents=True, exist_ok=True)
    output = output_dir / "report.json"
    command = [
        sys.executable, str(TOOLS_DIR / "unity_ci.py"),
        "--project", str(project), "--editor", unity,
        "--output-dir", str(output_dir), "--timeout", str(timeout),
        "--output", str(output),
    ]
    result = _run(command, cwd=ROOT, timeout=timeout * 4 + 60)
    result["report_path"] = output.relative_to(project).as_posix()
    if output.is_file():
        try:
            result["report"] = json.loads(output.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            result["report_readable"] = False
    return result


def _unreal_automation_test(args: dict[str, Any]) -> dict[str, Any]:
    project_file = _safe_path(ROOT, args.get("project_file"), "project_file", want_dir=False)
    if project_file.suffix.lower() != ".uproject":
        raise ToolError("project_file must point to a .uproject file.")
    raw_filter = args.get("test_filter")
    if not isinstance(raw_filter, str) or not re.fullmatch(r"[A-Za-z0-9_.:+/-]{1,180}", raw_filter):
        raise ToolError("test_filter contains unsupported characters; use one simple Unreal test/group filter.")
    timeout = _bounded_timeout(args.get("timeout_seconds"), 900, 60, 1800)
    editor = shutil.which("UnrealEditor-Cmd") or shutil.which("UnrealEditor")
    if not editor:
        return {"status": "unavailable", "reason": "UnrealEditor-Cmd/UnrealEditor was not found on PATH."}
    output = project_file.parent / "artifacts" / "igs-mcp" / "unreal-report"
    output.mkdir(parents=True, exist_ok=True)
    command = [
        editor, str(project_file), "-unattended", "-nop4", "-nullrhi",
        f"-ExecCmds=Automation RunTest {raw_filter};Quit",
        f"-ReportExportPath={output}",
    ]
    result = _run(command, cwd=project_file.parent, timeout=timeout)
    report_files = [p.relative_to(project_file.parent).as_posix() for p in output.rglob("*") if p.is_file()]
    result["report_directory"] = output.relative_to(project_file.parent).as_posix()
    result["report_files"] = report_files[:100]
    result["interpretation"] = (
        "Review the exported Unreal automation report before marking the tests passed."
        if result["status"] == "completed" else
        "The engine process did not complete successfully; inspect stdout/stderr and any report files."
    )
    return result


def _plan_game_production(args: dict[str, Any]) -> dict[str, Any]:
    project = _project(args.get("project_path"))
    raw_brief = {
        key: args[key]
        for key in (
            "title", "concept", "genre", "engine", "core_loop",
            "target_platforms", "target_devices", "camera",
            "visual_direction", "features", "constraints",
            "performance_target", "notes",
        )
        if key in args
    }
    sys.path.insert(0, str(TOOLS_DIR))
    try:
        from game_production_pipeline import create_production_package, ProductionPipelineError
        report = create_production_package(raw_brief, project / "games")
    except ProductionPipelineError as exc:
        raise ToolError(str(exc)) from exc
    destination = Path(report["destination"]).resolve()
    try:
        destination.relative_to(project.resolve())
    except ValueError as exc:
        raise ToolError("Generated production package escaped the selected project workspace.") from exc
    report["destination_relative"] = destination.relative_to(project.resolve()).as_posix()
    report["next_action"] = (
        "Open production/COPILOT_BUILD_TASK.md in the created package and execute it with "
        "igs-producer-director. Implementation, integration, QA and release stages remain pending."
    )
    return report


HANDLERS = {
    "igs_plan_game_production": _plan_game_production,
    "igs_toolchain_status": _toolchain_status,
    "igs_project_audit": _project_audit,
    "igs_asset_audit": _asset_audit,
    "igs_generate_demo_vehicle": _generate_demo_vehicle,
    "igs_web_qa": _web_qa,
    "igs_godot_validate": _godot_validate,
    "igs_unity_validate": _unity_validate,
    "igs_unreal_automation_test": _unreal_automation_test,
}


def _tool_result(value: Any, *, is_error: bool = False) -> dict[str, Any]:
    return {
        "content": [{"type": "text", "text": json.dumps(value, ensure_ascii=False, indent=2, default=str)}],
        "isError": is_error,
    }


def handle_message(message: dict[str, Any]) -> dict[str, Any] | None:
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0":
        return {"jsonrpc": "2.0", "id": message.get("id") if isinstance(message, dict) else None,
                "error": {"code": -32600, "message": "Invalid JSON-RPC 2.0 request."}}
    method = message.get("method")
    request_id = message.get("id")
    if method == "notifications/initialized" or (isinstance(method, str) and method.startswith("notifications/")):
        return None
    if method == "initialize":
        requested = (message.get("params") or {}).get("protocolVersion", PROTOCOL_VERSION)
        version = requested if requested in {"2024-11-05", "2025-03-26"} else PROTOCOL_VERSION
        return {
            "jsonrpc": "2.0", "id": request_id,
            "result": {
                "protocolVersion": version,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            },
        }
    if method == "ping":
        return {"jsonrpc": "2.0", "id": request_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": request_id, "result": {"tools": TOOL_SCHEMAS}}
    if method == "tools/call":
        params = message.get("params") or {}
        name = params.get("name")
        arguments = params.get("arguments") or {}
        if name not in HANDLERS:
            return {"jsonrpc": "2.0", "id": request_id, "result": _tool_result({"error": f"Unknown tool: {name}"}, is_error=True)}
        if not isinstance(arguments, dict):
            return {"jsonrpc": "2.0", "id": request_id, "result": _tool_result({"error": "Tool arguments must be a JSON object."}, is_error=True)}
        try:
            result = HANDLERS[name](arguments)
            return {"jsonrpc": "2.0", "id": request_id, "result": _tool_result(result, is_error=False)}
        except ToolError as exc:
            return {"jsonrpc": "2.0", "id": request_id, "result": _tool_result({"error": str(exc)}, is_error=True)}
        except Exception as exc:  # Return a bounded diagnostic; never dump environment or secrets.
            return {"jsonrpc": "2.0", "id": request_id, "result": _tool_result({"error": f"{type(exc).__name__}: {exc}"}, is_error=True)}
    if method == "shutdown":
        return {"jsonrpc": "2.0", "id": request_id, "result": {}}
    return {"jsonrpc": "2.0", "id": request_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"}}


def main() -> int:
    # MCP stdio transport: one JSON-RPC message per line; stdout is protocol-only.
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            message = json.loads(line)
            response = handle_message(message)
            if response is not None:
                sys.stdout.write(json.dumps(response, ensure_ascii=False, separators=(",", ":")) + "\n")
                sys.stdout.flush()
            if isinstance(message, dict) and message.get("method") == "exit":
                break
        except json.JSONDecodeError:
            print("IGS MCP server received invalid JSON input.", file=sys.stderr)
        except Exception as exc:
            print(f"IGS MCP server internal error: {type(exc).__name__}: {exc}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
