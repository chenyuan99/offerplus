import tomllib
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


class GeneratorTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.config = self.root / ".duvet/config.toml"
        self.write(".duvet/base.toml", 'sources = ["src/*.py"]')
        self.write("src/app.py")

    def write(self, path, content=""):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        return target

    def generate(self):
        check.generate(self.root)
        self.assertEqual(check.registration_errors(self.root), [])
        return tomllib.loads(self.config.read_text(encoding="utf-8"))

    #= openspec/changes/generate-duvet-config/specs/traceability-config/spec.md#requirement-independent-specification-registration
    ## The generator SHALL register active deltas and explicitly selected accepted specs once in stable path order, excluding archives.
    def test_parallel_changes_then_sync(self):
        first = "openspec/changes/first/specs/foo/spec.md"
        second = "openspec/changes/second/specs/foo/spec.md"
        accepted = "openspec/specs/foo/spec.md"
        self.write(second)
        old = self.write(first)
        self.write("openspec/changes/archive/specs/foo/spec.md")
        self.write("openspec/specs/other/spec.md")
        self.assertEqual(
            [s["source"] for s in self.generate()["specification"]], [first, second]
        )

        self.write(accepted)
        self.write(
            ".duvet/features/foo.toml", f'accepted = ["{accepted}", "{accepted}"]'
        )
        archive = self.root / "openspec/changes/archive/dated-first/specs/foo/spec.md"
        archive.parent.mkdir(parents=True)
        old.rename(archive)
        self.assertEqual(
            [s["source"] for s in self.generate()["specification"]], [second, accepted]
        )
        previous = self.config.read_bytes()
        self.generate()
        self.assertEqual(self.config.read_bytes(), previous)

    #= openspec/changes/generate-duvet-config/specs/traceability-config/spec.md#requirement-source-classification
    ## The generator SHALL emit each matched source once, giving tests precedence and preserving Python and SQL comment syntax.
    def test_overlapping_sources_and_features(self):
        self.write("src/test_app.py")
        self.write("db/query.sql")
        self.write(".duvet/features/app.toml", 'tests = ["src/test_app.py"]')
        self.write(
            ".duvet/features/query.toml", 'sources = ["db/*.sql", "src/test_app.py"]'
        )
        sql, app, test = self.generate()["source"]
        self.assertEqual(sql["pattern"], "db/query.sql")
        self.assertEqual(sql["comment-style"], {"meta": "--=", "content": "--#"})
        self.assertEqual(app["pattern"], "src/app.py")
        self.assertNotIn("type", app)
        self.assertEqual(test["pattern"], "src/test_app.py")
        self.assertEqual(test["type"], "test")
        self.assertEqual(test["comment-style"], {"meta": "#=", "content": "##"})

    def test_invalid_inputs_leave_last_config_intact(self):
        self.generate()
        previous = self.config.read_bytes()
        for invalid in (
            'accepted = ["openspec/specs/missing/spec.md"]',
            'tests = ["src/missing.py"]',
            'sources = ["../outside.py"]',
            'test = ["src/app.py"]',
            'sources = "src/*.py"',
            "invalid TOML",
        ):
            with self.subTest(invalid=invalid):
                self.write(".duvet/features/bad.toml", invalid)
                with self.assertRaises(ValueError):
                    check.generate(self.root)
                self.assertEqual(self.config.read_bytes(), previous)


class CheckerIntegrityTests(unittest.TestCase):
    def test_cache_only_contains_verified_bytes_and_tampering_blocks_execution(self):
        import hashlib
        import requirements

        data = b"sample checker"
        with TemporaryDirectory() as directory, \
                patch.object(requirements, "SHA256", hashlib.sha256(data).hexdigest()), \
                patch.object(requirements.subprocess, "check_output", side_effect=[b"untrusted", data]) as download:
            cache = Path(directory) / "checker.py"
            with self.assertRaisesRegex(ValueError, "digest mismatch"):
                requirements.verified_checker(cache)
            self.assertFalse(cache.exists())
            self.assertEqual(requirements.verified_checker(cache), data)
            self.assertEqual(cache.read_bytes(), data)
            self.assertEqual(requirements.verified_checker(cache), data)
            cache.write_bytes(b"modified")
            with self.assertRaisesRegex(ValueError, "digest mismatch"):
                requirements.verified_checker(cache)
            self.assertEqual(download.call_count, 2)

    def test_check_uses_isolated_python_and_propagates_failure_without_overwriting_baseline(self):
        import requirements

        for flags, expected in [([], ["--baseline", ".duvet/requirements.jsonl"]),
                                (["--print-inventory"], ["--print-inventory"])]:
            with self.subTest(flags=flags), \
                    patch.object(requirements.sys, "argv", ["requirements.py", *flags]), \
                    patch.object(requirements, "verified_checker", return_value=b"verified"), \
                    patch.object(requirements.subprocess, "run") as run:
                run.return_value.returncode = 1
                self.assertEqual(requirements.main(), 1)
                run.assert_called_once_with([requirements.sys.executable, "-I", "-", *expected],
                                            input=b"verified", check=False)
