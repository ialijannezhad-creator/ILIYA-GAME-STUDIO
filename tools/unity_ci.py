#!/usr/bin/env python3
"""Unity native import, test and optional player-build orchestration."""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from dataclasses import asdict
from pathlib import Path
from typing import Any

from engine_audit import audit_unity

VERSION_RE = re.compile(r"m_EditorVersion:\s*(\d+)\.(\d+)\.(\d+)(?:[abfp]\d+)?", re.I)
COMPILER_ERROR_RE = re.compile(
    r"(?im)(?:error\s+CS\d+\s*:|compilation failed|scripts have compiler errors|build completed with a result of ['\"]Failed['\"]|fatal error)"
)
VALID_TEST_MODES = {"EditMode", "PlayMode"}
BUILD_HELPER_RELATIVE = Path("Assets/Editor/IGSGeneratedBuildAutomation.cs")
BUILD_METHOD = "IGS.BuildAutomation.BuildEntry.BuildPlayer"

DEFAULT_CONFIG: dict[str, Any] = {
    "schema_version": 1,
    "minimum_version": None,
    "run_import": True,
    "test_modes": [],
    "build": {
        "enabled": False,
        "target": "StandaloneLinux64",
        "output": "Builds/IGSGame.x86_64",
        "development": False,
    },
    "fail_on_compile_errors": True,
}


def parse_unity_version(text: str) -> tuple[int, int, int] | None:
    match = VERSION_RE.search(text or "")
    return tuple(int(part) for part in match.groups()) if match else None


def _load_config(project: Path, config_path: Path | None) -> dict[str, Any]:
    config = dict(DEFAULT_CONFIG)
    config["build"] = dict(DEFAULT_CONFIG["build"])
    candidate = config_path
    if candidate is None:
        default_path = project / "igs.unity.json"
        candidate = default_path if default_path.is_file() else None
    if candidate is not None:
        if not candidate.is_absolute():
            candidate = (Path.cwd() / candidate).resolve()
        try:
            loaded = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ValueError(f"Cannot read Unity CI config {candidate}: {exc}") from exc
        if not isinstance(loaded, dict):
            raise ValueError("Unity CI config must be a JSON object.")
        if loaded.get("schema_version", 1) != 1:
            raise ValueError("Unsupported Unity CI config schema_version; expected 1.")
        if "build" in loaded and not isinstance(loaded["build"], dict):
            raise ValueError("The build config must be an object.")
        config.update(loaded)
        config["build"] = {**DEFAULT_CONFIG["build"], **loaded.get("build", {})}

    modes = config.get("test_modes", [])
    if not isinstance(modes, list) or any(mode not in VALID_TEST_MODES for mode in modes):
        raise ValueError("test_modes must be an array containing only EditMode and/or PlayMode.")
    if len(set(modes)) != len(modes):
        raise ValueError("test_modes must not contain duplicates.")

    build = config.get("build")
    if not isinstance(build, dict):
        raise ValueError("The build config must be an object.")
    if build.get("enabled"):
        for key in ("target", "output"):
            if not isinstance(build.get(key), str) or not build[key].strip():
                raise ValueError(f"Enabled Unity build requires a non-empty build.{key}.")
        output = Path(build["output"])
        if output.is_absolute() or ".." in output.parts:
            raise ValueError("build.output must be a relative path inside the Unity project.")
    return config


def _read_project_version(project: Path) -> tuple[str | None, tuple[int, int, int] | None]:
    path = project / "ProjectSettings/ProjectVersion.txt"
    if not path.is_file():
        return None, None
    text = path.read_text(encoding="utf-8", errors="replace")
    match = VERSION_RE.search(text)
    if not match:
        return None, None
    return text.split("m_EditorVersion:", 1)[1].splitlines()[0].strip(), tuple(int(x) for x in match.groups())


def _parse_test_results(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {"passed": False, "error": "Unity did not create the requested test-results XML file.", "total": 0, "failed": 0, "passed_count": 0}
    try:
        root = ET.parse(path).getroot()
    except (ET.ParseError, OSError) as exc:
        return {"passed": False, "error": f"Invalid Unity test-results XML: {exc}", "total": 0, "failed": 0, "passed_count": 0}

    cases = root.findall(".//test-case")
    failed_cases = [
        case for case in cases
        if case.attrib.get("result", "").lower() in {"failed", "error"}
        or case.find("failure") is not None
        or case.find("error") is not None
    ]
    totals_node = root if "total" in root.attrib else next(
        (node for node in root.iter() if "total" in node.attrib), root
    )
    try:
        total = int(totals_node.attrib.get("total", len(cases)))
        failed = int(totals_node.attrib.get("failed", len(failed_cases)))
        passed = int(totals_node.attrib.get("passed", max(total - failed, 0)))
    except ValueError:
        total, failed, passed = len(cases), len(failed_cases), max(len(cases) - len(failed_cases), 0)
    result = root.attrib.get("result", "").lower()
    ok = total > 0 and failed == 0 and not failed_cases and result not in {"failed", "error"}
    return {
        "passed": ok,
        "total": total,
        "passed_count": passed,
        "failed": failed,
        "failed_case_names": [case.attrib.get("fullname") or case.attrib.get("name", "unknown") for case in failed_cases],
        "result": root.attrib.get("result"),
        **({"error": "Unity reported failed tests or the test run contained no test cases."} if not ok else {}),
    }


def _run_editor(
    name: str,
    command: list[str],
    project: Path,
    log_path: Path,
    timeout_seconds: int,
    extra_env: dict[str, str] | None = None,
    fail_on_compile_errors: bool = True,
) -> dict[str, Any]:
    started = time.perf_counter()
    log_path.parent.mkdir(parents=True, exist_ok=True)
    entry: dict[str, Any] = {"name": name, "command": command, "log_file": str(log_path), "status": "failed"}
    env = os.environ.copy()
    if extra_env:
        env.update(extra_env)
    try:
        completed = subprocess.run(
            command,
            cwd=str(project),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout_seconds,
            check=False,
            env=env,
        )
        log_text = log_path.read_text(encoding="utf-8", errors="replace") if log_path.is_file() else ""
        combined = "\n".join((completed.stdout or "", completed.stderr or "", log_text))
        compile_errors = bool(COMPILER_ERROR_RE.search(combined)) if fail_on_compile_errors else False
        entry.update({
            "return_code": completed.returncode,
            "stdout": (completed.stdout or "")[-12000:],
            "stderr": (completed.stderr or "")[-12000:],
            "log_excerpt": log_text[-16000:],
            "status": "passed" if completed.returncode == 0 and not compile_errors else "failed",
        })
        if compile_errors:
            entry["error"] = "Unity emitted a compiler/build error in its output or log."
        elif completed.returncode != 0:
            entry["error"] = f"Unity exited with code {completed.returncode}."
    except subprocess.TimeoutExpired as exc:
        entry["status"] = "timeout"
        entry["error"] = f"Unity command timed out after {timeout_seconds} seconds."
        entry["stdout"] = (exc.stdout.decode(errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or ""))[-12000:]
        entry["stderr"] = (exc.stderr.decode(errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or ""))[-12000:]
    except FileNotFoundError:
        entry["status"] = "unavailable"
        entry["error"] = f"Unity Editor executable was not found: {command[0]}"
    except OSError as exc:
        entry["status"] = "unavailable"
        entry["error"] = f"Could not start Unity Editor: {exc}"
    entry["duration_seconds"] = round(time.perf_counter() - started, 3)
    return entry


def _base_command(editor: str, project: Path) -> list[str]:
    return [editor, "-batchmode", "-nographics", "-accept-apiupdate", "-projectPath", str(project)]


def run_pipeline(
    project: Path,
    editor: str = "Unity",
    config_path: Path | None = None,
    output_dir: Path = Path("artifacts/unity-ci"),
    timeout_seconds: int = 900,
) -> dict[str, Any]:
    project = project.expanduser().resolve()
    output_dir = output_dir.expanduser()
    if not output_dir.is_absolute():
        output_dir = (Path.cwd() / output_dir).resolve()
    started_at = time.time()
    report: dict[str, Any] = {
        "tool": "ILIYA GAME STUDIO Unity Native CI",
        "project": str(project),
        "engine": "Unity",
        "engine_version": None,
        "stages": [],
        "summary": {"passed": False, "passed_stages": 0, "failed_stages": 0, "skipped_stages": 0},
        "scope": "Unity batch-mode project import/compile, optional EditMode/PlayMode tests, and optional player build. This is not visual QA or a physical-device benchmark.",
    }
    if not project.is_dir() or not (project / "ProjectSettings/ProjectVersion.txt").is_file() or not (project / "Assets").is_dir():
        report["error"] = f"Unity project markers are missing under: {project}"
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

    version_text, version_parts = _read_project_version(project)
    report["engine_version"] = version_text
    minimum = config.get("minimum_version")
    if version_parts is None:
        report["error"] = "ProjectSettings/ProjectVersion.txt does not contain a valid m_EditorVersion."
        report["summary"]["failed_stages"] = 1
        report["finished_at_unix"] = time.time()
        return report
    if minimum:
        min_match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)(?:[abfp]\d+)?", str(minimum), re.I)
        if not min_match or version_parts < tuple(int(x) for x in min_match.groups()):
            report["error"] = f"Project requires Unity {minimum} or newer; project declares {version_text}."
            report["summary"]["failed_stages"] = 1
            report["finished_at_unix"] = time.time()
            return report

    static_findings, static_metrics = audit_unity(project)
    static_errors = [asdict(item) for item in static_findings if item.level == "error"]
    static_warnings = [asdict(item) for item in static_findings if item.level == "warning"]
    report["stages"].append({
        "name": "static-project-audit",
        "status": "failed" if static_errors else "passed",
        "metrics": static_metrics,
        "errors": static_errors,
        "warnings": static_warnings,
    })
    stop = bool(static_errors)
    output_dir.mkdir(parents=True, exist_ok=True)
    base = _base_command(editor, project)
    fail_on_compile_errors = bool(config.get("fail_on_compile_errors", True))

    if not stop and config.get("run_import", True):
        log = output_dir / "unity-import.log"
        stage = _run_editor(
            "editor-import-and-compile",
            [*base, "-quit", "-logFile", str(log)],
            project, log, timeout_seconds, fail_on_compile_errors=fail_on_compile_errors,
        )
        report["stages"].append(stage)
        stop = stage["status"] != "passed"
    elif not stop:
        report["stages"].append({"name": "editor-import-and-compile", "status": "skipped", "reason": "Disabled in igs.unity.json."})

    for mode in config.get("test_modes", []) if not stop else []:
        result_path = output_dir / f"unity-{mode.lower()}-results.xml"
        log_path = output_dir / f"unity-{mode.lower()}.log"
        command = [*base, "-runTests", "-testPlatform", mode, "-testResults", str(result_path), "-logFile", str(log_path)]
        stage = _run_editor(
            f"{mode.lower()}-tests", command, project, log_path, timeout_seconds,
            fail_on_compile_errors=fail_on_compile_errors,
        )
        stage["test_results_file"] = str(result_path)
        if stage["status"] == "passed":
            parsed = _parse_test_results(result_path)
            stage["test_summary"] = parsed
            if not parsed["passed"]:
                stage["status"] = "failed"
                stage["error"] = parsed.get("error", "Unity tests failed.")
        report["stages"].append(stage)
        if stage["status"] != "passed":
            stop = True
            break
    if not stop and not config.get("test_modes"):
        report["stages"].append({"name": "tests", "status": "skipped", "reason": "No EditMode or PlayMode test modes configured."})

    build = config.get("build", {})
    helper_path = project / BUILD_HELPER_RELATIVE
    helper_meta = helper_path.with_suffix(helper_path.suffix + ".meta")
    helper_created = False
    editor_dir_created = False
    if not stop and build.get("enabled"):
        try:
            source = Path(__file__).resolve().parent / "unity" / "IGSUnityBuildAutomation.cs"
            if not source.is_file():
                raise FileNotFoundError(f"Build helper source is missing: {source}")
            if helper_path.exists() or helper_meta.exists():
                raise FileExistsError(f"Refusing to overwrite existing Unity helper: {helper_path}")
            editor_dir = helper_path.parent
            if not editor_dir.exists():
                editor_dir.mkdir(parents=True)
                editor_dir_created = True
            helper_path.write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
            helper_created = True
            output_path = (project / build["output"]).resolve()
            output_path.parent.mkdir(parents=True, exist_ok=True)
            env = {
                "IGS_UNITY_BUILD_TARGET": build["target"],
                "IGS_UNITY_BUILD_OUTPUT": str(output_path),
                "IGS_UNITY_BUILD_DEVELOPMENT": "1" if build.get("development") else "0",
            }
            log = output_dir / "unity-build.log"
            stage = _run_editor(
                "player-build",
                [*base, "-quit", "-executeMethod", BUILD_METHOD, "-logFile", str(log)],
                project, log, timeout_seconds, extra_env=env,
                fail_on_compile_errors=fail_on_compile_errors,
            )
            stage["build_target"] = build["target"]
            stage["build_output"] = str(output_path)
            if stage["status"] == "passed" and (not output_path.exists() or (output_path.is_file() and output_path.stat().st_size == 0)):
                stage["status"] = "failed"
                stage["error"] = "Unity returned success but the configured build output was not created."
            report["stages"].append(stage)
            stop = stage["status"] != "passed"
        except (OSError, ValueError, KeyError) as exc:
            report["stages"].append({"name": "player-build", "status": "failed", "error": str(exc)})
            stop = True
        finally:
            if helper_created:
                helper_path.unlink(missing_ok=True)
                helper_meta.unlink(missing_ok=True)
            if editor_dir_created:
                try:
                    helper_path.parent.rmdir()
                except OSError:
                    pass
    elif not stop:
        report["stages"].append({"name": "player-build", "status": "skipped", "reason": "Build is disabled in igs.unity.json."})

    report["summary"]["passed_stages"] = sum(x["status"] == "passed" for x in report["stages"])
    report["summary"]["failed_stages"] = sum(x["status"] in {"failed", "timeout", "unavailable"} for x in report["stages"])
    report["summary"]["skipped_stages"] = sum(x["status"] == "skipped" for x in report["stages"])
    report["summary"]["passed"] = report["summary"]["failed_stages"] == 0 and report["summary"]["passed_stages"] > 0
    report["started_at_unix"] = started_at
    report["finished_at_unix"] = time.time()
    report["duration_seconds"] = round(report["finished_at_unix"] - started_at, 3)
    return report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run Unity batch-mode import, tests and optional player build.")
    parser.add_argument("--project", type=Path, required=True, help="Unity project directory.")
    parser.add_argument("--editor", default="Unity", help="Unity Editor executable or full path.")
    parser.add_argument("--config", type=Path, help="Optional igs.unity.json config; defaults to one in the project.")
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/unity-ci"))
    parser.add_argument("--timeout", type=int, default=900, help="Timeout in seconds for each Unity process.")
    parser.add_argument("--output", type=Path, help="Write the machine-readable JSON report to this path.")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    report = run_pipeline(args.project, args.editor, args.config, args.output_dir, args.timeout)
    rendered = json.dumps(report, indent=2)
    if args.output:
        destination = args.output.expanduser()
        if not destination.is_absolute():
            destination = (Path.cwd() / destination).resolve()
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(rendered + "\n", encoding="utf-8")
        print(f"Report written to: {destination}")
        print(json.dumps(report["summary"]))
    else:
        print(rendered)
    return 0 if report["summary"]["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
