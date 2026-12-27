## Decisions

Discover spec paths from disk before Duvet runs. Keep shared globs in `.duvet/base.toml` and merge additive lists from `.duvet/features/*.toml`. Resolve paths in Python so a test cannot be scanned again as implementation through an overlapping glob. Sort and deduplicate the results, then replace the ignored config atomically in Duvet's default directory.

## Migration and risks

Compare existing annotations and roles with a clean report before accepting the new globs. Keep the registration check and strict Duvet command. Older branches editing the tracked config need a one-time migration of any exceptional paths to a feature file. After archiving, select the accepted spec explicitly and check the new targets from a clean checkout.
