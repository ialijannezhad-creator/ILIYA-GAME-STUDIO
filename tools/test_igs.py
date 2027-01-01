import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from igs import detect_engines, resolve_reference, scan_project


class IGSInspectorTests(unittest.TestCase):
    def make_project(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        return Path(self.temp.name)

    def test_detects_threejs_from_package_manifest(self):
        root = self.make_project()
        (root / "package.json").write_text(
            json.dumps({"dependencies": {"three": "^0.170.0"}}),
            encoding="utf-8",
        )
        self.assertIn("Three.js", detect_engines(root))

    def test_detects_godot_project(self):
        root = self.make_project()
        (root / "project.godot").write_text("[application]\n", encoding="utf-8")
        self.assertIn("Godot", detect_engines(root))

    def test_html_missing_local_asset_is_an_error(self):
        root = self.make_project()
        (root / "index.html").write_text(
            '<!doctype html><script src="./missing.js"></script>',
            encoding="utf-8",
        )
        _, findings, _ = scan_project(root)
        self.assertTrue(any(item.code == "MISSING_REFERENCE" for item in findings))

    def test_external_html_references_are_ignored(self):
        root = self.make_project()
        (root / "index.html").write_text(
            '<script src="https://cdn.example.test/app.js"></script>'
            '<img src="data:image/png;base64,AAAA">',
            encoding="utf-8",
        )
        _, findings, _ = scan_project(root)
        self.assertFalse(any(item.code == "MISSING_REFERENCE" for item in findings))

    def test_module_import_missing_file_is_an_error(self):
        root = self.make_project()
        (root / "main.js").write_text('import "./missing-module.js";', encoding="utf-8")
        _, findings, _ = scan_project(root)
        self.assertTrue(any(item.code == "MISSING_REFERENCE" for item in findings))

    def test_path_escape_is_reported(self):
        root = self.make_project()
        owner = root / "index.html"
        target, error = resolve_reference(root, owner, "../outside.png")
        self.assertIsNone(target)
        self.assertEqual(error, "reference escapes the project directory")

    def test_invalid_python_syntax_is_reported(self):
        root = self.make_project()
        (root / "broken.py").write_text("def unfinished(:\n", encoding="utf-8")
        _, findings, _ = scan_project(root)
        self.assertTrue(any(item.code == "PYTHON_SYNTAX" for item in findings))


if __name__ == "__main__":
    unittest.main()
