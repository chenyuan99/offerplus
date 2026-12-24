#!/usr/bin/env python3
"""Keep the original CLI entry point for the macOS icon exporter."""
from pathlib import Path
from subprocess import run

if __name__ == "__main__":
    run(["bash", Path(__file__).with_suffix(".sh")], check=True)
