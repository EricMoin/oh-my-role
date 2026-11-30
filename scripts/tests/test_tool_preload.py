"""Check the startup hints shipped with registry roles, including nested and inline children."""
from pathlib import Path
import unittest

import yaml


ROLES = Path(__file__).resolve().parents[2] / "roles"
NATIVE_ALIASES = {
    "read": "Read", "write": "Write", "edit": "Edit", "grep": "Grep",
    "glob": "Glob", "bash": "Bash", "web_fetch": "WebFetch", "web_search": "WebSearch",
}


def role_configs(directory):
    def visit(config, source):
        yield source, config
        for child in config.get("subagents", []):
            yield from visit(child, source + "#" + child["name"])

    manifest = directory / "role.yaml"
    yield from visit(yaml.safe_load(manifest.read_text()), str(manifest.relative_to(ROLES)))
    for child in sorted(directory.glob("subagents/*/role.yaml")):
        yield from role_configs(child.parent)


class ToolPreloadContract(unittest.TestCase):
    def test_shipped_lists_use_unique_exact_names_and_respect_explicit_role_denials(self):
        for manifest in sorted(ROLES.glob("*/role.yaml")):
            for source, config in role_configs(manifest.parent):
                if "tool_preload" not in config:
                    continue
                with self.subTest(manifest=source):
                    tools = config["tool_preload"]
                    self.assertIsInstance(tools, list)
                    self.assertLessEqual(len(tools), 32)
                    self.assertEqual(len(set(tools)), len(tools))
                    policy = config.get("tools", {})
                    for name in tools:
                        self.assertIsInstance(name, str)
                        self.assertRegex(name, r"^[^\s*]+$")
                        if name in policy:
                            self.assertIsNot(policy[name], False, name)
                        elif name in NATIVE_ALIASES:
                            self.assertIsNot(policy.get(NATIVE_ALIASES[name]), False, name)

    def test_coordinator_writer_reviewer_and_inline_fixture_start_with_their_tools(self):
        def read_manifest(path):
            return yaml.safe_load((ROLES / path / "role.yaml").read_text())

        self.assertIn("graph_declare", read_manifest("emperor")["tool_preload"])
        self.assertNotIn("write", read_manifest("emperor")["tool_preload"])
        self.assertIn("write", read_manifest("doc-writer/subagents/guide-writer")["tool_preload"])
        reviewer = read_manifest("doc-writer/subagents/humanizer-reviewer")
        self.assertNotIn("write", reviewer.get("tool_preload", []))
        self.assertIn("bash", read_manifest("git-master")["tool_preload"])
        echo = next(child for child in read_manifest("rolebox-tester")["subagents"] if child["name"] == "Echo")
        self.assertEqual(echo["tool_preload"], [])
