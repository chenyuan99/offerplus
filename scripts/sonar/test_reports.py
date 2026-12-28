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
