#!/usr/bin/env python3
"""Validate and package game release artifacts with SHA-256 evidence."""
from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import re
import sys
import tempfile
import zipfile
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any, Iterator

DEFAULT_CONFIG: dict[str, Any] = {
    "schema_version": 1,
    "release": {"name": "My Game", "version": "1.0.0"},
    "artifacts": [],
    "evidence": [],
}
DEFAULT_EXCLUDED_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "Library", "Temp", "Logs",
    "Obj", "UserSettings", ".godot", ".venv", "venv", "__pycache__",
    ".pytest_cache", ".cache",
}
DEFAULT_EXCLUDED_FILES = {".DS_Store", "Thumbs.db", "desktop.ini"}
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")


@dataclass
class Finding:
    level: str
    code: str
    message: str
    path: str = ""


def _safe_relative_path(value: Any, label: str) -> PurePosixPath:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label} must be a non-empty relative path.")
    raw = value.strip()
    if "\\" in raw or raw.startswith("/") or re.match(r"^[A-Za-z]:", raw):
        raise ValueError(f"{label} must use a project-relative POSIX path: {raw!r}.")
    raw_parts = raw.split("/")
    path = PurePosixPath(raw)
    if not path.parts or any(part in {"", ".", ".."} for part in raw_parts):
        raise ValueError(f"{label} must not contain '.' or '..' path segments: {raw!r}.")
    return path


def _safe_id(value: Any, label: str) -> str:
    if not isinstance(value, str) or not ID_RE.fullmatch(value):
        raise ValueError(f"{label} must match {ID_RE.pattern}.")
    return value


def load_config(project: Path, config_path: Path | None) -> dict[str, Any]:
    config = json.loads(json.dumps(DEFAULT_CONFIG))
    candidate = config_path or (project / "igs.release.json")
    if not candidate.is_absolute():
        candidate = (project / candidate).resolve()
    if candidate.exists():
        try:
            loaded = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ValueError(f"Cannot read release config {candidate}: {exc}") from exc
        if not isinstance(loaded, dict):
            raise ValueError("Release config must contain a JSON object.")
        if loaded.get("schema_version", 1) != 1:
            raise ValueError("Unsupported release config schema_version; expected 1.")
        config.update(loaded)
        if "release" in loaded:
            if not isinstance(loaded["release"], dict):
                raise ValueError("release must be a JSON object.")
            config["release"] = {**DEFAULT_CONFIG["release"], **loaded["release"]}

    release = config.get("release")
    if not isinstance(release, dict):
        raise ValueError("release must be a JSON object.")
    for key in ("name", "version"):
        if not isinstance(release.get(key), str) or not release[key].strip():
            raise ValueError(f"release.{key} must be a non-empty string.")
    if not isinstance(config.get("artifacts"), list) or not config["artifacts"]:
        raise ValueError("artifacts must be a non-empty array.")
    if not isinstance(config.get("evidence", []), list):
        raise ValueError("evidence must be an array.")

    seen: set[str] = set()
    for index, item in enumerate(config["artifacts"]):
        if not isinstance(item, dict):
            raise ValueError(f"artifacts[{index}] must be an object.")
        item["id"] = _safe_id(item.get("id"), f"artifacts[{index}].id")
        if item["id"].lower() in seen:
            raise ValueError(f"Duplicate artifact id: {item['id']}.")
        seen.add(item["id"].lower())
        item["path"] = str(_safe_relative_path(item.get("path"), f"artifacts[{index}].path"))
        item.setdefault("kind", "auto")
        if item["kind"] not in {"auto", "file", "directory"}:
            raise ValueError(f"artifacts[{index}].kind must be auto, file, or directory.")
        if "required" in item and not isinstance(item["required"], bool):
            raise ValueError(f"artifacts[{index}].required must be a boolean.")
        item.setdefault("required", True)
        for key in ("include", "exclude"):
            if key in item and (not isinstance(item[key], list) or any(not isinstance(x, str) or not x for x in item[key])):
                raise ValueError(f"artifacts[{index}].{key} must be an array of non-empty glob strings.")
        item.setdefault("include", ["**/*"])
        item.setdefault("exclude", [])
        for key in ("engine", "target"):
            if key in item and not isinstance(item[key], str):
                raise ValueError(f"artifacts[{index}].{key} must be a string.")

    evidence_seen: set[str] = set()
    for index, item in enumerate(config.get("evidence", [])):
        if not isinstance(item, dict):
            raise ValueError(f"evidence[{index}] must be an object.")
        item["id"] = _safe_id(item.get("id"), f"evidence[{index}].id")
        if item["id"].lower() in evidence_seen:
            raise ValueError(f"Duplicate evidence id: {item['id']}.")
        evidence_seen.add(item["id"].lower())
        item["path"] = str(_safe_relative_path(item.get("path"), f"evidence[{index}].path"))
        item.setdefault("required", False)
        item.setdefault("require_passed", False)
        if not isinstance(item["required"], bool) or not isinstance(item["require_passed"], bool):
            raise ValueError(f"evidence[{index}].required and require_passed must be booleans.")
    return config


def _has_symlink_component(project: Path, relative: str) -> bool:
    current = project
    for part in PurePosixPath(relative).parts:
        current = current / part
        if current.is_symlink():
            return True
    return False


def _inside(root: Path, candidate: Path) -> bool:
    try:
        candidate.relative_to(root)
        return True
    except ValueError:
        return False


def _matches_any(value: str, patterns: list[str]) -> bool:
    for pattern in patterns:
        if fnmatch.fnmatchcase(value, pattern):
            return True
        if pattern.startswith("**/") and fnmatch.fnmatchcase(value, pattern[3:]):
            return True
    return False


def _is_excluded(rel: str, extra: list[str]) -> bool:
    parts = PurePosixPath(rel).parts
    if any(part in DEFAULT_EXCLUDED_DIRS for part in parts[:-1]):
        return True
    if parts[-1] in DEFAULT_EXCLUDED_FILES:
        return True
    return _matches_any(rel, extra)


def _iter_directory_files(root: Path, output_root: Path) -> Iterator[Path]:
    """Yield files in stable order without following symlinks."""
    for current, dirs, files in os.walk(root, topdown=True, followlinks=False):
        base = Path(current)
        kept_dirs: list[str] = []
        symlink_dirs: list[Path] = []
        for name in sorted(dirs):
            child = base / name
            if child.is_symlink():
                symlink_dirs.append(child)
                continue
            if name in DEFAULT_EXCLUDED_DIRS:
                continue
            resolved = child.resolve()
            if _inside(output_root, resolved):
                continue
            kept_dirs.append(name)
        dirs[:] = kept_dirs
        for linked_dir in symlink_dirs:
            yield linked_dir
        for filename in sorted(files):
            yield base / filename


def _relative_to_project(project: Path, path: Path) -> str:
    try:
        return path.resolve().relative_to(project).as_posix()
    except ValueError:
        return str(path)


def _validate_json_evidence(path: Path) -> tuple[bool | None, str | None]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        return None, f"Could not parse evidence JSON: {exc}"
    if not isinstance(data, dict):
        return None, "Evidence JSON root must be an object."
    summary = data.get("summary")
    if isinstance(summary, dict) and isinstance(summary.get("passed"), bool):
        return summary["passed"], None
    if isinstance(data.get("passed"), bool):
        return data["passed"], None
    status = str(data.get("status", "")).lower()
    if status in {"passed", "success", "successful"}:
        return True, None
    if status in {"failed", "failure", "error"}:
        return False, None
    return None, "Evidence report does not expose summary.passed, passed, or a recognized status."


def _collect(project: Path, config: dict[str, Any], output_root: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[Finding]]:
    findings: list[Finding] = []
    artifacts: list[dict[str, Any]] = []
    evidence_records: list[dict[str, Any]] = []
    archive_names: set[str] = set()

    for item in config["artifacts"]:
        source_candidate = project / item["path"]
        source = source_candidate.resolve()
        record: dict[str, Any] = {
            "id": item["id"], "source": item["path"], "engine": item.get("engine", ""),
            "target": item.get("target", ""), "kind": item["kind"],
            "required": item["required"], "files": [], "status": "missing",
        }
        if _has_symlink_component(project, item["path"]):
            findings.append(Finding("error", "ARTIFACT_SYMLINK", "Artifact path contains a symlink; use a regular project-owned path.", item["path"]))
            record["status"] = "invalid"
            artifacts.append(record)
            continue
        if not _inside(project, source):
            findings.append(Finding("error", "ARTIFACT_PATH_ESCAPE", "Artifact resolves outside the project root.", item["path"]))
            record["status"] = "invalid"
            artifacts.append(record)
            continue
        if _inside(output_root, source):
            findings.append(Finding("error", "OUTPUT_DIR_CONTAINS_ARTIFACT", "The output directory must not be the artifact path or one of its parents.", item["path"]))
            record["status"] = "invalid"
            artifacts.append(record)
            continue
        if not source.exists():
            level = "error" if item["required"] else "warning"
            findings.append(Finding(level, "ARTIFACT_MISSING", "Configured artifact path does not exist.", item["path"]))
            artifacts.append(record)
            continue

        actual_kind = "file" if source.is_file() else "directory" if source.is_dir() else "other"
        if item["kind"] != "auto" and item["kind"] != actual_kind:
            findings.append(Finding("error", "ARTIFACT_KIND_MISMATCH", f"Expected {item['kind']} but found {actual_kind}.", item["path"]))
            record["status"] = "invalid"
            artifacts.append(record)
            continue
        if actual_kind == "other":
            findings.append(Finding("error", "ARTIFACT_NOT_FILE_OR_DIRECTORY", "Artifact must be a regular file or directory.", item["path"]))
            record["status"] = "invalid"
            artifacts.append(record)
            continue

        candidates = [source] if actual_kind == "file" else list(_iter_directory_files(source, output_root))
        for candidate in candidates:
            if candidate.is_symlink():
                findings.append(Finding("error", "ARTIFACT_SYMLINK", "Symlinks are not packaged; copy the target file explicitly.", _relative_to_project(project, candidate)))
                continue
            if not candidate.is_file():
                continue
            rel_inside = candidate.name if actual_kind == "file" else candidate.relative_to(source).as_posix()
            if not _matches_any(rel_inside, item["include"]):
                continue
            if _is_excluded(rel_inside, item["exclude"]):
                continue
            archive_path = f"{item['id']}/{rel_inside}"
            if archive_path.lower() in archive_names:
                findings.append(Finding("error", "ARCHIVE_PATH_COLLISION", "Two inputs map to the same archive path.", archive_path))
                continue
            archive_names.add(archive_path.lower())
            try:
                before = candidate.stat()
            except OSError as exc:
                findings.append(Finding("error", "ARTIFACT_STAT_FAILED", str(exc), _relative_to_project(project, candidate)))
                continue
            record["files"].append({
                "source_path": candidate,
                "path": archive_path,
                "project_path": _relative_to_project(project, candidate),
                "size_bytes": before.st_size,
                "mtime_ns": before.st_mtime_ns,
            })

        if not record["files"]:
            level = "error" if item["required"] else "warning"
            findings.append(Finding(level, "ARTIFACT_EMPTY", "No files matched the configured artifact filters.", item["path"]))
            record["status"] = "empty"
        else:
            record["files"].sort(key=lambda x: x["path"].lower())
            record["status"] = "collected"
        artifacts.append(record)

    for item in config.get("evidence", []):
        evidence_candidate = project / item["path"]
        source = evidence_candidate.resolve()
        record = {"id": item["id"], "source": item["path"], "required": item["required"], "require_passed": item["require_passed"], "status": "missing"}
        if _has_symlink_component(project, item["path"]) or not _inside(project, source):
            findings.append(Finding("error", "EVIDENCE_PATH_INVALID", "Evidence must resolve to a regular project-contained file.", item["path"]))
            record["status"] = "invalid"
        elif not source.is_file():
            level = "error" if item["required"] else "warning"
            findings.append(Finding(level, "EVIDENCE_MISSING", "Configured evidence file was not found.", item["path"]))
        else:
            passed: bool | None = None
            if item["require_passed"]:
                passed, error = _validate_json_evidence(source)
                if error:
                    findings.append(Finding("error", "EVIDENCE_UNVERIFIABLE", error, item["path"]))
                    record["status"] = "unverifiable"
                elif passed is False:
                    findings.append(Finding("error", "EVIDENCE_FAILED", "Evidence report records a failed result.", item["path"]))
                    record["status"] = "failed"
                else:
                    record["status"] = "passed"
            else:
                record["status"] = "available"
            if record["status"] in {"available", "passed"}:
                try:
                    stat = source.stat()
                    evidence_name = f"_evidence/{item['id']}/{source.name}"
                    if evidence_name.lower() in archive_names:
                        findings.append(Finding("error", "ARCHIVE_PATH_COLLISION", "Evidence archive path collides with another input.", evidence_name))
                        record["status"] = "invalid"
                    else:
                        archive_names.add(evidence_name.lower())
                        record.update({"source_path": source, "archive_path": evidence_name, "size_bytes": stat.st_size, "mtime_ns": stat.st_mtime_ns, "passed": passed})
                except OSError as exc:
                    findings.append(Finding("error", "EVIDENCE_STAT_FAILED", str(exc), item["path"]))
                    record["status"] = "invalid"
        evidence_records.append(record)

    return artifacts, evidence_records, findings


def _write_zip_file(zf: zipfile.ZipFile, source: Path, archive_path: str) -> dict[str, Any]:
    info = zipfile.ZipInfo(archive_path, date_time=(1980, 1, 1, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = (0o100644 & 0xFFFF) << 16
    digest = hashlib.sha256()
    total = 0
    before = source.stat()
    with source.open("rb") as src, zf.open(info, "w") as dst:
        while True:
            chunk = src.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
            dst.write(chunk)
            total += len(chunk)
    after = source.stat()
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns) or total != after.st_size:
        raise RuntimeError(f"Source changed while packaging: {source}")
    return {"path": archive_path, "sha256": digest.hexdigest(), "size_bytes": total}


def _manifest_data(config: dict[str, Any], artifacts: list[dict[str, Any]], evidence: list[dict[str, Any]], packaged: list[dict[str, Any]], findings: list[Finding]) -> dict[str, Any]:
    errors = sum(item.level == "error" for item in findings)
    warnings = sum(item.level == "warning" for item in findings)
    total_bytes = sum(item["size_bytes"] for item in packaged)
    return {
        "schema_version": 1,
        "release": {"name": config["release"]["name"], "version": config["release"]["version"]},
        "created_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "artifacts": [
            {"id": artifact["id"], "engine": artifact["engine"], "target": artifact["target"], "source": artifact["source"], "status": artifact["status"],
             "files": [file for file in packaged if file.get("artifact_id") == artifact["id"]]}
            for artifact in artifacts
        ],
        "evidence": [
            {"id": item["id"], "source": item["source"], "status": item["status"], "passed": item.get("passed"),
             "file": next((file for file in packaged if file.get("evidence_id") == item["id"]), None)}
            for item in evidence
        ],
        "summary": {
            "passed": errors == 0,
            "artifact_count": sum(bool(x["files"]) for x in artifacts),
            "file_count": len(packaged),
            "total_bytes": total_bytes,
            "errors": errors,
            "warnings": warnings,
        },
    }


def _report_markdown(manifest: dict[str, Any], findings: list[Finding], archive_name: str | None) -> str:
    release = manifest["release"]
    summary = manifest["summary"]
    lines = [
        f"# Release Package — {release['name']} {release['version']}", "",
        f"- Status: **{'PASS' if summary['passed'] else 'FAIL'}**",
        f"- Artifacts: {summary['artifact_count']}", f"- Files: {summary['file_count']}",
        f"- Payload size: {summary['total_bytes']} bytes", f"- Errors: {summary['errors']}",
        f"- Warnings: {summary['warnings']}",
    ]
    if archive_name:
        lines.extend([f"- Archive: {archive_name}"])
    lines.extend(["", "## Artifacts"])
    for artifact in manifest["artifacts"]:
        target = f" ({artifact['target']})" if artifact["target"] else ""
        lines.append(f"- **{artifact['id']}**{target}: {artifact['status']} — {len(artifact['files'])} file(s)")
    lines.extend(["", "## Evidence"])
    for evidence in manifest["evidence"]:
        lines.append(f"- **{evidence['id']}**: {evidence['status']}")
    lines.extend(["", "## Findings"])
    if findings:
        for finding in findings:
            location = f" ({finding.path})" if finding.path else ""
            lines.append(f"- **{finding.level.upper()} · {finding.code}**{location}: {finding.message}")
    else:
        lines.append("- No findings.")
    lines.extend(["", "> SHA-256 hashes verify packaged file identity. A successful package is not proof that a game launches, renders correctly, or works on target hardware.", ""])
    return "\n".join(lines)


def run_packaging(project: Path, config_path: Path | None, output_dir: Path, validate_only: bool = False) -> dict[str, Any]:
    root = project.expanduser().resolve()
    if not root.is_dir():
        raise ValueError(f"Project directory does not exist: {root}")
    config = load_config(root, config_path)
    output_root = output_dir.expanduser().resolve()
    if output_root == root:
        raise ValueError("output-dir must not be the project root itself.")
    artifacts, evidence, findings = _collect(root, config, output_root)
    if output_root.exists() and not output_root.is_dir():
        raise ValueError(f"output-dir exists but is not a directory: {output_root}")
    output_root.mkdir(parents=True, exist_ok=True)

    has_errors = any(item.level == "error" for item in findings)
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", config["release"]["name"]).strip(".-_") or "release"
    version = re.sub(r"[^A-Za-z0-9._-]+", "-", config["release"]["version"]).strip(".-_") or "0"
    archive_path = output_root / f"{slug}-{version}.zip"
    packaged: list[dict[str, Any]] = []

    if not validate_only and not has_errors:
        fd, temp_name = tempfile.mkstemp(prefix=".igs-release-", suffix=".zip.tmp", dir=output_root)
        os.close(fd)
        temp_archive = Path(temp_name)
        try:
            with zipfile.ZipFile(temp_archive, "w", allowZip64=True) as zf:
                for artifact in artifacts:
                    for entry in artifact["files"]:
                        details = _write_zip_file(zf, entry["source_path"], entry["path"])
                        details["artifact_id"] = artifact["id"]
                        packaged.append(details)
                for item in evidence:
                    if item.get("status") in {"available", "passed"} and item.get("source_path"):
                        details = _write_zip_file(zf, item["source_path"], item["archive_path"])
                        details["evidence_id"] = item["id"]
                        packaged.append(details)
                manifest = _manifest_data(config, artifacts, evidence, packaged, findings)
                zf.writestr("manifest.json", json.dumps(manifest, indent=2, sort_keys=True) + "\n")
            os.replace(temp_archive, archive_path)
        except Exception:
            temp_archive.unlink(missing_ok=True)
            raise
    else:
        for artifact in artifacts:
            for entry in artifact["files"]:
                packaged.append({"path": entry["path"], "sha256": None, "size_bytes": entry["size_bytes"], "artifact_id": artifact["id"]})
        for item in evidence:
            if item.get("status") in {"available", "passed"}:
                packaged.append({"path": item["archive_path"], "sha256": None, "size_bytes": item["size_bytes"], "evidence_id": item["id"]})
        manifest = _manifest_data(config, artifacts, evidence, packaged, findings)

    manifest = _manifest_data(config, artifacts, evidence, packaged, findings)
    if validate_only:
        manifest["summary"]["validation_only"] = True
    manifest_file = output_root / "manifest.json"
    report_file = output_root / "report.json"
    markdown_file = output_root / "report.md"
    manifest_file.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    report = {"manifest": manifest, "findings": [asdict(x) for x in findings], "archive": None if validate_only or has_errors else str(archive_path)}
    report_file.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    markdown_file.write_text(_report_markdown(manifest, findings, None if validate_only or has_errors else archive_path.name), encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate and package IGS game release artifacts with SHA-256 evidence.")
    parser.add_argument("--project", type=Path, required=True, help="Game project root.")
    parser.add_argument("--config", type=Path, help="Release config JSON; defaults to <project>/igs.release.json.")
    parser.add_argument("--output-dir", type=Path, help="Output directory; defaults to <project>/artifacts/igs-release.")
    parser.add_argument("--validate-only", action="store_true", help="Validate configured inputs and write reports without creating a ZIP.")
    args = parser.parse_args(argv)
    root = args.project.expanduser().resolve()
    output = args.output_dir or (root / "artifacts" / "igs-release")
    try:
        report = run_packaging(root, args.config, output, args.validate_only)
    except (ValueError, OSError, RuntimeError, zipfile.BadZipFile) as exc:
        print(f"Release packaging error: {exc}", file=sys.stderr)
        return 2
    summary = report["manifest"]["summary"]
    print(json.dumps({"passed": summary["passed"], "files": summary["file_count"], "bytes": summary["total_bytes"], "errors": summary["errors"], "warnings": summary["warnings"], "archive": report["archive"]}, indent=2))
    return 0 if summary["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
