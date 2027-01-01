from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import release_packager as rp


class ReleasePackagerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "dist/web/assets").mkdir(parents=True)
        (self.root / "dist/web/index.html").write_text("<!doctype html>", encoding="utf-8")
        (self.root / "dist/web/assets/game.js").write_text("console.log('game')", encoding="utf-8")
        (self.root / "dist/web/node_modules/ignored").mkdir(parents=True)
        (self.root / "dist/web/node_modules/ignored/big.js").write_text("ignore", encoding="utf-8")
        (self.root / "artifacts/qa").mkdir(parents=True)
        (self.root / "artifacts/qa/report.json").write_text(json.dumps({"summary": {"passed": True}}), encoding="utf-8")
        self.config = self.root / "igs.release.json"
        self.config.write_text(json.dumps({
            "schema_version": 1,
            "release": {"name": "Sample Game", "version": "2.4.0"},
            "artifacts": [{"id": "web", "path": "dist/web", "engine": "threejs", "target": "browser", "kind": "directory"}],
            "evidence": [{"id": "browser-qa", "path": "artifacts/qa/report.json", "required": True, "require_passed": True}],
        }), encoding="utf-8")
        self.output = self.root / "artifacts/igs-release"

    def test_packages_directory_and_evidence_with_hashes(self):
        report = rp.run_packaging(self.root, None, self.output)
        self.assertTrue(report["manifest"]["summary"]["passed"], report)
        archive = Path(report["archive"])
        self.assertTrue(archive.is_file())
        with zipfile.ZipFile(archive) as zf:
            names = set(zf.namelist())
            self.assertIn("web/index.html", names)
            self.assertIn("web/assets/game.js", names)
            self.assertIn("_evidence/browser-qa/report.json", names)
            self.assertIn("manifest.json", names)
            self.assertFalse(any("node_modules" in name for name in names))
            manifest = json.loads(zf.read("manifest.json"))
            game_entry = next(item for item in manifest["artifacts"][0]["files"] if item["path"] == "web/index.html")
            self.assertEqual(game_entry["sha256"], hashlib.sha256(b"<!doctype html>").hexdigest())
        self.assertTrue((self.output / "report.md").is_file())

    def test_missing_required_artifact_fails_without_archive(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"][0]["path"] = "does-not-exist"
        self.config.write_text(json.dumps(config), encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertFalse(report["manifest"]["summary"]["passed"])
        self.assertIsNone(report["archive"])
        self.assertIn("ARTIFACT_MISSING", [item["code"] for item in report["findings"]])

    def test_failed_required_evidence_blocks_release(self):
        (self.root / "artifacts/qa/report.json").write_text(json.dumps({"summary": {"passed": False}}), encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertFalse(report["manifest"]["summary"]["passed"])
        self.assertIsNone(report["archive"])
        self.assertIn("EVIDENCE_FAILED", [item["code"] for item in report["findings"]])

    def test_optional_missing_evidence_is_warning_not_failure(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["evidence"][0]["path"] = "artifacts/qa/missing.json"
        config["evidence"][0]["required"] = False
        self.config.write_text(json.dumps(config), encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertTrue(report["manifest"]["summary"]["passed"])
        self.assertEqual(report["manifest"]["summary"]["warnings"], 1)

    def test_validate_only_does_not_create_zip(self):
        report = rp.run_packaging(self.root, None, self.output, validate_only=True)
        self.assertTrue(report["manifest"]["summary"]["passed"])
        self.assertTrue(report["manifest"]["summary"]["validation_only"])
        self.assertIsNone(report["archive"])
        self.assertFalse(any(self.output.glob("*.zip")))

    def test_rejects_parent_directory_traversal_in_config(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"][0]["path"] = "../outside"
        self.config.write_text(json.dumps(config), encoding="utf-8")
        with self.assertRaises(ValueError):
            rp.load_config(self.root, None)

    def test_rejects_absolute_artifact_paths(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"][0]["path"] = str(self.root / "dist/web")
        self.config.write_text(json.dumps(config), encoding="utf-8")
        with self.assertRaises(ValueError):
            rp.load_config(self.root, None)

    def test_rejects_duplicate_ids(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"].append(dict(config["artifacts"][0]))
        self.config.write_text(json.dumps(config), encoding="utf-8")
        with self.assertRaises(ValueError):
            rp.load_config(self.root, None)

    def test_rejects_invalid_evidence_report_when_pass_required(self):
        (self.root / "artifacts/qa/report.json").write_text("{}", encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertFalse(report["manifest"]["summary"]["passed"])
        self.assertIn("EVIDENCE_UNVERIFIABLE", [item["code"] for item in report["findings"]])

    def test_output_directory_is_not_included_when_nested_in_artifact(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"][0]["path"] = "dist"
        config["evidence"] = []
        self.config.write_text(json.dumps(config), encoding="utf-8")
        nested_output = self.root / "dist/package-output"
        report = rp.run_packaging(self.root, None, nested_output)
        self.assertTrue(report["manifest"]["summary"]["passed"], report)
        with zipfile.ZipFile(report["archive"]) as zf:
            self.assertFalse(any("package-output" in item for item in zf.namelist()))
        second = rp.run_packaging(self.root, None, nested_output)
        self.assertTrue(second["manifest"]["summary"]["passed"], second)
        with zipfile.ZipFile(second["archive"]) as zf:
            self.assertFalse(any("package-output" in item for item in zf.namelist()))

    def test_detects_artifact_kind_mismatch(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"][0]["kind"] = "file"
        self.config.write_text(json.dumps(config), encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertFalse(report["manifest"]["summary"]["passed"])
        self.assertIn("ARTIFACT_KIND_MISMATCH", [item["code"] for item in report["findings"]])

    def test_symlink_file_is_rejected(self):
        target = self.root / "outside-target.bin"
        target.write_bytes(b"not part of the release")
        link = self.root / "dist/web/leak.bin"
        try:
            link.symlink_to(target)
        except (OSError, NotImplementedError):
            self.skipTest("Symlinks are not available on this platform.")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertFalse(report["manifest"]["summary"]["passed"])
        self.assertIn("ARTIFACT_SYMLINK", [item["code"] for item in report["findings"]])

    def test_symlink_artifact_root_is_rejected(self):
        real_dir = self.root / "real-output"
        real_dir.mkdir()
        (real_dir / "game.bin").write_bytes(b"game")
        alias = self.root / "linked-output"
        try:
            alias.symlink_to(real_dir, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest("Symlinks are not available on this platform.")
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"][0]["path"] = "linked-output"
        config["evidence"] = []
        self.config.write_text(json.dumps(config), encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertFalse(report["manifest"]["summary"]["passed"])
        self.assertIn("ARTIFACT_SYMLINK", [item["code"] for item in report["findings"]])

    def test_output_directory_must_not_be_parent_of_artifact(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["evidence"] = []
        self.config.write_text(json.dumps(config), encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.root / "dist")
        self.assertFalse(report["manifest"]["summary"]["passed"])
        self.assertIn("OUTPUT_DIR_CONTAINS_ARTIFACT", [item["code"] for item in report["findings"]])

    def test_rejects_dot_and_empty_path_segments(self):
        for invalid in (".", "dist//web"):
            with self.subTest(path=invalid):
                with self.assertRaises(ValueError):
                    rp._safe_relative_path(invalid, "artifact.path")

    def test_include_and_exclude_filters_are_applied(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        config["artifacts"][0]["include"] = ["**/*.html", "**/*.js"]
        config["artifacts"][0]["exclude"] = ["assets/*"]
        config["evidence"] = []
        self.config.write_text(json.dumps(config), encoding="utf-8")
        report = rp.run_packaging(self.root, None, self.output)
        self.assertTrue(report["manifest"]["summary"]["passed"])
        self.assertEqual(report["manifest"]["summary"]["file_count"], 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
