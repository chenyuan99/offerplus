# Design

## Context
The tracker, widget and share extension use a common App Group. Uploaded files must be removed through Storage before deleting a user.

## Goals / Non-Goals
Support native Apple login, private session sharing and user-controlled deletion. Store publication and production configuration remain separate.

## Decisions
Use the Apple identity token with a single-use nonce. Keep the refresh token in the app and bind widget snapshots to their owner. Require typed confirmation and a recent server session. Resolve file names on the server. Use an authenticated deletion endpoint with administrative operations confined to the server.

## Risks / Trade-offs
Storage removals cannot roll back if Auth fails. Allow retry and explain partial failures. Validate Apple sign-in, provisioning, mail delivery and deletion on disposable accounts before distribution. Roll out the migration and function before the client.
