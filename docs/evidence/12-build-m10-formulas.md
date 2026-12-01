# Stage 3 evidence · Build milestone 10 · Sheets formulas

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, Sheets v2 Part 2 |
| Date | 1 December 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Capabilities used | Repository and design review, TypeScript, React, Dexie migrations, Web Workers, seeded fuzzing and synthetic fixtures, Vitest, Testing Library, Playwright, axe, Chrome performance instrumentation, Git, and GitHub CLI. |
| Starting point | PR #22 had merged at `6da592da`. The [Pages workflow](https://github.com/okdarshan01/liminal/actions/runs/46647281568) passed for that commit. |

## Work completed

- Added a tokenizer, parser, 31-function registry, and bounded evaluator. Same-sheet range dependencies use a tiled reverse index. An iterative dependency walk calculates affected cells and identifies every member of a circular component.
- Added a formula bar, shared function suggestions and searchable help, reference picking and dashed reference outlines, matching parentheses, accessible formula indicators, and actionable errors. Structural edits, clipboard operations, and fill adjust references according to the documented rules and use the existing undo history.
- Added Dexie v9 and a per-cell marker to preserve equals-prefixed and apostrophe-prefixed entries from older sheets, backups, and draft checkpoints. ZIP format v1 continues to checksum every payload. CSV import defaults to literal input. CSV can export calculated results or protected formulas as text. Markdown uses calculated results.
- Kept calculations in a same-origin worker and sheet content outside Growth Coach. Raw formulas and computed results remain local. Privacy checks compare the context, system prompt, and mocked provider request before and after adding a worksheet containing private sample values and a computed result.

## Decisions and limits

- The earlier plan deferred calculation. This milestone adds formulas, reference-aware edits, and compatibility. Cross-sheet references and charts remain deferred.
- Sorting and filtering are transient views. Formulas address stored positions. Cut and paste preserve moved formula text and leave other formulas’ reference addresses in place. A moved range encloses its surviving targets.
- Results are recomputed on open and cached only in memory. The UI publishes responses for the current snapshot. Limits are 2,000 formula characters, 64 levels or operators at one level, 10,000 cells per range, 20,000 characters in a result, and 1,000,000 work units for indexing and evaluation.
- No dependencies were added.

## Verification

- Node 24.23.0 passed Prettier, ESLint, strict TypeScript, the production build, and all 289 Vitest unit and component tests. The engine suite includes 5,000 seeded hostile inputs, a 5,000-formula chain, and coverage for all 31 functions.
- The focused browser tests passed structural editing, reference picking, autocomplete, a circular formula, syntax error recovery, and restore of a v8 archive. The dedicated 5,000-formula benchmark passed.
- All 70 Playwright end-to-end tests and both Pages smoke tests passed. Axe reported zero violations for the spreadsheet screens and formula help in light and dark themes. The monitored flows recorded zero browser errors, warnings, and off-origin requests. Formula results survived offline reloads and clean-profile backup restoration.

## Performance

The browser benchmark seeds 5,000 rows with one formula per row. Every formula uses the shared input in A1, and each row after the first also depends on the prior result. Changing A1 from 1 to 2 verifies the final value changes from 5,000 to 10,000. The scroll sample uses 65 jumps and two animation frames per step. Heap figures describe the page’s collected JavaScript heap and exclude worker memory.

Chrome 156.0.8078.47 on Ubuntu 24.04.5 and an Intel Core i5-11300H ran the production preview under Node 24.23.0.

| Measure | Result |
| --- | ---: |
| Open a fresh 5,000-formula sheet to its first calculated cell | 946 ms |
| Type the replacement value into the source cell | 45 ms |
| Commit the edit and see the changed result at the end of the chain | 170 ms |
| Scroll, 95th percentile for two frames | 42.7 ms |
| Collected page JavaScript heap, catalog to loaded sheet | 4.2 → 8.2 MiB |

Run after building in Chromium:

```sh
liminal_formula_perf=1 npm run test:e2e -- --project=production tests/e2e/spreadsheets.spec.ts --grep '@formula-performance' --workers=1
```

## Files

- [Plan](../02-plan.md), [backlog](../backlog.md#epic--spreadsheet-formulas), [ADR 017](../adr/017-sheet-formulas.md), [architecture](../architecture.md#formula-calculation-and-compatibility), [backup format](../backup-format.md), and [formula reference](../../README.md#formulas)
- [Engine and limits](../../src/features/sheets/formulas), [formula editor](../../src/features/sheets/formulas/formula-bar.tsx), [clipboard and fill](../../src/features/sheets/sheet-clipboard.ts), and [schema migration](../../src/db/database.ts)
- [Engine and fuzz tests](../../src/features/sheets/formulas/engine.test.ts), [editor component tests](../../src/features/sheets/formulas/formula-editor.test.tsx), [browser and benchmark coverage](../../tests/e2e/spreadsheets.spec.ts), and [restore coverage](../../tests/e2e/backup.spec.ts)
