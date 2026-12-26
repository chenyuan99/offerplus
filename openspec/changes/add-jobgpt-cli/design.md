## Context

The recovered Typer commands can run independently of the Node MCP server.

## Goals and non-goals

Preserve the three prompt types, model selection, optional resume excerpt and clipboard output. Account access and saving drafts are outside this change.

## Decisions

Use the OpenAI Python client with a key from the environment. Limit a supplied UTF-8 resume to the first 2,000 characters and warn if it cannot be read. Print the answer before attempting an optional clipboard copy. Exercise the entry point with a fake client in CI.

## Risks

Command arguments can appear in shell history. Document which inputs leave the machine. Avoid printing raw service errors or credentials.
