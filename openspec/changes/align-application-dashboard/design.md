## Context

The application table hides Edit on phones, manual entries lose their posting links and date, and web counts include accepted jobs as active.

## Decisions and trade-offs

Keep one list with desktop columns and stacked mobile rows. Count only pending stages as active and include accepted offers in offers received. Store calendar dates without converting them to a different local day.
