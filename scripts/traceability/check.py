"""Check active OpenSpec delta registration before Duvet checks citations."""

import sys
import tomllib
from pathlib import Path


# Only exact delta paths with a documented reason for deferring registration.
# Registered specifications always remain subject to the strict Duvet report.
DEFERRED: set[str] = set()


def registration_errors(root: Path) -> list[str]:
    changes = root / "openspec/changes"
    active = {
        spec.relative_to(root).as_posix()
        for spec in changes.glob("*/specs/*/spec.md")
        if spec.relative_to(changes).parts[0] != "archive"
    }
    with (root / ".duvet/config.toml").open("rb") as config:
        registered = {
            spec.get("source") for spec in tomllib.load(config).get("specification", [])
        }

    # Accepted specs can remain registered after sync and archive.
    missing = active - registered
    errors = [
        f"Missing [[specification]] in .duvet/config.toml: {spec}"
        for spec in sorted(missing - DEFERRED)
    ]
    errors.extend(
        f"Remove stale deferral: {spec}" for spec in sorted(DEFERRED - missing)
    )
    return errors


if __name__ == "__main__":
    problems = registration_errors(Path.cwd())
    if problems:
        sys.exit("\n".join(problems))
