import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from engine_audit import audit_godot, audit_unity, detect_engines, run_audit, safe_path


class NativeEngineAuditTests(unittest.TestCase):
    def make_root(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        return Path(temp.name)

    def make_godot(self, root):
        (root / "Scenes").mkdir()
        (root / "Scripts").mkdir()
        (root / "project.godot").write_text(
            '[application]\nrun/main_scene="res://Scenes/Main.tscn"\n'
            '[autoload]\nSettings="*res://Scripts/settings.gd"\n',
            encoding="utf-8",
        )
        (root / "Scenes/Main.tscn").write_text(
            '[gd_scene load_steps=2 format=3]\n'
            '[ext_resource type="Script" path="res://Scripts/player.gd" id="1"]\n'
            '[node name="Main" type="Node"]\nscript = ExtResource("1")\n',
            encoding="utf-8",
        )
        (root / "Scripts/player.gd").write_text("extends Node\n", encoding="utf-8")
        (root / "Scripts/settings.gd").write_text("extends Node\n", encoding="utf-8")

    def make_unity(self, root):
        (root / "ProjectSettings").mkdir()
        (root / "Packages").mkdir()
        (root / "Assets/Scenes").mkdir(parents=True)
        (root / "Assets/Scripts").mkdir(parents=True)
        (root / "ProjectSettings/ProjectVersion.txt").write_text(
            "m_EditorVersion: 2022.3.20f1\n", encoding="utf-8"
        )
        (root / "Packages/manifest.json").write_text(
            '{"dependencies":{"com.unity.test-framework":"1.1.33"}}',
            encoding="utf-8",
        )
        (root / "ProjectSettings/EditorBuildSettings.asset").write_text(
            "%YAML 1.1\nEditorBuildSettings:\n  m_Scenes:\n"
            "  - enabled: 1\n    path: Assets/Scenes/Main.unity\n"
            "    guid: 11111111111111111111111111111111\n",
            encoding="utf-8",
        )
        (root / "Assets/Scenes/Main.unity").write_text("%YAML 1.1\n", encoding="utf-8")
        (root / "Assets/Scripts/Player.cs").write_text("public class Player {}\n", encoding="utf-8")
        (root / "Assets/Scripts/Player.cs.meta").write_text(
            "fileFormatVersion: 2\nguid: 22222222222222222222222222222222\n",
            encoding="utf-8",
        )

    def test_detects_godot_and_unity_layouts(self):
        root = self.make_root()
        self.make_godot(root)
        self.assertEqual(detect_engines(root), ["godot"])
        unity = self.make_root()
        self.make_unity(unity)
        self.assertEqual(detect_engines(unity), ["unity"])

    def test_valid_godot_project_has_no_findings(self):
        root = self.make_root()
        self.make_godot(root)
        findings, metrics = audit_godot(root)
        self.assertEqual(findings, [])
        self.assertEqual(metrics["scene_resource_files"], 1)
        self.assertEqual(metrics["gdscript_files"], 2)
        self.assertGreaterEqual(metrics["resource_references_checked"], 1)

    def test_godot_missing_main_scene_is_error(self):
        root = self.make_root()
        self.make_godot(root)
        (root / "project.godot").write_text('[application]\n', encoding="utf-8")
        findings, _ = audit_godot(root)
        self.assertIn("GODOT_MAIN_SCENE_UNSET", {item.code for item in findings})

    def test_godot_missing_scene_is_error(self):
        root = self.make_root()
        self.make_godot(root)
        (root / "project.godot").write_text(
            '[application]\nrun/main_scene="res://Scenes/Nope.tscn"\n',
            encoding="utf-8",
        )
        findings, _ = audit_godot(root)
        self.assertIn("GODOT_MAIN_SCENE_MISSING", {item.code for item in findings})

    def test_godot_missing_autoload_is_error(self):
        root = self.make_root()
        self.make_godot(root)
        (root / "project.godot").write_text(
            '[application]\nrun/main_scene="res://Scenes/Main.tscn"\n'
            '[autoload]\nSettings="*res://Scripts/nope.gd"\n',
            encoding="utf-8",
        )
        findings, _ = audit_godot(root)
        self.assertIn("GODOT_AUTOLOAD_MISSING", {item.code for item in findings})

    def test_godot_missing_scene_dependency_is_error(self):
        root = self.make_root()
        self.make_godot(root)
        (root / "Scenes/Main.tscn").write_text(
            '[gd_scene format=3]\n'
            '[ext_resource type="Script" path="res://Scripts/missing.gd" id="1"]\n',
            encoding="utf-8",
        )
        findings, _ = audit_godot(root)
        self.assertIn("GODOT_RESOURCE_MISSING", {item.code for item in findings})

    def test_resource_path_cannot_escape_root(self):
        root = self.make_root()
        target, error = safe_path(root, "res://../../outside.gd")
        self.assertIsNone(target)
        self.assertEqual(error, "path escapes project root")

    def test_valid_unity_project_has_no_findings(self):
        root = self.make_root()
        self.make_unity(root)
        findings, metrics = audit_unity(root)
        self.assertEqual(findings, [])
        self.assertEqual(metrics["build_scenes"], 1)
        self.assertEqual(metrics["package_dependencies"], 1)
        self.assertEqual(metrics["csharp_files"], 1)

    def test_unity_missing_build_scene_is_error(self):
        root = self.make_root()
        self.make_unity(root)
        (root / "ProjectSettings/EditorBuildSettings.asset").write_text(
            "EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Scenes/Missing.unity\n",
            encoding="utf-8",
        )
        findings, _ = audit_unity(root)
        self.assertIn("UNITY_BUILD_SCENE_MISSING", {item.code for item in findings})

    def test_unity_invalid_manifest_is_error(self):
        root = self.make_root()
        self.make_unity(root)
        (root / "Packages/manifest.json").write_text("{broken", encoding="utf-8")
        findings, _ = audit_unity(root)
        self.assertIn("UNITY_MANIFEST_INVALID", {item.code for item in findings})

    def test_unity_invalid_assembly_definition_is_error(self):
        root = self.make_root()
        self.make_unity(root)
        (root / "Assets/Scripts/Game.asmdef").write_text(
            '{"name":"Game","references":"not-an-array"}', encoding="utf-8"
        )
        findings, _ = audit_unity(root)
        self.assertIn("UNITY_ASMDEF_INVALID", {item.code for item in findings})

    def test_unity_duplicate_meta_guids_are_reported(self):
        root = self.make_root()
        self.make_unity(root)
        (root / "Assets/Scenes/Main.unity.meta").write_text(
            "guid: 22222222222222222222222222222222\n", encoding="utf-8"
        )
        findings, _ = audit_unity(root)
        self.assertIn("UNITY_DUPLICATE_GUID", {item.code for item in findings})

    def test_unity_missing_manifest_and_build_settings_are_warnings(self):
        root = self.make_root()
        self.make_unity(root)
        (root / "Packages/manifest.json").unlink()
        (root / "ProjectSettings/EditorBuildSettings.asset").unlink()
        findings, _ = audit_unity(root)
        codes = {item.code for item in findings}
        self.assertIn("UNITY_MANIFEST_MISSING", codes)
        self.assertIn("UNITY_BUILD_SETTINGS_MISSING", codes)
        self.assertFalse(any(item.level == "error" for item in findings))

    def test_run_audit_reports_static_scope(self):
        root = self.make_root()
        self.make_godot(root)
        report = run_audit(root, ["godot"])
        self.assertTrue(report["summary"]["passed"])
        self.assertIn("does not run an engine editor", report["scope"])


if __name__ == "__main__":
    unittest.main()
