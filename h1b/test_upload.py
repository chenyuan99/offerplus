"""Exercise both upload entry points with disposable files and an offline client."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace
from unittest.mock import Mock, call

import pytest

import setup_and_upload as setup

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = Path("data/output/sample.json")


@pytest.fixture
def offline(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("builtins.input", lambda *args: "")
    client = Mock()
    for name in ("dotenv", "pandas", "supabase"):
        monkeypatch.setitem(sys.modules, name, Mock())
    sys.modules["supabase"].create_client.return_value = client
    monkeypatch.setenv("VITE_SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("VITE_SUPABASE_ANON_KEY", "fixture")
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    SAMPLE.parent.mkdir(parents=True)
    return client


def script(path):
    spec = importlib.util.spec_from_file_location("offline_script", ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize("path", ["h1b/simple_upload.py", "supabase/scripts/upload_to_supabase.py"])
def test_duplicate_batch_recovers_distinct_rows_and_respects_postal_codes(offline, path, capsys):
    upload = script(path)
    SAMPLE.write_text(json.dumps([
        {"CASE_NUMBER": "A", "EMPLOYER_POSTAL_CODE": "01234", "WAGE_RATE_OF_PAY_FROM": "90000"},
        {"CASE_NUMBER": "B", "WORKSITE_POSTAL_CODE": 12345}, None,
    ]))
    table = offline.table.return_value
    table.insert.return_value.execute.side_effect = [
        ValueError("duplicate key"), ValueError("duplicate key"), SimpleNamespace(data=[{"id": 1}]),
    ]
    upload.main()
    output = capsys.readouterr().out
    assert "Successfully uploaded: 1" in output
    assert table.insert.call_count == 3
    batch = table.insert.call_args_list[0].args[0]
    assert batch[0]["employer_postal_code"] == "01234"
    assert batch[0]["wage_rate_of_pay_from"] == 90000
    assert batch[1]["worksite_postal_code"] == "12345"
    assert table.insert.call_args_list[1:] == [call(row) for row in batch]


@pytest.mark.parametrize("path", ["h1b/simple_upload.py", "supabase/scripts/upload_to_supabase.py"])
def test_never_writes_with_missing_settings_table_or_input(offline, path, monkeypatch):
    upload = script(path)
    upload.main()
    SAMPLE.write_text("invalid json")
    upload.main()
    table = offline.table.return_value
    table.select.return_value.limit.return_value.execute.side_effect = RuntimeError("missing")
    SAMPLE.write_text('[{"CASE_NUMBER": "A"}]')
    upload.main()
    monkeypatch.delenv("VITE_SUPABASE_URL")
    with pytest.raises(ValueError, match="Missing"):
        upload.get_supabase_client()
    table.insert.assert_not_called()


def test_verification_redacts_samples_and_aggregates_unknown_status(offline, capsys):
    upload = script("supabase/scripts/upload_to_supabase.py")
    record = upload.convert_record_for_db({
        "CASE_NUMBER": "hidden-id", "EMPLOYER_NAME": "hidden-name", "CASE_STATUS": "CERTIFIED",
        "PREVAILING_WAGE": "invalid", "RECEIVED_DATE": "2025-01-01", "JOB_TITLE": " ",
    })
    assert record["prevailing_wage"] is None
    assert record["job_title"] is None
    assert record["received_date"] == "2025-01-01"
    select = offline.table.return_value.select.return_value
    select.execute.side_effect = [SimpleNamespace(count=2), SimpleNamespace(data=[record, {}]),
                                  RuntimeError("offline")]
    select.limit.return_value.execute.return_value.data = [record]
    assert upload.verify_upload(offline)
    output = capsys.readouterr().out
    assert "hidden-" not in output
    assert "Unknown: 1" in output
    assert "CERTIFIED: 1" in output
    assert not upload.verify_upload(offline)


def test_failed_batch_does_not_retry_non_duplicate_errors(offline):
    upload = script("supabase/scripts/upload_to_supabase.py")
    SAMPLE.write_text('[{}, {}]')
    insert = offline.table.return_value.insert
    insert.return_value.execute.side_effect = [RuntimeError("offline"), SimpleNamespace(data=[])]
    assert not upload.upload_h1b_data(offline, SAMPLE, batch_size=1)
    assert insert.call_count == 2


def test_configuration_only_updates_placeholders_after_settings_available(offline, monkeypatch):
    viewer = script("h1b/configure_viewer.py")
    html = Path("h1b-data-viewer.html")
    html.write_text("url: 'YOUR_SUPABASE_URL', anonKey: 'YOUR_SUPABASE_ANON_KEY'")
    monkeypatch.delenv("VITE_SUPABASE_ANON_KEY")
    viewer.main()
    assert "YOUR_SUPABASE_URL" in html.read_text()
    monkeypatch.setenv("VITE_SUPABASE_ANON_KEY", "sample")
    viewer.main()
    assert html.read_text() == "url: 'https://example.invalid', anonKey: 'sample'"
    assert not viewer.update_html_config("missing", "url", "key")


def test_setup_requires_inputs_and_reports_failed_upload(tmp_path, monkeypatch):
    work = tmp_path / "project" / "h1b"
    work.mkdir(parents=True)
    monkeypatch.chdir(work)
    run = Mock()
    monkeypatch.setattr(subprocess, "check_call", run)
    for missing in (Path("parser.py"), Path("../.env"), SAMPLE):
        with pytest.raises(SystemExit, match="1"):
            setup.main()
        missing.parent.mkdir(parents=True, exist_ok=True)
        missing.touch()
    run.reset_mock()
    setup.main()
    assert run.call_args_list == [
        call([sys.executable, "-m", "pip", "install", "-r", "requirements.txt"]),
        call([sys.executable, "../supabase/scripts/upload_to_supabase.py"]),
    ]
    error = subprocess.CalledProcessError(1, "fixture")
    run.side_effect = [error, None, error]
    for _ in range(2):
        with pytest.raises(SystemExit, match="1"):
            setup.main()


def test_parser_resolves_employer_aliases_before_exporting_records(offline):
    mapping = {"ATLAS CORPORATION": "Atlas"}
    Path("data/company.json").write_text(json.dumps(mapping))
    pandas = sys.modules["pandas"]
    frame = Mock()
    names = Mock()
    frame.__getitem__ = Mock(return_value=names)
    frame.__setitem__ = Mock()
    pandas.read_excel.return_value = frame
    script("h1b/parser.py")
    pandas.read_excel.assert_called_once_with("data/raw/LCA_Disclosure_Data_FY2025_Q3.xlsx")
    frame.__getitem__.assert_called_once_with("EMPLOYER_NAME")
    names.replace.assert_called_once_with(mapping)
    frame.__setitem__.assert_called_once_with("EMPLOYER_NAME", names.replace.return_value)
    frame.to_json.assert_called_once_with("data/output/LCA_Disclosure_Data_FY2025_Q3.json",
                                          orient="records", date_format="iso", indent=4)
