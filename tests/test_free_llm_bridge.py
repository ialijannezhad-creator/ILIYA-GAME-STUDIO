import unittest
from tools.free_llm_bridge import configure, load_catalog


class FreeLLMBridgeTests(unittest.TestCase):
    def test_catalog_has_expected_provider_presets(self):
        providers = load_catalog()
        self.assertTrue({"groq", "gemini", "cerebras", "zai"}.issubset(providers))

    def test_configure_emits_runtime_settings_without_api_key(self):
        output = configure("groq", "example-model")
        self.assertIn('IGS_API_BASE_URL="https://api.groq.com/openai/v1"', output)
        self.assertIn('IGS_MODEL="example-model"', output)
        self.assertNotIn("IGS_API_KEY=", output)

    def test_unknown_provider_is_rejected(self):
        with self.assertRaises(ValueError):
            configure("unknown", "model")

    def test_blank_model_is_rejected(self):
        with self.assertRaises(ValueError):
            configure("groq", "  ")


if __name__ == "__main__":
    unittest.main()
