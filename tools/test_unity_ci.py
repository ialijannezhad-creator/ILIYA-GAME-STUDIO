from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import unity_ci


class UnityCITests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "ProjectSettings").mkdir()
        (self.root / "Packages").mkdir()
        (self.root / "Assets/Scenes").mkdir(parents=True)
        (self.root / "ProjectSettings/ProjectVersion.txt").write_text("m_EditorVersion: 2022.3.20f1\n", encoding="utf-8")
        (self.root / "Packages/manifest.json").write_text('{"dependencies":{"com.unity.test-framework":"1.1.33"}}', encoding="utf-8")
        (self.root / "ProjectSettings/EditorBuildSettings.asset").write_text(
            "EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Scenes/Main.unity\n    guid: 11111111111111111111111111111111\n",
            encoding="utf-8",
        )
        (self.root / "Assets/Scenes/Main.unity").write_text("%YAML 1.1\n", encoding="utf-8")
        self.config = self.root / "igs.unity.json"
        self.config.write_text(json.dumps({"test_modes": ["EditMode"]}), encoding="utf-8")
        self.output = self.root / "artifacts/unity-ci"

    def fake_editor(self, fail_on=None, compile_error=False, test_xml=True, build_output=True):
        calls = []
        def run(command, **kwargs):
            calls.append(command)
            name = "tests" if "-runTests" in command else ("build" if "-executeMethod" in command else "import")
            code = 1 if fail_on == name else 0
            stdout = "error CS1000: synthetic compiler failure" if compile_error and name == "import" else "Unity batch operation completed."
            if name == "tests" and test_xml:
                result = Path(command[command.index("-testResults") + 1])
                result.parent.mkdir(parents=True, exist_ok=True)
                result.write_text('<test-run result="Passed" total="1" passed="1" failed="0"><test-case name="Smoke" result="Passed"/></test-run>', encoding="utf-8")
            if name == "build" and build_output and code == 0:
                path = Path(kwargs["env"]["IGS_UNITY_BUILD_OUTPUT"])
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"fake-player-build")
            return SimpleNamespace(returncode=code, stdout=stdout, stderr="")
        return calls, run

    def test_parse_unity_version(self):
        self.assertEqual(unity_ci.parse_unity_version("m_EditorVersion: 2022.3.20f1"), (2022, 3, 20))
        self.assertIsNone(unity_ci.parse_unity_version("unknown"))

    def test_import_and_editmode_tests_pass(self):
        calls, fake = self.fake_editor()
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertTrue(report["summary"]["passed"], report)
        self.assertEqual(report["summary"]["passed_stages"], 3)
        self.assertIn("-accept-apiupdate", calls[0])
        self.assertIn("-runTests", calls[1])
        editmode = next(stage for stage in report["stages"] if stage["name"] == "editmode-tests")
        self.assertEqual(editmode["test_summary"]["total"], 1)

    def test_test_runner_nonzero_exit_fails_pipeline(self):
        calls, fake = self.fake_editor(fail_on="tests")
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(report["stages"][-1]["status"], "failed")

    def test_missing_test_results_xml_fails_stage(self):
        calls, fake = self.fake_editor(test_xml=False)
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertIn("did not create", report["stages"][-1]["error"])

    def test_failed_test_case_is_reported(self):
        xml = self.output / "failed.xml"
        xml.parent.mkdir(parents=True)
        xml.write_text('<test-run result="Failed" total="1" passed="0" failed="1"><test-case name="Bad" result="Failed"><failure/></test-case></test-run>', encoding="utf-8")
        report = unity_ci._parse_test_results(xml)
        self.assertFalse(report["passed"])
        self.assertEqual(report["failed"], 1)
        self.assertEqual(report["failed_case_names"], ["Bad"])

    def test_build_injects_helper_and_removes_it_afterwards(self):
        self.config.write_text(json.dumps({"test_modes": [], "build": {"enabled": True, "target": "StandaloneLinux64", "output": "Builds/Game.x86_64"}}), encoding="utf-8")
        calls, fake = self.fake_editor()
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertTrue(report["summary"]["passed"], report)
        self.assertIn("-executeMethod", calls[-1])
        self.assertFalse((self.root / unity_ci.BUILD_HELPER_RELATIVE).exists())
        self.assertTrue((self.root / "Builds/Game.x86_64").is_file())

    def test_existing_helper_is_never_overwritten(self):
        self.config.write_text(json.dumps({"test_modes": [], "build": {"enabled": True, "target": "StandaloneLinux64", "output": "Builds/Game.x86_64"}}), encoding="utf-8")
        helper = self.root / unity_ci.BUILD_HELPER_RELATIVE
        helper.parent.mkdir(parents=True)
        helper.write_text("// project-owned", encoding="utf-8")
        calls, fake = self.fake_editor()
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertIn("Refusing to overwrite", report["stages"][-1]["error"])
        self.assertEqual(helper.read_text(encoding="utf-8"), "// project-owned")
        self.assertEqual(len(calls), 1)

    def test_missing_build_artifact_fails(self):
        self.config.write_text(json.dumps({"test_modes": [], "build": {"enabled": True, "target": "StandaloneLinux64", "output": "Builds/Game.x86_64"}}), encoding="utf-8")
        calls, fake = self.fake_editor(build_output=False)
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertIn("output was not created", report["stages"][-1]["error"])

    def test_invalid_test_mode_is_rejected(self):
        self.config.write_text(json.dumps({"test_modes": ["ConsoleMode"]}), encoding="utf-8")
        calls, fake = self.fake_editor()
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertIn("EditMode and/or PlayMode", report["error"])
        self.assertEqual(calls, [])

    def test_compile_error_fails_even_with_zero_exit_code(self):
        self.config.write_text(json.dumps({"test_modes": []}), encoding="utf-8")
        calls, fake = self.fake_editor(compile_error=True)
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertIn("compiler/build error", report["stages"][-1]["error"])

    def test_minimum_unity_version_is_enforced(self):
        self.config.write_text(json.dumps({"minimum_version": "2023.1.0f1"}), encoding="utf-8")
        calls, fake = self.fake_editor()
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertIn("2023.1.0f1 or newer", report["error"])
        self.assertEqual(calls, [])

    def test_build_output_must_stay_inside_project(self):
        self.config.write_text(json.dumps({"build": {"enabled": True, "target": "StandaloneLinux64", "output": "../outside/Game"}}), encoding="utf-8")
        with self.assertRaises(ValueError):
            unity_ci._load_config(self.root, self.config)

    def test_missing_project_is_rejected_without_editor_launch(self):
        calls, fake = self.fake_editor()
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root / "missing", "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(calls, [])

    def test_static_audit_errors_block_editor_run(self):
        (self.root / "ProjectSettings/EditorBuildSettings.asset").write_text(
            "EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Scenes/Missing.unity\n",
            encoding="utf-8",
        )
        calls, fake = self.fake_editor()
        with patch.object(unity_ci.subprocess, "run", side_effect=fake):
            report = unity_ci.run_pipeline(self.root, "fake-unity", output_dir=self.output)
        self.assertFalse(report["summary"]["passed"])
        self.assertEqual(report["stages"][0]["status"], "failed")
        self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
