# JobGPT CLI

Use Python 3.12 to run JobGPT independently from the MCP server. From this directory, create an isolated environment.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python jobgpt.py --help
```

Set `OPENAI_API_KEY` in your environment using your preferred secret manager. Requests use your OpenAI account and may incur charges. The CLI sends your question, any company and background details, and up to the first 2,000 characters of an optional UTF-8 resume to OpenAI. Review inputs before sending them. Shell history may retain command arguments.

```sh
python jobgpt.py why-company Atlas --background "Built search tools for researchers"
python jobgpt.py behavioral "Tell me about a difficult project" --resume resume.txt
python jobgpt.py ask "How do I prepare for a recruiter screen?"
```

All three commands print the answer. Use `--model` to change the default `gpt-4o-mini` and `--copy` to also send the answer to the system clipboard. An unreadable resume produces a warning and the request continues without it. Check generated details before using a draft.

## Offline tests

```sh
python -m pip install -r requirements-test.in
python -m pytest -q
```

The tests replace the OpenAI client and clipboard with fakes. They require no key.

CI uses a hashed lock for Python 3.12 on Linux. After changing dependencies, regenerate `requirements-ci.txt` from this directory with the command at the top of that file.
