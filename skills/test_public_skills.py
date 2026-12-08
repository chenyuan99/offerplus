"""Offline checks of public skill packaging. No account, resume, or network needed."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
NAMES = (
    "offerplus-resume",
    "offerplus-application-tracker",
    "offerplus-gmail-sync",
)


class PublicSkillsTest(unittest.TestCase):
    def read(self, name):
        return (ROOT / name / "SKILL.md").read_text(encoding="utf-8")

    def test_metadata_and_index(self):
        index = (ROOT / "README.md").read_text(encoding="utf-8")
        for name in NAMES:
            with self.subTest(name=name):
                body = self.read(name)
                frontmatter = body.split("---", 2)
                self.assertEqual(frontmatter[0], "")
                self.assertEqual(len(frontmatter), 3)
                self.assertRegex(frontmatter[1], rf"(?m)^name: {name}$")
                self.assertRegex(frontmatter[1], r"(?m)^description: .+")
                self.assertEqual(
                    set(re.findall(r"(?m)^([a-z-]+):", frontmatter[1])),
                    {"name", "description"},
                )
                self.assertIn(f"({name}/SKILL.md)", index)
                self.assertLess(len(body.splitlines()), 500)
        legacy = (ROOT / "offerplus-gmail-sync.md").read_text(encoding="utf-8")
        self.assertIn("(offerplus-gmail-sync/SKILL.md)", legacy)

    #= openspec/changes/publish-agent-skills/specs/public-agent-skills/spec.md#requirement-private-configuration
    ## Public skills SHALL use caller-authorized connections and contain no personal resume data, private system dependencies, fixed deployment identifiers, or credentials.
    def test_no_private_configuration(self):
        prohibited = (
            r"/Users/[^/]+/",
            r"/home/[^/]+/",
            r"[A-Za-z]:\\\\Users\\\\",
            r"https://[a-z]{20}\.supabase\.co",
            r"[?&](?:token|access_token|api_key)=",
            r"\b(?:ghp_|ghs_|github_pat_|GHSAT|sk-proj-|op_)[A-Za-z0-9_-]{16,}",
            r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b",
        )
        for name in NAMES:
            with self.subTest(name=name):
                body = self.read(name)
                for pattern in prohibited:
                    self.assertIsNone(re.search(pattern, body, re.IGNORECASE))
                self.assertIn("authenticated", body.lower())
        for name in ("offerplus-application-tracker", "offerplus-gmail-sync"):
            self.assertIn("local", self.read(name).lower())
            self.assertRegex(self.read(name), r"(?i)never (?:ask|request).*token")

    #= openspec/changes/publish-agent-skills/specs/public-agent-skills/spec.md#requirement-resume-provenance
    ## The resume skill SHALL require evidence-backed tailoring and distinguish an exact submitted artifact from an extracted-text snapshot.
    def test_resume_provenance_instructions(self):
        resume = self.read("offerplus-resume")
        for phrase in ("Never invent", "explicit consent", "immutable text snapshot",
                       "exact sent file", "SHA-256", "not proof", "private storage"):
            self.assertIn(phrase, resume)

    #= openspec/changes/publish-agent-skills/specs/public-agent-skills/spec.md#requirement-verified-application-records
    ## The tracker and email skills SHALL require verified application identity and evidence before writing, and SHALL distinguish tracking from external submission.
    def test_tracker_reconciliation_instructions(self):
        tracker = self.read("offerplus-application-tracker")
        gmail = self.read("offerplus-gmail-sync")
        for phrase in ("Confirm exact identity", "proposed diff",
                       "immediately before submission", "Stop on blocked",
                       "separate user authorization"):
            self.assertIn(phrase, tracker)
        for phrase in ("Ask for review when multiple applications match",
                       "Do not downgrade", "proposed diff",
                       "never retry writes blindly", "not a job application"):
            self.assertIn(phrase, gmail)


if __name__ == "__main__":
    unittest.main()
