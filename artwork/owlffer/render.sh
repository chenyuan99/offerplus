#!/usr/bin/env bash
# Usage: bash artwork/owlffer/render.sh /path/to/output
# Dependencies: C++17, pkg-config, Cairo, Python 3 and Pillow.
set -euo pipefail
: "${1:?Provide an output directory}"
source_dir=$(cd "$(dirname "$0")" && pwd)
build_dir=$(mktemp -d)
trap 'rm -rf "$build_dir"' EXIT
# shellcheck disable=SC2046
"${CXX:-c++}" -std=c++17 -O2 "$source_dir/renderer.cpp" $(pkg-config --cflags --libs cairo) -o "$build_dir/renderer"
python3 "$source_dir/render.py" "$build_dir/renderer" "$1"
