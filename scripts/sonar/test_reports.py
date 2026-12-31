from xml.etree.ElementTree import ParseError

import pytest

import reports


#= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-coverage-reports
## CI SHALL verify that test coverage resolves to repository files and includes executed lines from the web workspace, shared comparison and isolated renderer before analysis.
def test_missing_empty_or_unmapped_reports(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    with pytest.raises(FileNotFoundError):
        reports.check()
    web = tmp_path / "frontend/coverage/lcov.info"
    python = tmp_path / "coverage/python.xml"
    for file in (web, python):
        file.parent.mkdir(parents=True)
        file.touch()
    with pytest.raises(ParseError):
        reports.check()
    python.write_text("<coverage/>")
    (tmp_path / "coverage/node.lcov").touch()
    (tmp_path / "coverage/artwork.xml").write_text("<coverage/>")
    with pytest.raises(ValueError, match="Missing executed lines"):
        reports.check()
    web.write_text("SF:src/missing.ts\nDA:1,1\nend_of_record\n")
    with pytest.raises(ValueError, match="Unresolved"):
        reports.check()


def test_unexecuted_lines_do_not_count(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    web = tmp_path / "input.ts"
    web.touch()
    report = tmp_path / "lcov.info"
    report.write_text("SF:input.ts\nDA:1,0\nend_of_record\n")
    assert not reports.lcov_hits(report)
    xml = tmp_path / "python.xml"
    xml.write_text('<coverage><class filename="missing.py"/></coverage>')
    with pytest.raises(ValueError, match="Unresolved"):
        reports.xml_hits(xml)


def test_reject_overlapping_sources_even_if_one_report_has_no_hits(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "shared.ts").touch()
    web = tmp_path / "frontend/coverage/lcov.info"
    web.parent.mkdir(parents=True)
    web.write_text("SF:shared.ts\nDA:1,0\nend_of_record\n")
    coverage = tmp_path / "coverage"
    coverage.mkdir()
    (coverage / "python.xml").write_text("<coverage/>")
    (coverage / "node.lcov").write_text("SF:shared.ts\nDA:1,2\nend_of_record\n")
    with pytest.raises(ValueError, match="Duplicate LCOV source: shared.ts"):
        reports.check()
    (coverage / "node.lcov").write_text("")
    (coverage / "artwork.xml").write_text('<coverage><file path="unknown.cpp"/></coverage>')
    with pytest.raises(ValueError, match="Unresolved coverage source: unknown.cpp"):
        reports.check()


def test_each_suite_must_have_executed_lines(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    native = "artwork/owlffer/renderer.cpp"
    for name in reports.WEB | reports.NODE | reports.PYTHON | {native}:
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("source\n")
    coverage = tmp_path / "coverage"
    coverage.mkdir()
    web = tmp_path / "frontend/coverage/lcov.info"
    web.parent.mkdir()

    def records(sources):
        return "".join(f"SF:{name}\nDA:1,1\nend_of_record\n" for name in sorted(sources))

    web.write_text(records(reports.WEB))
    (coverage / "node.lcov").write_text(records(reports.NODE))
    classes = "".join(
        f'<class filename="{name}"><lines><line number="1" hits="1"/></lines></class>'
        for name in sorted(reports.PYTHON)
    )
    (coverage / "python.xml").write_text(f"<coverage>{classes}</coverage>")
    artwork = coverage / "artwork.xml"
    artwork.write_text(
        f'<coverage><file path="{native}"><lineToCover lineNumber="1" covered="true"/></file></coverage>'
    )
    reports.check()
    artwork.write_text(artwork.read_text().replace("true", "false"))
    with pytest.raises(ValueError, match=native):
        reports.check()
