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

    def test_api_agent_runs_threaded_workers_so_syncs_do_not_block_other_requests(self):
        rendered = deploy.render_agent(deploy.TEMPLATES / "com.joshnardone.caloriecomp.api.plist", Path("/Users/me/x"))
        self.assertIn("<string>--worker-class</string>\n\t\t<string>gthread</string>", rendered)
        self.assertIn("<string>--threads</string>\n\t\t<string>4</string>", rendered)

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

    def test_reloading_a_changed_agent_waits_for_launchd_and_retries_bootstrap(self):
        """launchctl bootout returns before the service is gone, so the first bootstrap can fail with 5."""
        state = {"loaded": True, "prints_after_bootout": 3, "bootstrap_failures": 2}
        calls = []

        def fake_run(command, **kwargs):
            calls.append(command[1])
            if command[1] == "print":
                if not state["loaded"] and state["prints_after_bootout"] > 0:
                    state["prints_after_bootout"] -= 1
                    return completed(returncode=0)  # launchd is still tearing it down
                return completed(returncode=0 if state["loaded"] else 113)
            if command[1] == "bootout":
                state["loaded"] = False
            if command[1] == "bootstrap":
                if state["bootstrap_failures"]:
                    state["bootstrap_failures"] -= 1
                    return completed(returncode=5)
                state["loaded"] = True
            return completed()

        agents = self.root / "LaunchAgents"
        agents.mkdir()
        (agents / "com.joshnardone.caloriecomp.api.plist").write_text("old")
        with patch.object(deploy, "launch_agents", return_value=agents), \
                patch.object(deploy.subprocess, "run", side_effect=fake_run), patch.object(deploy.time, "sleep"):
            deploy.unload("com.joshnardone.caloriecomp.api")
            deploy.bootstrap("com.joshnardone.caloriecomp.api", agents / "com.joshnardone.caloriecomp.api.plist")
        self.assertTrue(state["loaded"])
        self.assertEqual(calls.count("bootstrap"), 3)
        self.assertEqual(calls[-1], "enable")

    def test_restart_loads_a_service_that_is_not_loaded_before_kickstarting(self):
        calls = []
        loaded = set()

        def fake_run(command, **kwargs):
            calls.append(command)
            if command[1] == "print":
                name = command[2].rsplit("/", 1)[1]
                return completed(returncode=0, stdout="state = running") if name in loaded else completed(returncode=113)
            if command[1] == "bootstrap":
                loaded.add(Path(command[3]).stem)
            return completed()

        with patch.object(deploy, "launch_agents", return_value=self.root), \
                patch.object(deploy.subprocess, "run", side_effect=fake_run), patch.object(deploy.time, "sleep"):
            deploy.restart_services(self.root)
        for service in deploy.SERVICES:
            self.assertIn(deploy.label(service), loaded)
        bootstraps = [i for i, c in enumerate(calls) if c[1] == "bootstrap"]
        kicks = [i for i, c in enumerate(calls) if c[1] == "kickstart"]
        self.assertLess(bootstraps[0], kicks[0])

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
