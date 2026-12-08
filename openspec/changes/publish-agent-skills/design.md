## Context

OfferPlus provides authenticated application operations, cooldown checks and resume analysis. ResumeGPT supports named immutable text versions and application links in the web UI.

## Goals / Non-Goals

- Document only capabilities already supported by OfferPlus.
- Keep examples synthetic, credentials configured separately, and personal artifacts private.
- Do not build another resume generator, expose binary resume storage, add API endpoints or perform live writes.

## Decisions

Use one standard SKILL.md directory per workflow. Use the existing API/MCP docs as the contract; require explicit consent for optional AI, verified identifiers for tracker changes and exact-file provenance outside public storage. Preserve the old Gmail path as a redirect. Test skill metadata and forbidden deployment or credential patterns offline; these checks cannot prove the behavior of every agent.

## Risks / Trade-offs

Instructions alone do not enforce authorization, so retain existing server authentication and RLS. A text snapshot is not the same as the sent binary artifact; require the user to keep the exact sent file privately.
