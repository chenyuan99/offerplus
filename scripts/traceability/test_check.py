import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import check


class RegistrationTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.config = self.root / ".duvet/config.toml"
        self.config.parent.mkdir()
        self.config.touch()

    def add_spec(self, path, *, registered=False):
        spec = self.root / path
        spec.parent.mkdir(parents=True, exist_ok=True)
        spec.touch()
        if registered:
            with self.config.open("a") as config:
                config.write(f'[[specification]]\nsource = "{path}"\n')

    def test_reports_every_missing_delta_even_when_capability_is_registered(self):
        self.add_spec("openspec/specs/foo/spec.md", registered=True)
        self.add_spec("openspec/changes/first/specs/foo/spec.md", registered=True)
        self.add_spec("openspec/changes/second/specs/foo/spec.md")
        self.add_spec("openspec/changes/second/specs/bar/spec.md")
        errors = check.registration_errors(self.root)
        self.assertEqual(len(errors), 2)
        self.assertIn("second/specs/bar/spec.md", errors[0])
        self.assertIn("second/specs/foo/spec.md", errors[1])

    def test_allows_sync_targets_and_ignores_archive_and_untracked_accepted_specs(self):
        self.add_spec("openspec/specs/foo/spec.md", registered=True)
        self.add_spec("openspec/specs/bar/spec.md")
        self.add_spec("openspec/changes/archive/2026-01-01-first/specs/foo/spec.md")
        self.add_spec("openspec/changes/archive/specs/foo/spec.md")
        self.assertEqual(check.registration_errors(self.root), [])

    def test_deferral_is_exact_and_expires_on_registration(self):
        path = "openspec/changes/first/specs/foo/spec.md"
        self.add_spec(path)
        with patch.object(check, "DEFERRED", {path}):
            self.assertEqual(check.registration_errors(self.root), [])
            self.add_spec("openspec/changes/second/specs/foo/spec.md")
            self.assertIn("second/specs/foo", check.registration_errors(self.root)[0])
            self.add_spec(path, registered=True)
            self.assertIn(
                f"Remove stale deferral: {path}", check.registration_errors(self.root)
            )
