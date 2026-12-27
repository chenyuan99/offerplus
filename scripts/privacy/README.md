# Referral privacy acceptance

[OpenSpec scenarios](../../openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md)
cover publication (G1–G6) and product behavior (P1–P6). Run from the repository root with Python 3.10+ and Git.

## Before publishing

Keep private inputs outside **every** checkout, build directory and synchronized folder. On a trusted machine, maintain a restricted UTF-8 file with one distinctive value per line (at least four normalized characters). Include contact addresses, handles, unique URLs and note excerpts. Use only a reviewed, independent copy of the guard with real references. Never run candidate code or Git filters with that input available. Disable shell tracing.

1. Review and copy `guard.py` and executable `pre-push` together into a trusted hooks directory outside the checkout. Preserve any existing hooks by chaining them. Set `REFERRAL_REFERENCE_FILE` to the absolute path of the private file. Never put values or fingerprints in configuration, commit messages or CI.
2. Run `python3 -I "$TRUSTED_HOOKS/guard.py" --staged` before committing. Use a full clone. In the private publishing checkout, configure Git to call the reviewed hook on every push, for example with `git config --local core.hooksPath "$TRUSTED_HOOKS"` after preserving existing hooks. The test suite uses a temporary local remote to check refusal before transfer.
3. A new branch or tag defaults to checking all reachable objects. For a new ref only, `REFERRAL_REVIEWED_BASE` may name the full commit ID of a privately audited ancestor already public on the destination. Never use an unreviewed tip. Existing refs use the previous remote tip.
4. Run `python3 -I "$TRUSTED_HOOKS/guard.py" --history` in a full clone and all branches and tags fetched. Copy release output, source maps, diagnostics and exported review material into a dedicated directory outside Git. Set `REFERRAL_ARTIFACT_DIR` to its absolute path and run `python3 -I "$TRUSTED_HOOKS/guard.py" --artifacts`. Resolve blocked scans privately. Opaque files, LFS pointers, symlinks, submodules and objects over 16 MiB need separate private review. Inspect attachments, PR text, screenshots, forks and hosted logs separately. Record refs, scope and gaps privately.

A public PR already exposes its commits. Git hooks can be bypassed and CI runs after publication. Restrict publishing credentials to a trusted private process that checks the exact outgoing objects and reviewed metadata. Public CI only checks export names, labelled contact records, synthetic markers and coverage gaps. No scanner can recognize all unknown or transformed data. On suspected exposure, stop publishing, notify the owner privately, revoke affected links or keys and investigate history and cached copies.

## Synthetic verification

Use disposable repositories and a disposable empty PostgreSQL 15+ database. The database harness creates test roles, applies the referral migration twice, exercises ownership under unprivileged roles and rolls back.

```sh
python3 -B -m unittest discover -s scripts/privacy -v
(cd supabase/tests/referrals && psql -X -v ON_ERROR_STOP=1 -d referral_test -f setup.sql -f schema.sql -f schema.sql -f isolation.sql)
(cd frontend && npm test -- --run && node --test scripts/referral-privacy.test.mjs)
(cd mcp && npm test)
(cd extension && npm test)
(cd supabase/functions && deno test agent-api/handler.test.ts)
openspec validate enforce-referral-privacy --strict
python3 -I scripts/traceability/check.py --generate &&  # Python 3.11+
  duvet report --ci --require-citations --require-tests
```

Install project dependencies and Playwright Chromium first. The browser test bundles the isolated importer. The SQL harness includes the same migration that creates the production tables. Before rollout, repeat these checks against the wired UI, real authentication events, deployed policies and private diagnostics using synthetic accounts. Do not treat an untested surface as cleared.

## Reviewed iOS icons in public CI

Only `--public-range` recognizes the 14 Owl’ffer PNGs in `REVIEWED_PUBLIC_ICONS`.
Each entry binds one repository path to the SHA-256 of the complete file, including
metadata. The file must have mode `100644`. CI checks every commit, so a copy
at a different path or a temporary substitution still requires review. Private
checks and exported artifact rules are independent.

For a replacement, review the source image and its metadata privately. Regenerate
the 13 exports in a clean copy with `bash mobile/Assets/generate-icons.sh` on macOS
and compare them byte for byte with the proposed files. Review the exact paths and
SHA-256 values before changing any pins. Run the synthetic tests and the public
range check against the proposed history. Never derive trusted pins from the
candidate files during CI.
