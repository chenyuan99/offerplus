"""Encode the Cairo frames with a single palette per pose to avoid flicker."""

from pathlib import Path
import subprocess
import sys

from PIL import Image

NAMES = ("H7-searching", "H8-waiting", "H9-mail", "H10-encouragement", "H11-accepted")
FPS = 25
FRAMES = 80
PREVIEW_ID = 12


def read_frames(renderer, pose):
    width = 768 if pose == PREVIEW_ID else 512
    height = 512
    pixel_order = "BGRX" if sys.byteorder == "little" else "XRGB"
    with subprocess.Popen([renderer, str(pose)], stdout=subprocess.PIPE) as child:
        for _ in range(FRAMES):
            data = child.stdout.read(width * height * 4)
            yield Image.frombytes("RGB", (width, height), data, "raw", pixel_order)
        if child.wait() != 0:
            raise RuntimeError(f"Could not draw pose {pose}")


def encode(frames, path):
    palette = frames[0].quantize(colors=256, method=Image.Quantize.MEDIANCUT)
    converted = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    converted[0].save(
        path, save_all=True, append_images=converted[1:], optimize=False,
        loop=0, duration=1000 // FPS, disposal=1,
    )


def export(renderer, directory):
    for child in ("128", "512", "stills"):
        (directory / child).mkdir(parents=True, exist_ok=True)
    for pose, name in enumerate(NAMES, start=7):
        frames = list(read_frames(renderer, pose))
        frames[0].save(directory / "stills" / f"{name}.png")
        encode(frames, directory / "512" / f"{name}.gif")
        encode([f.resize((128, 128), Image.Resampling.LANCZOS) for f in frames],
               directory / "128" / f"{name}.gif")
    encode(list(read_frames(renderer, PREVIEW_ID)), directory / "Owlffer-preview.gif")


if __name__ == "__main__":
    export(sys.argv[1], Path(sys.argv[2]))
