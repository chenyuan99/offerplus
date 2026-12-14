"""Decode every exported frame and verify its size, duration and motion."""

import hashlib
import sys
from pathlib import Path

from PIL import Image, ImageSequence

NAMES = ("H7-searching", "H8-waiting", "H9-mail", "H10-encouragement", "H11-accepted")


def check_animation(path, size):
    duration = 0
    frames = set()
    with Image.open(path) as image:
        if image.format != "GIF" or image.size != size or image.info.get("loop") != 0:
            raise ValueError(f"Unexpected GIF layout or loop setting in {path.name}")
        for frame in ImageSequence.Iterator(image):
            delay = frame.info.get("duration", 0)
            if delay <= 0 or delay % 40:
                raise ValueError(f"Unexpected frame delay in {path.name}")
            duration += delay
            frames.add(hashlib.sha256(frame.convert("RGB").tobytes()).digest())
    if duration != 3200 or len(frames) < 20:
        raise ValueError(f"Incorrect duration or insufficient motion in {path.name}")


#= openspec/changes/add-owlffer-artwork/specs/mascot-exports/spec.md#requirement-motion-pack
## The exporter SHALL generate five 3.2 second animations at 128 and 512 pixels, representative stills and a combined preview.
def verify(directory):
    stills = set()
    for name in NAMES:
        for width in (128, 512):
            check_animation(directory / str(width) / f"{name}.gif", (width, width))
        with Image.open(directory / "stills" / f"{name}.png") as image:
            if image.format != "PNG" or image.size != (512, 512):
                raise ValueError(f"Invalid still for {name}")
            stills.add(hashlib.sha256(image.convert("RGB").tobytes()).digest())
    if len(stills) != len(NAMES):
        raise ValueError("Duplicate stills")
    check_animation(directory / "Owlffer-preview.gif", (768, 512))
    print("Verified ten GIFs, five stills and a 3.2 second preview.")


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
