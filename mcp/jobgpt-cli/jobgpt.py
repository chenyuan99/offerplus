"""Standalone JobGPT writing assistant."""

import os
from pathlib import Path
from typing import Annotated, NoReturn

import pyperclip
import typer
from openai import OpenAI, OpenAIError

jobgpt_app = typer.Typer(name="jobgpt", no_args_is_help=True, pretty_exceptions_show_locals=False)
Model = Annotated[str, typer.Option("--model", "-m", help="OpenAI model to use.")]
Copy = Annotated[bool, typer.Option("--copy", "-c", help="Copy the answer to the clipboard.")]
DEFAULT_MODEL = "gpt-4o-mini"


def _fail(message: str) -> NoReturn:
    typer.echo(message, err=True)
    raise typer.Exit(1)


#= openspec/changes/add-jobgpt-cli/specs/jobgpt-cli/spec.md#requirement-generation-and-output
## The CLI SHALL require OPENAI_API_KEY, honor a model override, print a successful answer and copy it only on request.
def _generate(system: str, prompt: str, model: str, copy: bool) -> None:
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        _fail("Set OPENAI_API_KEY before running JobGPT.")
    try:
        with OpenAI(api_key=key) as client:
            response = client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": prompt},
                ],
                max_completion_tokens=600,
            )
    except OpenAIError:
        _fail("OpenAI request failed. Check your key, model and connection.")
    content = response.choices[0].message.content if response.choices else None
    if not content or not content.strip():
        _fail("OpenAI returned no answer.")
    answer = content.strip()
    typer.echo(answer)
    if copy:
        try:
            pyperclip.copy(answer)
        except (pyperclip.PyperclipException, OSError):
            typer.echo("Could not copy the answer to the clipboard.", err=True)


#= openspec/changes/add-jobgpt-cli/specs/jobgpt-cli/spec.md#requirement-career-prompts
## The CLI SHALL support why-company with required background, behavioral with a STAR prompt and optional resume excerpt, and ask with a supplied question.
@jobgpt_app.command("why-company")
def why_company(
    company: str,
    background: Annotated[str, typer.Option("--background", "-b", help="Your experience and skills.")],
    model: Model = DEFAULT_MODEL,
    copy: Copy = False,
) -> None:
    """Draft a first-person answer explaining why you want to join a company."""
    _generate(
        "Write two or three concise paragraphs answering why I want to join this company. "
        "Connect my background to the company without inventing facts or experience.",
        f"Company: {company}\n\nMy background: {background}",
        model,
        copy,
    )


@jobgpt_app.command()
def behavioral(
    question: str,
    resume: Annotated[Path | None, typer.Option("--resume", "-r", help="UTF-8 text resume.")] = None,
    model: Model = DEFAULT_MODEL,
    copy: Copy = False,
) -> None:
    """Prepare an interview answer using the STAR method."""
    prompt = question
    if resume:
        try:
            with resume.open(encoding="utf-8") as source:
                prompt += f"\n\nResume excerpt:\n{source.read(2000)}"
        except (OSError, UnicodeError):
            typer.echo("Could not read the resume. Continuing without it.", err=True)
    _generate(
        "Draft a first-person STAR answer (Situation, Task, Action, Result) under 400 words. "
        "Use placeholders for missing details. Never invent accomplishments or metrics.",
        prompt,
        model,
        copy,
    )


@jobgpt_app.command()
def ask(prompt: str, model: Model = DEFAULT_MODEL, copy: Copy = False) -> None:
    """Ask a career or job application question."""
    _generate("Give specific, practical career coaching advice.", prompt, model, copy)


if __name__ == "__main__":
    jobgpt_app()
