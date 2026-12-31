"""Verify native Cairo output and collect coverage in the Sonar test job."""
import hashlib
import os
from pathlib import Path
import subprocess

import pytest


@pytest.fixture(scope="module")
def renderer(tmp_path_factory):
    directory = tmp_path_factory.mktemp("owlffer")
    binary = directory / "renderer"
    source = Path(__file__).with_name("renderer.cpp").resolve()
    flags = subprocess.check_output(["pkg-config", "--cflags", "--libs", "cairo"], text=True)
    subprocess.run(["clang++", "-std=c++17", "-fprofile-instr-generate", "-fcoverage-mapping",
                    str(source), *flags.split(), "-o", str(binary)], check=True)
    yield binary
    profile = directory / "artwork.profdata"
    subprocess.run(["llvm-profdata", "merge", "-sparse", *directory.glob("*.profraw"),
                    "-o", profile], check=True)
    coverage = subprocess.check_output(["llvm-cov", "export", binary, "-format=lcov",
                                        f"-instr-profile={profile}", source])
    Path("coverage").mkdir(exist_ok=True)
    Path("coverage/artwork.lcov").write_bytes(coverage)


def test_all_poses_animate_and_preview_uses_wide_frames(renderer):
    stills = set()
    for pose in range(7, 13):
        width = 768 if pose == 12 else 512
        env = dict(os.environ, LLVM_PROFILE_FILE=str(renderer.parent / f"{pose}.profraw"))
        with subprocess.Popen([renderer, str(pose)], env=env, stdout=subprocess.PIPE) as proc:
            frames = set()
            for frame in range(80):
                data = proc.stdout.read(width * 512 * 4)
                assert len(data) == width * 512 * 4
                digest = hashlib.sha256(data).digest()
                frames.add(digest)
                if frame == 0:
                    stills.add(digest)
            assert proc.stdout.read() == b""
            assert proc.wait() == 0
            assert len(frames) >= 20
    assert len(stills) == 6


def test_unknown_pose_fails_before_writing_frames(renderer):
    env = dict(os.environ, LLVM_PROFILE_FILE=str(renderer.parent / "invalid.profraw"))
    result = subprocess.run([renderer, "13"], env=env, capture_output=True)
    assert result.returncode != 0
    assert not result.stdout
    assert b"Expected H7" in result.stderr
