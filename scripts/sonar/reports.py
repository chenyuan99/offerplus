"""Check the actual inputs to SonarScanner from the repository root."""
from pathlib import Path
from xml.etree import ElementTree

WEB = {
    "frontend/src/services/rendercv.ts",
    "frontend/src/components/RenderCvEditor.tsx",
    "frontend/src/components/RenderCvExport.tsx",
    "supabase/functions/_shared/resume-diff.ts",
}
RENDERER = {"backend/rendercv/gateway.py", "backend/rendercv/job.py"}


def source(name):
    path = Path(name)
    if path.is_absolute() or not path.is_file() or not path.resolve().is_relative_to(Path.cwd()):
        raise ValueError(f"Unresolved coverage source: {name}")
    return name


def lcov_hits(path):
    files = set()
    for record in path.read_text().split("end_of_record"):
        if not record.strip():
            continue
        lines = record.splitlines()
        [name] = [line[3:] for line in lines if line.startswith("SF:")]
        source(name)
        if any(int(line.split(",")[1]) > 0 for line in lines if line.startswith("DA:")):
            files.add(name)
    return files


def xml_hits(path):
    files = set()
    for item in ElementTree.parse(path).iter("class"):
        name = source(item.attrib["filename"])
        if any(int(line.attrib["hits"]) > 0 for line in item.findall("lines/line")):
            files.add(name)
    return files


#= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-coverage-reports
## CI SHALL verify that test coverage resolves to repository files and includes executed lines from the web workspace, shared comparison and isolated renderer before analysis.
def check():
    web = lcov_hits(Path("frontend/coverage/lcov.info"))
    python = xml_hits(Path("coverage/python.xml"))
    missing = (WEB - web) | (RENDERER - python)
    if missing:
        raise ValueError(f"Missing executed lines: {sorted(missing)}")
    print(f"Verified coverage for {len(web)} web and {len(python)} Python files with hits.")


if __name__ == "__main__":
    check()
