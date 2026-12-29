## Context
The original stdio client validates each session with Auth but lacks RPC support. Personal keys are broad. Chrome credentials have a separate audience.

## Goals / Non-Goals
Support a local macOS connection without exporting a browser session. Keep legacy clients. No remote MCP listener, automatic submissions, background refresh, paired deletion or original file transfer.

## Decisions
- Display a public SHA-256 challenge for a local random secret. The signed-in website registers the challenge and shows a public connection ID. Require both the secret and that ID within five minutes, once. Store only the activated grant in Keychain, bound to the project origin. Denial, expiration and disconnection require a fresh pairing.
- The Agent API resolves an isolated grant on every paired call. Reads cover applications, eligibility, version metadata and submission details. Three optional scopes permit requests only.
- Bind immutable proposals to the owner and a stable UUID. An authenticated website decision locks the grant and request and commits the exact operation and result together. Discard proposal content after decisions. Show and reconcile current records separately.

## Risks / Trade-offs
A local agent running as the user is trusted to read permitted data. Protect the OS account and verify the terminal fingerprint. Avoid arbitrary callbacks. An abandoned proposal can remain until lazy cleanup. Deploy SQL then API before the website. Rollback removes only connection data and leaves approved changes intact.
