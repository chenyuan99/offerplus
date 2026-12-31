## 1. Privacy acceptance

- [x] 1.1 G1 Clean checkout — implement and verify the acceptance check.
- [ ] 1.2 G2–G2b — compare the index to HEAD or the empty tree and test inherited, removed, unstaged and newly staged markers.
- [ ] 1.3 G3–G3c — verify the shared baseline across refs and test first branches, empty destinations, clean edits and intermediate disclosures.
- [x] 1.4 G4 Private matching — implement and verify the acceptance check.
- [ ] 1.5 G5–G5a — verify that a separate full audit still catches an inherited finding after a clean routine check.
- [x] 1.6 G6 Artifacts — implement and verify the acceptance check.
- [x] 1.7 P1 Local preview — implement and verify the acceptance check.
- [x] 1.8 P2 Selective save — implement and verify the acceptance check.
- [x] 1.9 P3 Read isolation — implement and verify the acceptance check.
- [x] 1.10 P4 Write isolation — implement and verify the acceptance check.
- [x] 1.11 P5 Session and deletion — implement and verify the acceptance check.
- [x] 1.12 P6 External access — implement and verify the acceptance check.

## 2. Browser verification

- [x] 2.1 Run the Chromium network, history and storage checks in a Playwright environment.

## 3. Reviewed iOS icons

- [x] 3.1 Verify the 14 reviewed PNGs in public CI and test substitutions, copies, intermediate commits, unrelated files and private checks.

## 4. Publication scope

- [ ] 4.1 G3d–G3f — test the whole update with multiple refs, forced updates, side commits, merge resolutions and pure deletions.
- [ ] 4.2 G3g–G3h — check new path and content disclosures on rename or copy and test metadata-only failures for refs, messages and identities.
- [ ] 4.3 G3i–G3j — reject cross-audience exclusions and test redacted failures and retry guidance for uncertain destination visibility, missing objects and scanner errors.
- [ ] 4.4 Run the synthetic scenarios in disposable repositories, check both citation roles against the assertions and rerun strict OpenSpec, registration, fresh extraction and Duvet coverage checks.
