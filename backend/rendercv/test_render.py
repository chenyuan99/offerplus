from io import BytesIO
from pathlib import Path
from unittest.mock import patch

import pymupdf
import pytest

import gateway
import job

FIXTURES = Path(__file__).parent / "fixtures"


#= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-isolated-rendering
## OfferPlus SHALL authenticate rendering requests and run the pinned RenderCV CLI in a bounded offline container that rejects unsafe inputs and returns only a successful PDF or a safe diagnostic.
@pytest.mark.parametrize("name,expected", [
    ("rich.yml", ["Alex Example", "Montréal", "Python", "Zürich", "Bogotá"]),
    ("simple.yaml", ["Alex Example", "Software developer"]),
])
def test_first_render(name, expected):
    status, body = gateway.render((FIXTURES / name).read_bytes())
    assert status == "200 OK"
    with pymupdf.open(stream=body, filetype="pdf") as pdf:
        assert len(pdf) == 1
        assert all(word in pdf[0].get_text() for word in expected)


@pytest.mark.parametrize("name", ["invalid-schema.yaml", "invalid-yaml.yaml"])
def test_invalid(name):
    status, body = gateway.render((FIXTURES / name).read_bytes())
    assert status.startswith("422")
    assert body in (b"schema", b"unsafe")


@pytest.mark.parametrize("content", [
    "cv: {photo: https://example.com/image.png}",
    "cv: {photo: ../photo.jpg}",
    "cv: {}\ndesign: {theme: custom}",
    "cv: {}\nsettings: {render_command: {design: ../other.yaml}}",
    "cv: {}\nsettings: {render_command: {locale: locale.yml}}",
    "cv: {}\nsettings: {render_command: {pdf_path: [bad]}}",
    "cv: {}\nsettings: {render_command: {dont_generate_pdf: wrong}}",
    "cv: {}\nsettings: {render_command: {script: run}}",
    "cv: {name: '#read(1)'}",
    "cv: {name: '![example](local.png)'}",
    "cv: {name: 'javascript:alert(1)'}",
    "cv: &x [*x]",
    "cv: !!python/object/apply:os.system []",
    "cv: {name: First, name: Second}",
    "cv: " + "[" * 40 + "]" * 40,
])
def test_unsafe(content):
    with pytest.raises((SystemExit, job.YAMLError)):
        job.validate(content)


def test_auth_before_render():
    env = dict(REQUEST_METHOD="POST", PATH_INFO="/api/rendercv", CONTENT_LENGTH="6")
    with patch.object(gateway, "render") as render:
        assert gateway.handle(env)[0].startswith("401")
        assert gateway.handle(dict(env, CONTENT_LENGTH="65537"))[0].startswith("413")
        render.assert_not_called()
        env.update(HTTP_AUTHORIZATION="Bearer example")
        env["wsgi.input"] = BytesIO(b"cv: {}")
        with patch.object(gateway.httpx, "get") as get, patch.dict("os.environ", {
            "SUPABASE_URL": "https://example.com", "SUPABASE_ANON_KEY": "example",
        }):
            get.return_value.status_code = 401
            assert gateway.handle(env)[0].startswith("401")
            render.assert_not_called()
            get.return_value.status_code = 200
            get.return_value.json.return_value = {"id": "owner"}
            gateway.handle(env)
            render.assert_called_once_with(b"cv: {}")


def test_timeout_cleans_up():
    with patch.object(gateway.subprocess, "run", side_effect=[
        gateway.subprocess.TimeoutExpired("docker", 25), None,
    ]) as run:
        assert gateway.render(b"example") == gateway.UNAVAILABLE
        command = run.call_args_list[0].args[0]
        assert "--network=none" in command
        assert "--read-only" in command
        assert run.call_args.args[0] == ["docker", "rm", "-f", command[command.index("--name") + 1]]


def test_gateway_pdf_response():
    body = (FIXTURES / "rich.yml").read_bytes()
    env = dict(REQUEST_METHOD="POST", PATH_INFO="/api/rendercv",
               CONTENT_LENGTH=str(len(body)), HTTP_AUTHORIZATION="Bearer example")
    env["wsgi.input"] = BytesIO(body)
    responses = []
    with patch.object(gateway.httpx, "get") as get, patch.dict("os.environ", {
        "SUPABASE_URL": "https://example.com", "SUPABASE_ANON_KEY": "example",
    }):
        get.return_value.status_code = 200
        get.return_value.json.return_value = {"id": "owner"}
        result = gateway.application(env, lambda status, headers: responses.append((status, dict(headers))))
        get.assert_called_once_with("https://example.com/auth/v1/user",
                                    headers={"Authorization": "Bearer example", "apikey": "example"},
                                    timeout=5, trust_env=False)
    assert responses[0][0] == "200 OK"
    assert responses[0][1]["Cache-Control"] == "no-store"
    assert responses[0][1]["Content-Type"] == "application/pdf"
    assert result[0].startswith(b"%PDF-")


def test_output_preferences_are_inert():
    source = (FIXTURES / "rich.yml").read_text() + """  render_command:
    output_folder: ../ignored
    pdf_path: /ignored/result.pdf
    typst_path: input.yaml
    html_path: elsewhere/result.html
    png_path: elsewhere/result.png
    markdown_path: elsewhere/result.md
    dont_generate_pdf: true
    dont_generate_typst: true
    dont_generate_html: false
    dont_generate_png: false
    dont_generate_markdown: false
"""
    expected = job.YAML(typ="safe").load(source)
    del expected["settings"]["render_command"]
    assert job.YAML(typ="safe").load(job.validate(source)) == expected
    status, pdf = gateway.render(source.encode())
    assert status == "200 OK"
    with pymupdf.open(stream=pdf, filetype="pdf") as document:
        assert "Alex Example" in document[0].get_text()


@pytest.mark.parametrize("source,expected", [
    (b"cv: " + b"a" * 65536, 21),
    (b"cv: [", 22),
    (b"cv: []", 23),
    (b"cv: {}\nsettings: {render_command: false}", 23),
    (b"cv: {}\ndesign: [classic]", 23),
])
def test_job_refuses_input_before_invoking_cli(source, expected):
    with patch.object(job.sys, "stdin") as stream, patch.object(job.subprocess, "run") as run:
        stream.buffer = BytesIO(source)
        with pytest.raises(SystemExit) as error:
            job.main()
        assert error.value.code == expected
        run.assert_not_called()


@pytest.mark.parametrize("size,exit_code", [(None, 23), (5242881, 21), (4, None)])
def test_job_forwards_only_bounded_output(tmp_path, monkeypatch, size, exit_code):
    monkeypatch.chdir(tmp_path)
    if size is not None:
        Path("resume.pdf").write_bytes(b"x" * size)
    with (patch.object(job.sys, "stdin") as stdin, patch.object(job.sys, "stdout") as stdout,
          patch.object(job.shutil, "copytree"), patch.object(job.subprocess, "run") as run):
        stdin.buffer = BytesIO(b"cv: {}\nsettings: {render_command: {pdf_path: ../ignored.pdf}}")
        run.return_value.returncode = 0
        if exit_code:
            with pytest.raises(SystemExit) as error:
                job.main()
            assert error.value.code == exit_code
            stdout.buffer.write.assert_not_called()
        else:
            job.main()
            stdout.buffer.write.assert_called_once_with(b"xxxx")
        assert "render_command" not in Path("input.yaml").read_text()
        argv = run.call_args.args[0]
        assert argv[argv.index("--pdf-path") + 1] == "resume.pdf"


def test_gateway_rejects_incomplete_documents_and_truncated_responses():
    env = {"REQUEST_METHOD": "POST", "PATH_INFO": "/api/rendercv", "CONTENT_LENGTH": "8",
           "wsgi.input": BytesIO(b"cv: {}")}
    with patch.object(gateway, "authenticated", return_value=True), patch.object(gateway, "render") as render:
        assert gateway.handle(env)[0].startswith("400")
        render.assert_not_called()
    with patch.object(gateway.subprocess, "run") as run:
        run.return_value.returncode = 0
        run.return_value.stdout = b"%PDF-incomplete"
        assert gateway.render(b"cv: {}") == gateway.UNAVAILABLE
