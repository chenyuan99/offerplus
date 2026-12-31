"""Merge repeated LLVM source records (e.g. Listing in two Swift executables)."""
from collections import defaultdict
from pathlib import Path
import sys
from xml.etree import ElementTree as ET


def source_file(value, root):
    # Tracker sources are staged under a mobile/ tree inside RUNNER_TEMP.
    path = Path(value)
    prefix = path.parts.index(root)
    file = Path(*path.parts[prefix:])
    if ".." in file.parts or not file.is_file() or not file.resolve().is_relative_to(Path(root).resolve()):
        raise ValueError(f"Unmapped LLVM source: {path}")
    return file.as_posix(), len(file.read_bytes().splitlines())


def parse_line_record(value, name, limit):
    number, *fields = value.split(",")
    number = int(number)
    if not name or not 1 <= number <= limit:
        raise ValueError(f"Invalid line for {name}: {number}")
    return number, fields


def collect(records, root):
    lines = defaultdict(dict)
    branches = defaultdict(dict)
    name, limit = None, 0
    for record in records:
        kind, _, value = record.strip().partition(":")
        if kind == "SF":
            name, limit = source_file(value, root)
        elif kind == "end_of_record":
            name, limit = None, 0
        elif kind in ("DA", "BRDA"):
            number, fields = parse_line_record(value, name, limit)
            if kind == "DA":
                lines[name][number] = lines[name].get(number, False) or int(fields[0]) > 0
            else:
                block, branch, hits = fields
                outcomes = branches[name, number]
                key = (block, branch)
                outcomes[key] = outcomes.get(key, False) or (hits != "-" and int(hits) > 0)
    return lines, branches


def convert(records, root):
    lines, branches = collect(records, root)
    result = ET.Element("coverage", version="1")
    for name, entries in sorted(lines.items()):
        source = ET.SubElement(result, "file", path=name)
        for number, hit in sorted(entries.items()):
            line = ET.SubElement(source, "lineToCover", lineNumber=str(number), covered=str(hit).lower())
            outcomes = branches.pop((name, number), {})
            if outcomes:
                line.set("branchesToCover", str(len(outcomes)))
                line.set("coveredBranches", str(sum(outcomes.values())))
    if branches or not any(any(entries.values()) for entries in lines.values()):
        raise ValueError("Unmapped branches or empty LLVM coverage")
    return result


if __name__ == "__main__":
    report = convert(sys.stdin, sys.argv[1])
    ET.indent(report)
    ET.ElementTree(report).write(sys.stdout, encoding="unicode")
