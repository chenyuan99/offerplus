"""Same-origin WSGI endpoint. No multipart parser, persistent files or job credentials."""
import os
import re
import subprocess
import uuid

import httpx

ERRORS = {21: b"limit", 22: b"unsafe", 23: b"schema", 24: b"assets"}
UNAVAILABLE = ("503 Service Unavailable", b"unavailable")


def authenticated(header):
    if not re.fullmatch(r"Bearer [\w.-]{1,8192}", header):
        return False
    response = httpx.get(
        os.environ["SUPABASE_URL"].rstrip("/") + "/auth/v1/user",
        headers={"Authorization": header, "apikey": os.environ["SUPABASE_ANON_KEY"]},
        timeout=5, trust_env=False,
    )
    return response.status_code == 200 and bool(response.json().get("id"))


#= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-isolated-rendering
## OfferPlus SHALL authenticate rendering requests and run the pinned RenderCV CLI in a bounded offline container that rejects unsafe inputs and returns only a successful PDF or a safe diagnostic.
def render(source):
    name = "resume-" + uuid.uuid4().hex
    command = [
        "docker", "run", "--rm", "--pull=never", "--name", name,
        "--network=none", "--log-driver=none", "--read-only", "--cap-drop=ALL",
        "--security-opt=no-new-privileges", "--memory=512m", "--memory-swap=512m",
        "--cpus=1", "--pids-limit=64", "--ulimit", "cpu=20:20",
        "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=32m,mode=1777",
        "-i", "offerplus-rendercv:2.8",
    ]
    try:
        result = subprocess.run(command, input=source, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=25, check=False)
    except subprocess.TimeoutExpired:
        subprocess.run(["docker", "rm", "-f", name], timeout=5, check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return UNAVAILABLE
    if result.returncode in ERRORS:
        return "422 Unprocessable Entity", ERRORS[result.returncode]
    pdf = result.stdout
    if result.returncode or not pdf.startswith(b"%PDF-") or not pdf.rstrip().endswith(b"%%EOF"):
        return UNAVAILABLE
    return "200 OK", pdf


def handle(env):
    if env["REQUEST_METHOD"] != "POST" or env["PATH_INFO"] != "/api/rendercv":
        return "404 Not Found", b"route"
    size = int(env.get("CONTENT_LENGTH") or 0)
    if not 0 < size <= 65536:
        return "413 Content Too Large", b"limit"
    if not authenticated(env.get("HTTP_AUTHORIZATION", "")):
        return "401 Unauthorized", b"session"
    source = env["wsgi.input"].read(size)
    if len(source) != size:
        return "400 Bad Request", b"invalid"
    return render(source)


def application(env, start_response):
    try:
        status, body = handle(env)
    except (httpx.HTTPError, OSError, subprocess.SubprocessError, ValueError, KeyError):
        status, body = UNAVAILABLE
    mime = "application/pdf" if status == "200 OK" else "text/plain"
    start_response(status, [("Content-Type", mime), ("Cache-Control", "no-store"),
                            ("X-Content-Type-Options", "nosniff")])
    return [body]
