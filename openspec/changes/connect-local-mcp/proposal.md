## Why
Copying a browser session grants excessive access and stops working on expiry. The existing stdio wrapper also omits RPCs needed for eligibility and receipts.

## What Changes
- Retain legacy stdio and restore RPC support.
- Add a paired read-only mode with independently optional permissions to propose specific writes for browser review.
- Replace token-copy guidance with consent, expiration, recovery and disconnect instructions.

## Capabilities
### New Capabilities
- `local-mcp-connection` covers pairing, scope, review and revocation.
### Modified Capabilities
- `mcp-server` distinguishes the existing session configuration from paired mode.

## Impact
Local Node CLI and macOS Keychain, Agent API, PostgreSQL, website, tests and guides. No provider changes.
