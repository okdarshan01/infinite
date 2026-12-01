# ADR 016 · General-purpose spreadsheet grid

## Context

The Build plan treated Sheets as a fixed weekly habit table and deferred custom columns. The Milestone 9 brief adds general-purpose spreadsheets and preserves existing habit check-ins and links. Spreadsheet content must stay on the device.

## Decision

Give Habits separate navigation and routes. Preserve the old bare hash path for Habits and use `/sheets/all` for the spreadsheet catalog. Give each spreadsheet a stable `/sheets/:sheetId` route and preserve bookmarked habit detail paths.

Add workspace-scoped spreadsheet metadata and sparse per-row records in Dexie v8. Keep raw cell text and stable column IDs. Use a virtualized, keyboard-operable React grid and parse CSV in a local worker. Include two checksummed JSON areas in format v1 backups and accept older archives without them. Keep all spreadsheet titles, counts and cell contents out of the Coach.

## Alternatives

Retaining the habit table as the only Sheets view would leave general tabular work unsupported. One record per cell would create up to 250,000 records per sheet and require more storage operations during export and structural edits. A third-party grid would introduce a dependency for behavior this milestone needs to control directly, including focus, local history and raw values.

## Consequences

Learners can organize work in a flexible grid and keep saved habits intact. A sheet can have up to 5,000 rows and 50 columns. Existing JSON backup limits still apply and can cap a dense workspace before the grid limit is reached. Formula calculation and charts remain deferred. [Architecture](../architecture.md) · [Backup format](../backup-format.md)
