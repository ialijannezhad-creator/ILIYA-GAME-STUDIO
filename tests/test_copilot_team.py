import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

from validate_copilot_team import EXPECTED_AGENTS, parse_agent, validate_repo


class CopilotTeamTests(unittest.TestCase):
    def test_team_has_coordinator_and_ten_specialists(self):
        self.assertEqual(len(EXPECTED_AGENTS), 11)
        self.assertIn("igs-producer-director", EXPECTED_AGENTS)

    def test_all_profiles_have_valid_targets_and_core_tools(self):
        agent_dir = ROOT / ".github" / "agents"
        for path in agent_dir.glob("*.agent.md"):
            with self.subTest(agent=path.name):
                fields, body = parse_agent(path)
                self.assertEqual(fields["target"], "github-copilot")
                self.assertTrue({"read", "search", "edit", "execute"}.issubset(set(fields["tools"])))
                self.assertGreaterEqual(len(body), 200)

    def test_only_director_can_delegate(self):
        agent_dir = ROOT / ".github" / "agents"
        for path in agent_dir.glob("*.agent.md"):
            fields, _ = parse_agent(path)
            can_delegate = "agent" in fields["tools"]
            self.assertEqual(can_delegate, path.name.startswith("igs-producer-director."))

    def test_repository_team_configuration_is_complete(self):
        self.assertEqual(validate_repo(ROOT), [])


if __name__ == "__main__":
    unittest.main()
