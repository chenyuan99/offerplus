"""Offline Gmail metadata fixtures. Never authorize or contact a mailbox."""
import json
import sys
from unittest.mock import Mock

import pytest

import update_application_status as status


def message(subject, day, sender="Hiring <jobs@atlas.invalid>", snippet=""):
    headers = {"SUBJECT": subject, "From": sender, "Date": f"{day} Jan 2025 22:00:00 -0500"}
    return {"payload": {"headers": [{"name": k, "value": v} for k, v in headers.items()]},
            "snippet": snippet, "id": str(day)}


def test_sync_paginates_skips_failed_thread_and_keeps_strongest_signal(tmp_path, monkeypatch, capsys):
    api = Mock()
    threads = api.users.return_value.threads.return_value
    threads.list.return_value.execute.return_value = {"threads": [{"id": "missing"}]}
    page = Mock()
    page.execute.return_value = {"threads": [{"id": "real"}]}
    threads.list_next.side_effect = [page, None]
    threads.get.return_value.execute.side_effect = [TimeoutError(), {"messages": [
        message("Atlas Interview scheduled", 4),
        message("Thank you for applying to Atlas", 1),
        message("Atlas Interview", 3, snippet="We are pleased to offer you this position"),
        message("Thank you for applying to Atlas", 2, "Board <info@glassdoor.com>"),
        message("Newsletter", 5),
        message("Application received for the Analyst role", 2, "hiring@microsoft.invalid"),
    ]}]
    output = tmp_path / "out" / "summary.json"
    monkeypatch.setattr(status, "get_gmail_service", lambda: api)
    monkeypatch.setattr(status, "OUTPUT_PATH", tmp_path / "default.json")
    monkeypatch.setattr(sys, "argv", ["sync", "--days", "14", "--output", str(output)])
    status.main()
    assert "could not fetch thread missing" in capsys.readouterr().err
    assert threads.list.call_args.kwargs["q"].startswith("newer_than:14d ")
    assert threads.list.call_args.kwargs["maxResults"] == 50
    threads.get.assert_called_with(userId="me", threadId="real", format="metadata",
                                   metadataHeaders=["Subject", "From", "To", "Date"])
    data = json.loads(output.read_text())
    assert data["summary"] == {"offer": 1, "applied": 1}
    first, second = data["applications"]
    assert first["company"] == "Atlas"
    assert first["status"] == "offer"
    assert first["applied_date"] == "2025-01-02T03:00:00Z"
    assert first["last_update"] == "2025-01-05T03:00:00Z"
    assert len(first["emails"]) == 3
    assert (second["company"], second["role"]) == ("Microsoft", "Analyst")


@pytest.mark.parametrize("name", ["../outside.json", "not-json.txt"])
def test_output_must_be_local_json_before_authentication(tmp_path, monkeypatch, name):
    auth = Mock()
    monkeypatch.setattr(status, "get_gmail_service", auth)
    monkeypatch.setattr(status, "OUTPUT_PATH", tmp_path / "default.json")
    monkeypatch.setattr(sys, "argv", ["sync", "--output", str(tmp_path / name)])
    with pytest.raises(SystemExit, match="2"):
        status.main()
    auth.assert_not_called()


def test_missing_headers_and_unrecognized_dates_do_not_drop_rejections():
    api = Mock()
    api.users.return_value.threads.return_value.get.return_value.execute.return_value = {
        "messages": [{"snippet": "Unfortunately we are not moving forward"}],
    }
    result = status.process_threads(api, [{"id": "one"}])
    assert result["Unknown | Software Engineer"]["status"] == "rejected"
    assert status.parse_date("pending") == "pending"
    assert status.classify_email("Invitation to interview", "") == "interviewing"
    assert status.extract_company_from_subject("application to " + "a" * 60) is None
