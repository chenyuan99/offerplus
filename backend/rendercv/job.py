"""Single-use offline job. Exit codes carry diagnostics without document values."""
import re
import shutil
import subprocess
import sys
from io import StringIO
from pathlib import Path

from ruamel.yaml import YAML, YAMLError
from ruamel.yaml.events import CollectionEndEvent, CollectionStartEvent

THEMES = {"classic", "ember", "engineeringclassic", "engineeringresumes",
          "harvard", "ink", "moderncv", "opal", "sb2nov"}
UNSAFE = re.compile(
    r"#(?![0-9a-f]{6,8}$)(?=[^\s.,;:!?]|[\s]*[({\[])|!\[|"
    r"(?:javascript|vbscript|data|file)\s*:|@preview/|"
    r"\b(?:read|image|include|import|eval|plugin|sys\.inputs)\s*\(",
    re.I,
)


def check_events(source):
    depth = 0
    for count, event in enumerate(YAML(typ="safe", pure=True).parse(source)):
        depth += isinstance(event, CollectionStartEvent) - isinstance(event, CollectionEndEvent)
        if count > 5000 or depth > 24:
            sys.exit(21)
        if getattr(event, "anchor", None) or getattr(event, "tag", None):
            sys.exit(22)
        value = getattr(event, "value", "")
        if value == "<<" or UNSAFE.search(value):
            sys.exit(22)


FORMATS = ("typst", "pdf", "markdown", "html", "png")
PATHS = {"output_folder"} | {fmt + "_path" for fmt in FORMATS}
SWITCHES = {"dont_generate_" + fmt for fmt in FORMATS}


def check_command(command):
    if not isinstance(command, dict):
        sys.exit(23)
    for key, value in command.items():
        if key in ("design", "locale"):
            if value is not None:
                sys.exit(24)
        elif key in PATHS:
            if not isinstance(value, str):
                sys.exit(23)
        elif key not in SWITCHES or not isinstance(value, bool):
            sys.exit(23)


def validate(source):
    check_events(source)
    # Match the CLI's round-trip scanner after ruling out tags and aliases.
    parser = YAML(typ="rt")
    parser.preserve_quotes = True
    doc = parser.load(source)
    if not isinstance(doc, dict) or not isinstance(doc.get("cv"), dict):
        sys.exit(23)
    settings, design = doc.get("settings") or {}, doc.get("design") or {}
    if not isinstance(settings, dict) or not isinstance(design, dict):
        sys.exit(23)
    if doc["cv"].get("photo") is not None:
        sys.exit(24)
    if design.get("theme", "classic") not in THEMES:
        sys.exit(24)
    if "render_command" not in settings:
        return source

    # Never resolve user paths. Only the ephemeral CLI copy loses the command.
    check_command(settings.pop("render_command"))
    output = StringIO()
    parser.dump(doc, output)
    return output.getvalue()


def main():
    source = sys.stdin.buffer.read(65537)
    if len(source) > 65536:
        sys.exit(21)
    try:
        sanitized = validate(source.decode("utf-8-sig"))
    except (YAMLError, ValueError, TypeError, OverflowError, RecursionError):
        sys.exit(22)
    cache = Path("cache/rendercv")
    cache.mkdir(parents=True)
    (cache / "version_check.json").write_text('{"last_check":4102444800,"latest_version":"2.8"}')
    shutil.copytree("/app/icons", "cache/typst/packages/preview/fontawesome/0.6.0")
    Path("input.yaml").write_text(sanitized, encoding="utf-8")
    result = subprocess.run(
        ["rendercv", "render", "input.yaml", "--pdf-path", "resume.pdf",
         "--typst-path", "resume.typ", "--dont-generate-markdown",
         "--dont-generate-html", "--dont-generate-png"],
        timeout=18, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False,
    )
    pdf = Path("resume.pdf")
    if result.returncode or not pdf.is_file():
        sys.exit(23)
    if pdf.stat().st_size > 5 * 1024 * 1024:
        sys.exit(21)
    sys.stdout.buffer.write(pdf.read_bytes())


if __name__ == "__main__":
    main()
