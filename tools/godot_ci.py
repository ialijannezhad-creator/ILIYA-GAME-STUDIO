#!/usr/bin/env python3
"""Run repeatable Godot headless import, GDScript checks, tests, smoke and export steps."""
from __future__ import annotations

import argparse
import errno
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ANSI_RE = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
ERROR_RE = re.compile(r"(?im)^\s*(?:SCRIPT ERROR|ERROR):")
VERSION_RE = re.compile(r"(?<!\d)(\d+)\.(\d+)(?:\.(\d+))?")
SKIP_DIRS = {".git", ".godot", "build", "builds", "dist", "node_modules", ".venv", "venv"}

DEFAULT_CONFIG: dict[str, Any] = {
    "schema_version": 1,
    "minimum_version": "4.0",
    "import": True,
    "check_scripts": True,
    "scripts": None,
    "test_script": None,
    "run_main_scene": True,
    "smoke_scene": None,
    "quit_after_frames": 10,
    "fail_on_error_output": True,
    "export": {"enabled": False, "kind": "debug", "preset": "", "output": "build/game"},
}


def parse_version(value: str) -> tuple[int, int, int] | None:
    match = VERSION_RE.search(value or "")
    if not match:
        return None
    return tuple(int(part or 0) for part in match.groups())  # type: ignore[return-value]


def _version_at_least(actual: str, minimum: str) -> bool:
    actual_parts = parse_version(actual)
    minimum_parts = parse_version(minimum)
    return actual_parts is not None and minimum_parts is not None and actual_parts >= minimum_parts


def _clean_output(value: str) -> str:
    return ANSI_RE.sub("", value or "").strip()


def _load_config(project: Path, config_path: Path | None) -> dict[str, Any]:
    config = dict(DEFAULT_CONFIG)
    config["export"] = dict(DEFAULT_CONFIG["export"])
    candidate = config_path
    if candidate is None:
        default_path = project / "igs.godot.json"
        candidate = default_path if default_path.is_file() else None
    if candidate is not None:
        if not candidate.is_absolute():
            candidate = (Path.cwd() / candidate).resolve()
        try:
            loaded = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ValueError(f"Cannot read Godot CI config {candidate}: {exc}") from exc
        if not isinstance(loaded, dict):
            raise ValueError("Godot CI config must be a JSON object.")
        if loaded.get("schema_version", 1) != 1:
            raise ValueError("Unsupported Godot CI config schema_version; expected 1.")
        config.update(loaded)
        if "export" in loaded and not isinstance(loaded["export"], dict):
            raise ValueError("The export config must be an object.")
        if isinstance(loaded.get("export"), dict):
            config["export"] = {**DEFAULT_CONFIG["export"], **loaded["export"]}
    if not isinstance(config.get("export"), dict):
        raise ValueError("The export config must be an object.")
    if config.get("scripts") is not None and not isinstance(config["scripts"], list):
        raise ValueError("The scripts setting must be an array of res:// paths or null.")
    if config.get("quit_after_frames") is not None:
        frames = config["quit_after_frames"]
        if not isinstance(frames, int) or isinstance(frames, bool) or frames < 1:
            raise ValueError("quit_after_frames must be a positive integer.")
    if config.get("test_script") is not None and not isinstance(config["test_script"], str):
        raise ValueError("test_script must be a res:// path or null.")
    return config


def _resource_file(project: Path, raw: str, label: str) -> tuple[str, Path]:
    if not isinstance(raw, str) or not raw.startswith("res://"):
        raise ValueError(f"{label} must use a res:// resource path.")
    relative = raw[6:].replace("\\", "/")
    if not relative or ".." in Path(relative).parts:
        raise ValueError(f"{label} contains an invalid project-relative path: {raw}")
    path = (project / relative).resolve()
    try:
        path.relative_to(project.resolve())
    except ValueError as exc:
        raise ValueError(f"{label} escapes the Godot project directory: {raw}") from exc
    if not path.is_file():
        raise ValueError(f"{label} does not exist: {raw}")
    return raw, path


def _discover_scripts(project: Path, configured: list[str] | None) -> list[str]:
    if configured is not None:
        result: list[str] = []
        for raw in configured:
            resource, _ = _resource_file(project, raw, "scripts entry")
            if not resource.lower().endswith(".gd"):
                raise ValueError(f"Script check entries must be .gd files: {resource}")
            result.append(resource)
        return sorted(set(result))

    result = []
    for path in project.rglob("*.gd"):
        relative = path.relative_to(project)
        if any(part in SKIP_DIRS or part.startswith(".") for part in relative.parts[:-1]):
            continue
        result.append("res://" + relative.as_posix())
    return sorted(result)


def _run_command(
    name: str,
    command: list[str],
    project: Path,
    timeout_seconds: int,
    fail_on_error_output: bool,
) -> dict[str, Any]:
    started = time.perf_counter()
    entry: dict[str, Any] = {"name": name, "command": command, "status": "failed"}
    try:
        run_options = {
            "cwd": str(project),
            "capture_output": True,
            "text": True,
            "encoding": "utf-8",
            "errors": "replace",
            "timeout": timeout_seconds,
            "check": False,
        }
        try:
            completed = subprocess.run(command, **run_options)
        except OSError as launch_error:
            # Some CI setup actions expose Godot through a shell wrapper without a shebang.
            # The command works from an interactive shell but direct execve from Python raises ENOEXEC.
            if os.name != "posix" or launch_error.errno != errno.ENOEXEC:
                raise
            executable = shutil.which(command[0]) or command[0]
            fallback_command = ["/bin/bash", executable, *command[1:]]
            completed = subprocess.run(fallback_command, **run_options)
            entry["launcher_retry"] = fallback_command
        stdout = _clean_output(completed.stdout)
        stderr = _clean_output(completed.stderr)
        combined = "\n".join(part for part in (stdout, stderr) if part)
        has_engine_error = bool(ERROR_RE.search(combined))
        entry.update({
            "return_code": completed.returncode,
            "stdout": stdout[-12000:],
            "stderr": stderr[-12000:],
            "status": "passed" if completed.returncode == 0 and not (fail_on_error_output and has_engine_error) else "failed",
        })
        if has_engine_error:
            entry["error"] = "Godot emitted an ERROR or SCRIPT ERROR line."
        elif completed.returncode != 0:
            entry["error"] = f"Godot exited with code {completed.returncode}."
    except subprocess.TimeoutExpired as exc:
        entry["error"] = f"Command timed out after {timeout_seconds} seconds."
        entry["stdout"] = _clean_output(exc.stdout.decode(errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or ""))[-12000:]
        entry["stderr"] = _clean_output(exc.stderr.decode(errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or ""))[-12000:]
        entry["status"] = "timeout"
    except FileNotFoundError:
        entry["error"] = f"Godot executable was not found: {command[0]}"
        entry["status"] = "unavailable"
    except OSError as exc:
        entry["error"] = f"Could not start Godot: {exc}"
        entry["status"] = "unavailable"
    entry["duration_seconds"] = round(time.perf_counter() - started, 3)
    return entry


def run_pipeline(
    project: Path,
    godot_bin: str = "godot",
    config_path: Path | None = None,
    timeout_seconds: int = 180,
) -> dict[str, Any]:
    project = project.expanduser().resolve()
    started_at = time.time()
    report: dict[str, Any] = {
        "tool": "ILIYA GAME STUDIO Godot Native CI",
        "project": str(project),
        "engine": "Godot",
        "engine_version": None,
        "stages": [],
        "summary": {"passed": False, "passed_stages": 0, "failed_stages": 0, "skipped_stages": 0},
        "scope": "Headless import, per-file GDScript parse checks, optional project test script, main-scene smoke run, and optional preset export. This is not visual QA or a physical-device benchmark.",
    }

    if not project.is_dir() or not (project / "project.godot").is_file():
        report["error"] = f"A Godot project.godot file was not found in: {project}"
        report["summary"]["failed_stages"] = 1
        report["finished_at_unix"] = time.time()
        return report
    if timeout_seconds < 1:
        report["error"] = "timeout_seconds must be at least 1."
        report["summary"]["failed_stages"] = 1
        report["finished_at_unix"] = time.time()
        return report

    try:
        config = _load_config(project, config_path)
    except ValueError as exc:
        report["error"] = str(exc)
        report["summary"]["failed_stages"] = 1
        report["finished_at_unix"] = time.time()
        return report

    fail_on_error_output = bool(config.get("fail_on_error_output", True))

    def add_stage(name: str, command: list[str] | None = None, skip_reason: str | None = None) -> bool:
        if skip_reason is not None:
            report["stages"].append({"name": name, "status": "skipped", "reason": skip_reason})
            return True
        assert command is not None
        entry = _run_command(name, command, project, timeout_seconds, fail_on_error_output)
        report["stages"].append(entry)
        return entry["status"] == "passed"

    version_stage = _run_command("engine-version", [godot_bin, "--version"], project, timeout_seconds, False)
    report["stages"].append(version_stage)
    if version_stage["status"] != "passed":
        report["error"] = version_stage.get("error", "Could not read the Godot version.")
    else:
        version_text = version_stage.get("stdout", "") or version_stage.get("stderr", "")
        report["engine_version"] = version_text
        minimum = str(config.get("minimum_version", "4.0"))
        if not _version_at_least(version_text, minimum):
            version_stage["status"] = "failed"
            version_stage["error"] = f"Godot {minimum} or newer is required; detected {version_text or 'unknown version'}."
            report["error"] = version_stage["error"]

    stop = version_stage["status"] != "passed"
    if not stop and config.get("import", True):
        stop = not add_stage("import-resources", [godot_bin, "--headless", "--path", str(project), "--import"])
    elif not stop:
        add_stage("import-resources", skip_reason="Disabled in igs.godot.json.")

    if not stop and config.get("check_scripts", True):
        try:
            scripts = _discover_scripts(project, config.get("scripts"))
            if scripts:
                for script in scripts:
                    ok = add_stage(f"parse:{script}", [godot_bin, "--headless", "--path", str(project), "--check-only", "--script", script])
                    if not ok:
                        stop = True
                        break
            else:
                add_stage("gdscript-parse-checks", skip_reason="No GDScript files were found.")
        except ValueError as exc:
            report["error"] = str(exc)
            report["stages"].append({"name": "gdscript-parse-checks", "status": "failed", "error": str(exc)})
            stop = True
    elif not stop:
        add_stage("gdscript-parse-checks", skip_reason="Disabled in igs.godot.json.")

    test_script = config.get("test_script")
    if not stop and test_script:
        try:
            resource, _ = _resource_file(project, test_script, "test_script")
            stop = not add_stage("project-tests", [godot_bin, "--headless", "--path", str(project), "--script", resource])
        except ValueError as exc:
            report["error"] = str(exc)
            report["stages"].append({"name": "project-tests", "status": "failed", "error": str(exc)})
            stop = True
    elif not stop:
        add_stage("project-tests", skip_reason="No test_script is configured.")

    if not stop and config.get("run_main_scene", True):
        command = [godot_bin, "--headless", "--path", str(project)]
        smoke_scene = config.get("smoke_scene")
        if smoke_scene:
            try:
                scene, _ = _resource_file(project, smoke_scene, "smoke_scene")
                command.extend(["--scene", scene])
            except ValueError as exc:
                report["error"] = str(exc)
                report["stages"].append({"name": "main-scene-smoke", "status": "failed", "error": str(exc)})
                stop = True
        if not stop:
            command.extend(["--quit-after", str(config.get("quit_after_frames", 10))])
            stop = not add_stage("main-scene-smoke", command)
    elif not stop:
        add_stage("main-scene-smoke", skip_reason="Disabled in igs.godot.json.")

    export_cfg = config.get("export", {})
    if not stop and export_cfg.get("enabled", False):
        kind = str(export_cfg.get("kind", "debug")).lower()
        preset = str(export_cfg.get("preset", "")).strip()
        output = str(export_cfg.get("output", "")).strip()
        if kind not in {"debug", "release"} or not preset or not output:
            report["error"] = "Enabled export requires kind=debug|release, a preset name, and an output path."
            report["stages"].append({"name": "export", "status": "failed", "error": report["error"]})
            stop = True
        else:
            output_path = Path(output)
            if not output_path.is_absolute():
                output_path = (project / output_path).resolve()
            output_path.parent.mkdir(parents=True, exist_ok=True)
            flag = "--export-release" if kind == "release" else "--export-debug"
            stop = not add_stage("export", [godot_bin, "--headless", "--path", str(project), flag, preset, str(output_path)])
    elif not stop:
        add_stage("export", skip_reason="Export is disabled in igs.godot.json.")

    report["summary"]["passed_stages"] = sum(x["status"] == "passed" for x in report["stages"])
    report["summary"]["failed_stages"] = sum(x["status"] in {"failed", "timeout", "unavailable"} for x in report["stages"])
    report["summary"]["skipped_stages"] = sum(x["status"] == "skipped" for x in report["stages"])
    report["summary"]["passed"] = report["summary"]["failed_stages"] == 0 and report["summary"]["passed_stages"] > 0
    report["started_at_unix"] = started_at
    report["finished_at_unix"] = time.time()
    report["duration_seconds"] = round(report["finished_at_unix"] - started_at, 3)
    return report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run Godot headless import, GDScript checks, tests, smoke and optional export.")
    parser.add_argument("--project", type=Path, required=True, help="Folder containing project.godot.")
    parser.add_argument("--godot-bin", default="godot", help="Godot editor executable or full path.")
    parser.add_argument("--config", type=Path, help="Optional igs.godot.json config (defaults to one in the project).")
    parser.add_argument("--timeout", type=int, default=180, help="Timeout in seconds for each Godot process.")
    parser.add_argument("--output", type=Path, help="Write a JSON report to this path.")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    report = run_pipeline(args.project, args.godot_bin, args.config, args.timeout)
    output = json.dumps(report, indent=2)
    if args.output:
        destination = args.output.expanduser()
        if not destination.is_absolute():
            destination = (Path.cwd() / destination).resolve()
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(output + "\n", encoding="utf-8")
        print(f"Report written to: {destination}")
        print(json.dumps(report["summary"]))
    else:
        print(output)
    return 0 if report["summary"]["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
