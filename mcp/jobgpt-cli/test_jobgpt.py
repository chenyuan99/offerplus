from unittest.mock import MagicMock

import pytest
from typer.testing import CliRunner

import jobgpt


@pytest.fixture(autouse=True)
def client(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-value")
    factory = MagicMock()
    monkeypatch.setattr(jobgpt, "OpenAI", factory)
    return factory


@pytest.fixture
def generate(client):
    create = client.return_value.__enter__.return_value.chat.completions.create
    choice = MagicMock()
    choice.message.content = "Draft answer"
    create.return_value.choices = [choice]
    return create


@pytest.fixture(autouse=True)
def clipboard(monkeypatch):
    copy = MagicMock()
    monkeypatch.setattr(jobgpt.pyperclip, "copy", copy)
    return copy


def run(*args):
    return CliRunner().invoke(jobgpt.jobgpt_app, list(args))


#= openspec/changes/add-jobgpt-cli/specs/jobgpt-cli/spec.md#requirement-career-prompts
## The CLI SHALL support why-company with required background, behavioral with a STAR prompt and optional resume excerpt, and ask with a supplied question.
def test_background_required(client):
    assert run("why-company", "Atlas").exit_code != 0
    client.assert_not_called()


def test_company_prompt(generate):
    result = run("why-company", "Atlas", "--background", "Data engineer")
    assert result.exit_code == 0
    request = generate.call_args.kwargs
    assert request["model"] == jobgpt.DEFAULT_MODEL
    prompt = request["messages"][1]["content"]
    assert "Atlas" in prompt
    assert "Data engineer" in prompt


def test_behavioral_excerpt(generate, tmp_path):
    resume = tmp_path / "resume.txt"
    resume.write_text("é" * 2000 + "private tail", encoding="utf-8")
    result = run("behavioral", "Describe a challenge", "--resume", str(resume))
    assert result.exit_code == 0
    system, user = generate.call_args.kwargs["messages"]
    assert "STAR" in system["content"]
    assert "Describe a challenge" in user["content"]
    assert user["content"].endswith("é" * 2000)
    assert "private tail" not in user["content"]


def test_missing_resume_warns_and_continues(generate, tmp_path):
    result = run("behavioral", "Example?", "-r", str(tmp_path / "missing"))
    assert result.exit_code == 0
    assert "Continuing without it" in result.stderr
    assert generate.call_args.kwargs["messages"][1]["content"] == "Example?"


#= openspec/changes/add-jobgpt-cli/specs/jobgpt-cli/spec.md#requirement-generation-and-output
## The CLI SHALL require OPENAI_API_KEY, honor a model override, print a successful answer and copy it only on request.
def test_ask_with_model_override(generate, clipboard):
    question = "How can I negotiate remote work?"
    result = run("ask", question, "--model", "my-model")
    assert result.exit_code == 0
    assert result.stdout.strip() == "Draft answer"
    generate.assert_called_once()
    request = generate.call_args.kwargs
    assert request["model"] == "my-model"
    assert request["messages"][1] == {"role": "user", "content": question}
    clipboard.assert_not_called()


def test_missing_key(client, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY")
    result = run("ask", "Question")
    assert result.exit_code == 1
    assert "OPENAI_API_KEY" in result.stderr
    client.assert_not_called()


@pytest.mark.usefixtures("generate")
def test_copy_requested(clipboard):
    result = run("ask", "Question", "--copy")
    assert result.exit_code == 0
    clipboard.assert_called_once_with("Draft answer")


@pytest.mark.usefixtures("generate")
def test_copy_failure_preserves_answer(clipboard):
    clipboard.side_effect = jobgpt.pyperclip.PyperclipException("unavailable")
    result = run("ask", "Question", "--copy")
    assert result.exit_code == 0
    assert "Draft answer" in result.stdout
    assert "Could not copy" in result.stderr


def test_service_error_omits_details(generate):
    generate.side_effect = jobgpt.OpenAIError("sensitive information")
    result = run("ask", "Question")
    assert result.exit_code == 1
    assert "request failed" in result.stderr
    assert "sensitive information" not in result.output


@pytest.mark.parametrize("choices", [[], [MagicMock(message=MagicMock(content=None))]])
def test_no_answer(generate, choices, clipboard):
    generate.return_value.choices = choices
    result = run("ask", "Question", "--copy")
    assert result.exit_code == 1
    assert "no answer" in result.stderr
    clipboard.assert_not_called()
