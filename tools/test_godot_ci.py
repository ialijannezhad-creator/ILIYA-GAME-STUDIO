from __future__ import annotations

import errno
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import godot_ci


class GodotCITests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "Scenes").mkdir()
        (self.root / "Scripts").mkdir()
        (self.root / "tests").mkdir()
        (self.root / ".godot/imported").mkdir(parents=True)
        (self.root / "project.godot").write_text(
            '[application]\nrun/main_scene="res://Scenes/Main.tscn"\n', encoding="utf-8"
        )
        (self.root / "Scenes/Main.tscn").write_text('[gd_scene format=3]\n[node name="Main" type="Node"]\n', encoding="utf-8")
        (self.root / "Scripts/main.gd").write_text("extends Node\n", encoding="utf-8")
        (self.root / "tests/ci_tests.gd").write_text("extends SceneTree\n", encoding="utf-8")
        (self.root / ".godot/imported/cache.gd").write_text("invalid", encoding="utf-8")
        self.config = self.root / "igs.godot.json"
        self.config.write_text(json.dumps({"test_script": "res://tests/ci_tests.gd", "quit_after_frames": 5}), encoding="utf-8")

    def mock_engine(self, fail_at=None, error_output_at=None, version="4.8.stable.official"):
        calls = []

        def run(command, **kwargs):
            calls.append(command)
            name = "version" if "--version" in command else (
                "import" if "--import" in command else
                "parse" if "--check-only" in command else
                "tests" if "--script" in command else
                "smoke" if "--quit-after" in command else
                "export" if "--export-debug" in command or "--export-release" in command else "other"
            )
            code = 1 if name == fail_at else 0
            stdout = version if name == "version" else ("ERROR: synthetic failure" if name == error_output_at else "OK")
            return SimpleNamespace(returncode=code, stdout=stdout, stderr="")

        return calls, run

    def test_parse_version(self):
        self.assertEqual(godot_ci.parse_version("4.8.stable.official"), (4, 8, 0))
        self.assertEqual(godot_ci.parse_version("4.3.2.mono"), (4, 3, 2))
        self.assertIsNone(godot_ci.parse_version("not a version"))

    def test_full_pipeline_runs_import_script_test_and_scene(self):
        calls, fake = self.mock_engine()
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertTrue(report["summary"]["passed"], report)
        names = [item["name"] for item in report["stages"]]
        self.assertEqual(names, ["engine-version", "import-resources", "parse:res://Scripts/main.gd", "parse:res://tests/ci_tests.gd", "project-tests", "main-scene-smoke", "export"])
        self.assertTrue(any("--import" in call for call in calls))
        self.assertTrue(any("--check-only" in call for call in calls))
        self.assertTrue(any("--quit-after" in call for call in calls))
        self.assertEqual(report["summary"]["skipped_stages"], 1)

    def test_script_discovery_ignores_godot_cache(self):
        scripts = godot_ci._discover_scripts(self.root, None)
        self.assertEqual(scripts, ["res://Scripts/main.gd", "res://tests/ci_tests.gd"])

    def test_rejects_resource_path_escape(self):
        with self.assertRaises(ValueError):
            godot_ci._resource_file(self.root, "res://../../outside.gd", "test_script")

    def test_rejects_missing_configured_script(self):
        self.config.write_text(json.dumps({"scripts": ["res://Scripts/missing.gd"]}), encoding="utf-8")
        calls, fake = self.mock_engine()
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(report["stages"][-1]["name"], "gdscript-parse-checks")

    def test_minimum_version_blocks_pipeline(self):
        self.config.write_text(json.dumps({"minimum_version": "4.9"}), encoding="utf-8")
        calls, fake = self.mock_engine(version="4.8.stable.official")
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(len(calls), 1)
        self.assertIn("4.9 or newer", report["stages"][0]["error"])

    def test_import_failure_stops_later_stages(self):
        calls, fake = self.mock_engine(fail_at="import")
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual([x["name"] for x in report["stages"]], ["engine-version", "import-resources"])

    def test_engine_error_output_is_failure_even_with_zero_exit(self):
        calls, fake = self.mock_engine(error_output_at="smoke")
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(report["stages"][-1]["status"], "failed")

    def test_rejects_invalid_export_config_type(self):
        self.config.write_text(json.dumps({"export": "not-an-object"}), encoding="utf-8")
        calls, fake = self.mock_engine()
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertFalse(report["summary"]["passed"])
        self.assertIn("export config must be an object", report["error"])
        self.assertEqual(calls, [])

    def test_exec_format_wrapper_is_retried_through_bash(self):
        calls = []

        def runner(command, **kwargs):
            calls.append(command)
            if len(calls) == 1:
                raise OSError(errno.ENOEXEC, "Exec format error")
            stdout = "4.8.stable.official" if "--version" in command else "OK"
            return SimpleNamespace(returncode=0, stdout=stdout, stderr="")

        with patch.object(godot_ci.subprocess, "run", side_effect=runner):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertTrue(report["summary"]["passed"], report)
        self.assertEqual(calls[1][0], "/bin/bash")
        self.assertEqual(report["stages"][0]["launcher_retry"][0], "/bin/bash")

    def test_timeout_is_recorded(self):
        def timeout(*args, **kwargs):
            raise godot_ci.subprocess.TimeoutExpired(args[0], kwargs["timeout"], output="late")
        with patch.object(godot_ci.subprocess, "run", side_effect=timeout):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(report["stages"][0]["status"], "timeout")

    def test_optional_export_uses_named_preset_and_output(self):
        self.config.write_text(json.dumps({
            "import": False, "check_scripts": False, "test_script": None,
            "run_main_scene": False,
            "export": {"enabled": True, "kind": "release", "preset": "Linux/X11", "output": "builds/demo.x86_64"},
        }), encoding="utf-8")
        calls, fake = self.mock_engine()
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root, "fake-godot", self.config)
        self.assertTrue(report["summary"]["passed"], report)
        self.assertTrue(any("--export-release" in call and "Linux/X11" in call for call in calls))
        self.assertTrue((self.root / "builds").is_dir())

    def test_missing_project_is_reported_without_running_engine(self):
        calls, fake = self.mock_engine()
        with patch.object(godot_ci.subprocess, "run", side_effect=fake):
            report = godot_ci.run_pipeline(self.root / "missing", "fake-godot")
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
