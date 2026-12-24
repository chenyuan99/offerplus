#!/bin/bash
# Export the full-bleed Owl’ffer artwork using the macOS image tools.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SRC="$SCRIPT_DIR/logo-source.png"
OUT="$SCRIPT_DIR/../OffersPlus/Assets.xcassets/AppIcon.appiconset"

read -r width height alpha < <(
  sips -g pixelWidth -g pixelHeight -g hasAlpha "$SRC" |
    awk '/pixelWidth:/ {w=$2} /pixelHeight:/ {h=$2} /hasAlpha:/ {print w, h, $2}'
)
if [[ "$width" != "$height" || "$width" -lt 1024 || "$alpha" != no ]]; then
  echo "Use a square PNG at least 1024 pixels wide without an alpha channel." >&2
  exit 1
fi

for size in 20 29 40 58 60 76 80 87 120 152 167 180 1024; do
  sips --resampleWidth "$size" "$SRC" --out "$OUT/AppIcon-${size}.png" >/dev/null
done

echo "Done. Icons written to $OUT"
