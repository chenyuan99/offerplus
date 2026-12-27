## Decisions

Use the existing generator and registration check for scope. Run the shared checker against its generated config and a tracked JSON Lines inventory. Keep strict citations and behavioral tests separate. Verify the checker bytes against a reviewed SHA-256 before each use because the upstream revision has no standalone redistribution license.

## Risks and trade-offs

The first run needs network access. Fail closed on download or verification errors. Review changes to the pin, scope and inventory together. An intentional wording change or archive requires a reviewed inventory diff. Compound requirements still need human review of each assertion.
