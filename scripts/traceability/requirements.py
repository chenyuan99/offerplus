"""Run the pinned OpenSpec and Duvet checker against OfferPlus registration."""

import argparse
import hashlib
from pathlib import Path
import subprocess
import sys


REVISION = "8d91799584ea847c46107ff2f5a0abec659eb6f9"
SHA256 = "0df3a468f1e075312808f7dbf1f6ad50b5b7b804e840f4d2abb216cd4fff3bcf"
URL = (
    f"https://raw.githubusercontent.com/chenyuan99/openspec-duvet-skill/{REVISION}"
    "/skills/openspec-duvet/scripts/check_requirements.py"
)
CACHE = Path(__file__).resolve().parents[2] / ".duvet" / f"checker-{REVISION}.py"


def verified_checker(cache: Path) -> bytes:
    try:
        data = cache.read_bytes()
        downloaded = False
    except FileNotFoundError:
        data = subprocess.check_output(
            ["curl", "-q", "-fsS", "--retry", "3", "--max-time", "30", URL]
        )
        downloaded = True
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError(f"Checker digest mismatch. Inspect {cache} and {URL}")
    if downloaded:
        with cache.open("xb") as output:
            output.write(data)
    return data


#= openspec/changes/verify-requirement-extraction/specs/requirement-extraction/spec.md#requirement-reviewed-obligations
## The extraction check SHALL reject missing mandatory bodies and differences between fresh registered obligations and the reviewed inventory.
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--print-inventory", action="store_true", help="Print a candidate for review"
    )
    args = parser.parse_args()
    options = (
        ["--print-inventory"]
        if args.print_inventory
        else ["--baseline", ".duvet/requirements.jsonl"]
    )
    # Feed only the verified bytes to isolated Python, without reopening the cache.
    return subprocess.run(
        [sys.executable, "-I", "-", *options],
        input=verified_checker(CACHE),
        check=False,
    ).returncode


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"requirements: error: {error}", file=sys.stderr)
        sys.exit(2)
