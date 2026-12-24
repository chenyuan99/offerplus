# Tasks

## 1. Legacy assessment and core
- [x] 1.1 Audit legacy features and useful tests; record parity/exclusions and retirement gate.
- [x] 1.2 Implement shared deterministic analysis and job ranking; run synthetic Deno regression tests.

## 2. User workspace
- [x] 2.1 Implement protected ResumeGPT route, preview, ranking and evidence-based tailoring; verify UI and endpoint tests.
- [ ] 2.2 Add saved versions and application associations with owner isolation; run frontend tests and Postgres RLS regression.

## 3. Optional AI and agent integration
- [x] 3.1 Implement optional semantic comparison; test provider and UI errors using synthetic vectors.
- [x] 3.2 Implement authenticated Agent API and MCP matching; run handler and MCP protocol tests.

- [x] 3.3 Place responsive editors and local results together, provide direct access to saved versions and verify keyboard navigation and invalidation.

## 4. Verification
- [ ] 4.1 Validate OpenSpec and Duvet report, run build and integration checks, document limitations.
- [ ] 4.2 Open a reviewable PR, verify deployment and latest-head SonarCloud before merging.

## Workflow follow-up
- After merged and deployed parity, preserve restorable source history and obtain the final decision to delete the legacy repository. Do not claim parity for unimplemented legacy experiments.
