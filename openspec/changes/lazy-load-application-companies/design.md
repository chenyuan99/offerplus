# Design

## Context

The Companies page reads application history. Job Postings also provides names for first-time applicants.

## Goals / Non-Goals

Limit returned names and preserve the existing company_name payload. No company records are created.

## Decisions

Use a security-invoker function with explicit ownership and visibility filters. Deduplicate before pagination so repeated applications cannot crowd out results. Return 20 names plus one lookahead and use the last visible name as the cursor. Match literal case-insensitive substrings.

Keep the input controlled by the form. Use the saved or imported name as the initial search term when editing. Company remains optional on Edit and required on Add. Debounce typing and cancel obsolete requests. An editable combobox supports incremental scrolling and keyboard selection while keeping focus in the field.

## Risks / Trade-offs

Search scans eligible names. Debouncing limits request volume. A failed lookup leaves manual entry available.

## Migration Plan

Apply the additive function before deploying the frontend. To roll back, revert the field before removing the function.
