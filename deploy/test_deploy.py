"""Tests for the Mac release script. Run with: python -m unittest deploy/test_deploy.py"""

import importlib.util
import os
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

# Load the script by path: the folder it lives in is also named "deploy".
_spec = importlib.util.spec_from_file_location("deploy_script", Path(__file__).resolve().parent / "deploy.py")
deploy = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(deploy)


def completed(returncode=0, stdout=""):
    return subprocess.CompletedProcess([], returncode, stdout, "")


class DeployTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def test_activate_atomically_replaces_current_symlink(self):
        previous, release = self.root / "previous", self.root / "release"
        previous.mkdir()
        release.mkdir()
        current = self.root / "current"
        current.symlink_to(previous)
        deploy.activate(current, release)
        self.assertEqual(current.resolve(), release.resolve())
        self.assertEqual(list(self.root.glob(".current-*")), [])

    def test_rejects_release_ids_that_are_not_ci_runs(self):
        with self.assertRaises(ValueError):
            deploy.deploy("../../etc")

    def test_reads_settings_file_ignoring_comments(self):
        settings = self.root / "caloriecomp.env"
        settings.write_text("# note\nDJANGO_ALLOWED_HOSTS=fit.example.com,www.fit.example.com\nEMPTY=\nURL=a=b\n")
        self.assertEqual(deploy.read_env(settings), {
            "DJANGO_ALLOWED_HOSTS": "fit.example.com,www.fit.example.com", "EMPTY": "", "URL": "a=b",
        })

    def test_launch_agents_render_to_valid_paths_and_match_their_labels(self):
        for template in deploy.TEMPLATES.glob("*.plist"):
            rendered = deploy.render_agent(template, Path("/Users/me/Sites/caloriecomp"))
            self.assertNotIn("__STATE__", rendered)
            self.assertIn(f"<string>{template.stem}</string>", rendered)
            self.assertTrue(template.stem.startswith(deploy.LABEL_PREFIX))
        for service in deploy.SERVICES:
            self.assertTrue((deploy.TEMPLATES / f"{deploy.label(service)}.plist").is_file())

    def test_api_agent_disables_macos_fork_safety_for_gunicorn_workers(self):
        rendered = deploy.render_agent(deploy.TEMPLATES / "com.joshnardone.caloriecomp.api.plist", Path("/Users/me/x"))
        self.assertIn("<key>OBJC_DISABLE_INITIALIZE_FORK_SAFETY</key>\n\t\t<string>YES</string>", rendered)

    def test_install_agents_writes_changed_agents_and_reloads_them(self):
        calls = []

        def fake_run(command, **kwargs):
            calls.append(command)
            return completed(returncode=0)

        agents = self.root / "LaunchAgents"
        with patch.object(deploy, "launch_agents", return_value=agents), \
                patch.object(deploy.subprocess, "run", side_effect=fake_run):
            deploy.install_agents(self.root / "state")
            first = list(calls)
            calls.clear()
            deploy.install_agents(self.root / "state")

        api = agents / "com.joshnardone.caloriecomp.api.plist"
        self.assertIn(str(self.root / "state" / "current"), api.read_text())
        self.assertIn([deploy.LAUNCHCTL, "bootout", f"{deploy.launchd_domain()}/com.joshnardone.caloriecomp.api"], first)
        # Unchanged agents that are already loaded are left alone.
        self.assertTrue(all(command[1] == "print" for command in calls))

    def test_prune_keeps_newest_releases_and_the_active_ones(self):
        releases = self.root / "releases"
        releases.mkdir()
        paths = []
        for index in range(8):
            path = releases / f"{index}-1-{'a' * 40}"
            path.mkdir()
            os.utime(path, (time.time() + index, time.time() + index))
            paths.append(path)
        deploy.prune(releases, {paths[0].resolve()})
        remaining = sorted(path.name for path in releases.iterdir())
        self.assertEqual(remaining, sorted([paths[0].name, *(path.name for path in paths[3:])]))


if __name__ == "__main__":
    unittest.main()
