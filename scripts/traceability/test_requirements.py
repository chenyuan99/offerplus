"""Integration tests with the project generator, pinned checker and real CLIs."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

import requirements


ACTIVE = "openspec/changes/trim/specs/text/spec.md"
ACCEPTED = "openspec/specs/labels/spec.md"
CHECKER = str(Path(requirements.__file__).resolve())
GENERATOR = str(Path(CHECKER).with_name("check.py"))
BASELINE = ".duvet/requirements.jsonl"
REPORT = ["duvet", "report", "--ci", "--require-citations", "--require-tests"]
VALIDATE = ["openspec", "validate", "--all", "--strict"]
TRIM = "Text MUST lose surrounding spaces."
LABEL = "The optional label SHALL default to blank."


class ExtractionTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.write(".duvet/base.toml", 'sources = ["app.py"]\ntests = ["test_app.py"]')
        self.write(".duvet/features/labels.toml", f'accepted = ["{ACCEPTED}"]')
        self.write("openspec/config.yaml", "schema: spec-driven")
        records = [
            [ACTIVE + "#requirement-trim", "Requirement: Trim", "MUST", TRIM],
            [ACCEPTED + "#requirement-label", "Requirement: Label", "MUST", LABEL],
        ]
        self.write(BASELINE, "\n".join(map(json.dumps, records)))
        self.fixture(TRIM)
        self.command([sys.executable, "-I", GENERATOR, "--generate"])

    def write(self, path, text):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text + "\n", encoding="utf-8")

    def fixture(self, trim):
        self.write(
            ACTIVE,
            f"## ADDED Requirements\n\n### Requirement: Trim\n\n{trim}\n\n"
            "#### Scenario: Spaces\n- **WHEN** input is padded\n- **THEN** padding is gone",
        )
        self.write(
            ACCEPTED,
            "# Labels\n\n## Purpose\n\nProvide a default label for text without a caption.\n\n"
            f"## Requirements\n\n### Requirement: Label\n\n{LABEL}\n\n"
            "#### Scenario: Default\n- **WHEN** no label is given\n- **THEN** it is blank",
        )
        trim_ref = f"#= {ACTIVE}#requirement-trim\n## {trim}\n"
        label_ref = f"#= {ACCEPTED}#requirement-label\n## {LABEL}\n"
        self.write(
            "app.py",
            trim_ref
            + "def trim(text): return text.strip()\n\n"
            + label_ref
            + "label = ''",
        )
        self.write(
            "test_app.py",
            "import app\n\n"
            + trim_ref
            + "assert app.trim(' a ') == 'a'\n\n"
            + label_ref
            + "assert app.label == ''",
        )

    def command(self, args, expected=0):
        result = subprocess.run(
            args, cwd=self.root, capture_output=True, text=True, check=False
        )
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        return result.stderr

    def audit(self, expected=0):
        return self.command([sys.executable, "-I", CHECKER], expected)

    #= openspec/changes/verify-requirement-extraction/specs/requirement-extraction/spec.md#requirement-reviewed-obligations
    ## The extraction check SHALL reject missing mandatory bodies and differences between fresh registered obligations and the reviewed inventory.
    def test_lowercase_with_matching_references(self):
        self.command(VALIDATE)
        self.command([sys.executable, "-B", "test_app.py"])
        self.command(REPORT)
        self.assertIn("warning:", self.audit())
        self.fixture(TRIM.replace("MUST", "must"))
        self.assertTrue(
            list((self.root / ".duvet/requirements").rglob("requirement-trim.toml"))
        )
        errors = self.audit(1)
        self.assertIn("body needs uppercase", errors)
        self.assertIn("lost or changed", errors)
        (self.root / ".duvet/requirements").rename(self.root / "stale")
        self.assertIn("should contain SHALL or MUST", self.command(VALIDATE, 1))
        self.command(REPORT)
        self.assertIn("expected one extracted section, got 0", self.audit(1))

    def test_replacement_at_equal_count(self):
        original = (self.root / BASELINE).read_bytes()
        self.fixture("Text MUST lose leading and trailing spaces.")
        self.command(VALIDATE)
        self.command(REPORT)
        errors = self.audit(1)
        self.assertIn("lost or changed", errors)
        self.assertIn(TRIM, errors)
        self.assertIn("new or changed", errors)
        self.assertIn("matched Duvet quotes: 2", errors)
        self.assertEqual(original, (self.root / BASELINE).read_bytes())

    def test_extraction_does_not_replace_test_coverage(self):
        self.write("test_app.py", "")
        self.audit()
        self.command(REPORT, 1)

    def test_rejects_modified_cache(self):
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            requirements.verified_checker(self.root / "app.py")
