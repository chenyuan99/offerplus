"""Encode a stream of Cairo frames with one palette per pose to avoid flicker."""

from pathlib import Path
import sys

from PIL import Image

NAMES = ("H7-searching", "H8-waiting", "H9-mail", "H10-encouragement", "H11-accepted")
FPS = 25
FRAMES = 80
PREVIEW_ID = 12


def read_frames(stream, width):
    height = 512
    pixel_order = "BGRX" if sys.byteorder == "little" else "XRGB"
    for _ in range(FRAMES):
        data = stream.read(width * height * 4)
        yield Image.frombytes("RGB", (width, height), data, "raw", pixel_order)
    if stream.read(1):
        raise ValueError("Unexpected pixels after the last frame")


def encode(frames, path):
    palette = frames[0].quantize(colors=256, method=Image.Quantize.MEDIANCUT)
    converted = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    converted[0].save(
        path, save_all=True, append_images=converted[1:], optimize=False,
        loop=0, duration=1000 // FPS, disposal=1,
    )


def export(pose, directory):
    if pose not in range(7, PREVIEW_ID + 1):
        raise ValueError("Expected H7–H11 or the combined preview")
    directory.mkdir(parents=True, exist_ok=True)
    if pose == PREVIEW_ID:
        encode(list(read_frames(sys.stdin.buffer, 768)), directory / "Owlffer-preview.gif")
        return

    for child in ("128", "512", "stills"):
        (directory / child).mkdir(exist_ok=True)
    name = NAMES[pose - 7]
    frames = list(read_frames(sys.stdin.buffer, 512))
    frames[0].save(directory / "stills" / f"{name}.png")
    encode(frames, directory / "512" / f"{name}.gif")
    small = [f.resize((128, 128), Image.Resampling.LANCZOS) for f in frames]
    encode(small, directory / "128" / f"{name}.gif")


if __name__ == "__main__":
    export(int(sys.argv[1]), Path(sys.argv[2]))
