## Context

A shortlist belongs to the signed-in candidate. The CLI has separate local storage and fetches public listings on demand.

## Goals / Non-Goals

Keep discovery separate from applying. Preserve earlier links and deduplicate saves. No new listing ingestion or external submission.

## Decisions

Use the existing web listing RPC and the save_posting RPC behind an authenticated POST route. Segregate personal API keys from extension grants. Keep CLI reads local to the upstream feeds. Aggregate new bookmarks by first source. Use the existing analytics client for the web funnel.

## Risks / Trade-offs

An unavailable feed can prevent a new CLI save. Chrome and manual saves remain available. Counts can understate usage when analytics is blocked or a saved job is removed.

## Migration Plan

Retain historical listings and old links. Roll back the two clients independently. No data deletion is required.
