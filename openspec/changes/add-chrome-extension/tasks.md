# Tasks

Follow the [roadmap](../../../docs/Chrome-Extension-Roadmap.md) for dependencies and release criteria. Each group closes with evidence against the [scenarios](specs/chrome-extension/spec.md). M7 and M8 belong to future changes.

## 1. M1 · Extension foundation

- [x] 1.1 Create the independent WXT build, restricted manifest, CI build and unpacked Chrome smoke test on current develop.
- [x] 1.2 Define typed extraction and worker messages, validate senders, and render the first editable fixture preview.
- [x] 1.3 Test passive browsing, untrusted messages, manifest permissions and worker restart.

## 2. M2 · Account connection

- [x] 2.1 Register development and release callbacks and implement web consent, PKCE exchange and grant revocation.
- [x] 2.2 Enforce server-side scopes, trusted session storage and account-specific cache clearing.
- [x] 2.3 Verify sign-in, denial, invalid callbacks, code replay, insufficient scope, expiry, revocation, account switching and existing client access.

## 3. M3 · Listing extraction

- [x] 3.1 Build canonicalization, the generic JSON-LD extractor, manual correction and sanitized fixtures.
- [x] 3.2 Implement LinkedIn, Greenhouse, Lever and Workday extraction with bounded observation and stale-result rejection.
- [x] 3.3 Test complete and ambiguous fixtures on all five paths, dynamic navigation, untrusted markup and network payloads.

## 4. M4 · Saved jobs and tracking

- [x] 4.1 Rehearse the saved jobs migration, ownership policies and uniqueness constraints twice against a representative schema.
- [x] 4.2 Implement scoped list and save routes, confirmed transactional conversion and application event attribution.
- [x] 4.3 Connect the side panel and web saved list, dashboard refresh and edit link.
- [x] 4.4 Verify concurrent saves, lost responses, cancellation, confirmed dates, dashboard counts and two-user API and database isolation.

## 5. M5 · Job evaluation

- [x] 5.1 Implement jobs/check with canonical matching, legacy links, soft-delete handling and the existing cooldown service.
- [x] 5.2 Add the H-1B employer summary, local listing classification and independently rendered check results.
- [x] 5.3 Test all cooldown states, exact and ambiguous matches, conflicting sponsorship evidence, unavailable services and retry behavior.

## 6. M6 · Release candidate

- [x] 6.1 Verify Duvet implementation and test coverage for every requirement, strict OpenSpec validation, behavioral suites and SonarCloud on the latest commit.
- [x] 6.2 Execute the five-path packaged Chrome test matrix, account isolation checks and failure recovery drill.
- [x] 6.3 Review consent, permissions, retention and store disclosures, rehearse rollback and archive the tested ZIP with its build SHA and evidence.
