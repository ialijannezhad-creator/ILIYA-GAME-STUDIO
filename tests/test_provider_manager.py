import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from tools import provider_manager as pm


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload
    def __enter__(self):
        return self
    def __exit__(self, *args):
        return False
    def read(self, size=-1):
        return json.dumps(self.payload).encode("utf-8")


class ProviderManagerTests(unittest.TestCase):
    def test_catalog_has_four_https_providers(self):
        providers = pm.load_providers()
        self.assertEqual(len(providers), 4)
        self.assertTrue(all(p["base_url"].startswith("https://") for p in providers.values()))

    def test_unknown_provider_rejected(self):
        with self.assertRaises(ValueError):
            pm.select_provider("not-a-provider")

    def test_configuration_contains_no_secret(self):
        rendered = pm.configuration("groq", "sample-model")
        self.assertIn("IGS_API_BASE_URL", rendered)
        self.assertIn("IGS_MODEL", rendered)
        self.assertNotIn("IGS_API_KEY=", rendered)
        self.assertNotIn("secret", rendered.lower())

    def test_invalid_model_rejected(self):
        with self.assertRaises(ValueError):
            pm.configuration("groq", "  ")

    def test_missing_key_does_not_make_request(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(pm.urllib.request, "urlopen") as call:
            result = pm.check_provider("groq", "sample-model")
        self.assertEqual(result["status"], "missing_api_key")
        call.assert_not_called()

    def test_valid_response_is_reachable(self):
        with patch.object(pm.urllib.request, "urlopen", return_value=FakeResponse({"choices": [{"message": {"content": "OK"}}]})):
            result = pm.check_provider("groq", "sample-model", "private-test-key")
        self.assertEqual(result["status"], "reachable")
        self.assertNotIn("private-test-key", json.dumps(result))

    def test_rate_limit_is_classified(self):
        error = pm.urllib.error.HTTPError("https://example.invalid", 429, "limited", {}, None)
        with patch.object(pm.urllib.request, "urlopen", side_effect=error):
            result = pm.check_provider("groq", "sample-model", "private-test-key")
        self.assertEqual(result["status"], "rate_limited")
        self.assertNotIn("private-test-key", json.dumps(result))

    def test_auth_failure_is_classified(self):
        error = pm.urllib.error.HTTPError("https://example.invalid", 401, "unauthorized", {}, None)
        with patch.object(pm.urllib.request, "urlopen", side_effect=error):
            result = pm.check_provider("groq", "sample-model", "private-test-key")
        self.assertEqual(result["status"], "auth_failed")


if __name__ == "__main__":
    unittest.main()
