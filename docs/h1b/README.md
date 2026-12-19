# H-1B explorer

Use the [data pipeline guide](../../h1b/README.md) to prepare records for the web app. The [versioned Supabase migrations](../../supabase/migrations/) define the current schema. SQL paths in the guides below are relative to the repository root.

## Feature guides

- [Statistics](statistics.md) and [performance](performance.md)
- [Filters](filter-setup.md), [sorting](sorting.md) and [CSV export](csv-export.md)
- [Explorer changes](explorer.md) and [filter implementation notes](filter-implementation.md)

## Maintenance and troubleshooting

The [table setup](table-setup.md) and [statistics quick setup](statistics-quick-setup.md) describe manual procedures for older installations. Review the [standalone SQL scripts](../../supabase/scripts/h1b/) before using them. Some recreate functions already managed by migrations.

- [Manual SQL checks](../../supabase/tests/h1b/) and [status option checks](../../supabase/tests/h1b-status-options.sql)
- [Standalone data processing checks](../../h1b/tests/h1b-data-processing-tests-documentation.md) and [table rendering checks](../../h1b/tests/table-rendering-tests-documentation.md)
- [2025 reference material](2025/)
