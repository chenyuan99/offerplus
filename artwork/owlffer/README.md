# Owl’ffer motion pack · H7–H11

Run the **Owlffer artwork** GitHub Actions workflow and download its **Owlffer-H7-H11** artifact. Open `Owlffer-preview.gif` to see the five animations together. The files in `128` and `512` are square GIFs. The `stills` folder contains matching PNGs for motion-free previews.

| ID | Expression | Motion |
| --- | --- | --- |
| H7 | Searching | A magnifying glass scans from side to side |
| H8 | Waiting | The owl watches an hourglass |
| H9 | Mail | An envelope leaves the owl’s wing |
| H10 | Encouragement | The owl nods and raises a wing |
| H11 | Accepted | A graduation cap flies up |

## Local export

Install a C++17 compiler, Cairo with development headers, pkg-config, Python 3 and Pillow. From the repository root, use a fresh output directory outside the checkout.

```bash
output="$(mktemp -d)"
bash artwork/owlffer/render.sh "$output"
verifier="$PWD/artwork/owlffer/verify.py"
(cd "$output" && python3 "$verifier")
printf 'Open %s/Owlffer-preview.gif\n' "$output"
```

Each animation loops for review. One cycle lasts 3.2 seconds at 25 frames per second. In the apps, use the local [React and SwiftUI views](../../docs/Owlffer.md) for one-shot playback and reduced-motion support. Keep generated media out of source control.
