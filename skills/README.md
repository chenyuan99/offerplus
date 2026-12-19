# OfferPlus agent skills

These open-source, provider-neutral workflows work with an authenticated OfferPlus account. They contain no example personal resumes, accounts, private storage paths, deployment-specific identifiers, or credentials.

| Skill | Purpose |
| --- | --- |
| [offerplus-resume](offerplus-resume/SKILL.md) | Evidence-backed resume matching, revision and submission provenance |
| [offerplus-application-tracker](offerplus-application-tracker/SKILL.md) | Application records, verified status updates and cooldown checks |
| [offerplus-gmail-sync](offerplus-gmail-sync/SKILL.md) | Read recruiting emails and reconcile confirmed status changes |

Use each skill's `SKILL.md` in an agent that supports the Agent Skills directory format. Copy only the selected skill directory to the agent's configured skills location or point it at this checkout. Configure credentials separately using the agent's secure connection settings, and use the appropriate guides for your deployment:

- [MCP setup and tools](../mcp/README.md)
- [Agent API contract](../docs/API_CONTRACT.md)
- [ResumeGPT guide](../docs/ResumeGPT.md)

The skills are instructions, not additional API endpoints or a hosted credential store. The user retains authority over external submissions, messages and AI data sharing. Keep actual resumes, submission artifacts and secrets in private, user-controlled storage.

Validate the public skill package with `python3 skills/test_public_skills.py` from the repository root. The test uses only synthetic documents and does not connect to a live account.
