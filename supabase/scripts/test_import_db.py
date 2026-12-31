"""Test SQL dump handling without loading a database driver or connecting."""
from pathlib import Path
import runpy
import sys
from unittest.mock import Mock, call

import pytest


def test_import_continues_after_duplicate_and_reports_unexpected_errors(tmp_path, monkeypatch, capsys):
    driver = Mock(Error=ValueError)
    monkeypatch.setitem(sys.modules, "psycopg2", driver)
    import_dump = runpy.run_path(str(Path(__file__).with_name("import_db.py")))["import_sql_dump"]
    connection = driver.connect.return_value
    cursor = connection.cursor.return_value
    cursor.execute.side_effect = [ValueError("already exists"), ValueError("unavailable"), None, None]
    cursor.fetchone.return_value = (1,)
    dump = tmp_path / "sample.sql"
    dump.write_text("\\set flag 1\n-- Schema: fixture\nSELECT 1; SELECT 2; SELECT 3;")
    import_dump(dump)
    assert cursor.execute.call_args_list[:3] == [call("SELECT 1"), call("SELECT 2"), call("SELECT 3")]
    output = capsys.readouterr().out
    assert "already exists" not in output
    assert "Error at statement 2: unavailable" in output
    assert "Successful: 1" in output
    assert "Skipped/Failed: 2" in output
    cursor.close.assert_called_once()
    connection.close.assert_called_once()
    with pytest.raises(SystemExit, match="1"):
        import_dump(tmp_path / "missing")
    driver.connect.assert_called_once()


def test_profile_setup_enables_owner_policies_and_reports_incomplete_install(monkeypatch, capsys):
    driver = Mock(Error=ValueError)
    monkeypatch.setitem(sys.modules, "psycopg2", driver)
    create = runpy.run_path(str(Path(__file__).with_name("create_profiles_table.py")))["create_profiles_table"]
    conn = driver.connect.return_value
    cursor = conn.cursor.return_value
    cursor.execute.side_effect = [None, ValueError("denied")]
    with pytest.raises(SystemExit, match="1"):
        create()
    output = capsys.readouterr().out
    assert "denied" in output
    assert "setup complete" not in output
    assert cursor.execute.call_count == 2
    cursor.reset_mock(side_effect=True)
    create()
    statements = [" ".join(args.args[0].split()) for args in cursor.execute.call_args_list]
    assert "REFERENCES auth.users(id) ON DELETE CASCADE" in statements[0]
    assert statements[1] == "ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;"
    assert len(statements) == 5
    for statement, action in zip(statements[2:], ["SELECT USING", "UPDATE USING", "INSERT WITH CHECK"]):
        assert statement.endswith(f"FOR {action} (auth.uid() = id);")
    assert conn.autocommit is True
    cursor.close.assert_called_once()
    conn.close.assert_called_once()
