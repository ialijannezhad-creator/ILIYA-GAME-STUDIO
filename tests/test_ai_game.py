import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

from ai_game import GameCreatorError, validate_game_html


BASE_HTML = """<!doctype html>
<html><head><title>Validator Test</title>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js"}}</script>
<script type="module" src="./js/main.js"></script>
</head><body>
<div id="igs-game"></div><div id="igs-hud"></div>
<button id="igs-start">Start</button><button id="igs-pause">Pause</button>
<button id="igs-restart">Restart</button><div id="igs-status"></div>
</body></html>"""

VALID_MODULE = """
import * as THREE from 'three';
const renderer = new THREE.WebGLRenderer();
const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
function frame() { requestAnimationFrame(frame); }
requestAnimationFrame(frame);
"""


class AIGameValidatorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.project = Path(self.temp.name)
        (self.project / "js").mkdir()
        (self.project / "css").mkdir()
        (self.project / "index.html").write_text(BASE_HTML, encoding="utf-8")
        (self.project / "js" / "main.js").write_text(VALID_MODULE, encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_accepts_local_module_script(self):
        result = validate_game_html(BASE_HTML, self.project)
        self.assertEqual(result["local_module_count"], 1)

    def test_rejects_forbidden_network_api_in_module(self):
        (self.project / "js" / "main.js").write_text(VALID_MODULE + "\nfetch('/secret');", encoding="utf-8")
        with self.assertRaisesRegex(GameCreatorError, "custom network requests"):
            validate_game_html(BASE_HTML, self.project)

    def test_rejects_remote_css_asset(self):
        (self.project / "css" / "style.css").write_text("body { background: url(https://example.com/x.png); }", encoding="utf-8")
        with self.assertRaisesRegex(GameCreatorError, "remote CSS"):
            validate_game_html(BASE_HTML, self.project)

    def test_rejects_remote_script_tag(self):
        html = BASE_HTML.replace('./js/main.js', 'https://example.com/main.js')
        with self.assertRaisesRegex(GameCreatorError, "External script tags"):
            validate_game_html(html, self.project)


if __name__ == "__main__":
    unittest.main()
