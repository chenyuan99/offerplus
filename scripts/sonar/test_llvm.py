import pytest

from llvm import convert


def test_staged_and_local_coverage_merge_by_path_line_and_branch(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    source = tmp_path / "mobile" / "Listing.swift"
    source.parent.mkdir()
    source.write_text("if available { save() }\n")
    records = [
        "SF:/runner/package/mobile/Listing.swift", "DA:1,0", "BRDA:1,0,0,-", "BRDA:1,0,1,2",
        "end_of_record", f"SF:{source}", "DA:1,2", "BRDA:1,0,0,1", "BRDA:1,0,1,0",
    ]
    result = convert(records, "mobile")
    assert [file.get("path") for file in result] == ["mobile/Listing.swift"]
    assert [line.attrib for line in result[0]] == [
        dict(lineNumber="1", covered="true", branchesToCover="2", coveredBranches="2")
    ]
    for bad in [["SF:mobile/missing.swift"], ["DA:2,1"], ["BRDA:3,0,0,1"], ["end_of_record", "DA:1,1"]]:
        with pytest.raises(ValueError):
            convert(records + bad, "mobile")
    with pytest.raises(ValueError):
        convert([f"SF:{source}", "DA:1,0"], "mobile")
