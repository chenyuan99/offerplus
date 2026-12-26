## Why

Applicants preparing answers from a terminal need a way to draft a response without opening the web app. The original JobGPT example depended on an external swelist package.

## What Changes

Provide a standalone Python entry point for company motivation, behavioral interviews and general career questions. Include usage guidance and offline tests.

## Capabilities

### New Capabilities

- `jobgpt-cli` offers three commands using the caller's OpenAI credentials.

## Impact

The optional tool lives in `mcp/jobgpt-cli` with isolated Python dependencies. It requires no changes to the MCP protocol, web app or database.
