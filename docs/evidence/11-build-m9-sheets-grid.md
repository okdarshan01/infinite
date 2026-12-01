# Stage 3 evidence · Build milestone 9 · Sheets grid

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, Sheets v2 Part 1 |
| Date | 1 December 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Capabilities used | Repository inspection, TypeScript and React implementation, IndexedDB and Web Locks, Web Workers, synthetic test data, Vitest and Testing Library, Playwright and axe, Chrome performance instrumentation, Git, and GitHub CLI. |
| Starting point | `main` at `a17a2fca`, after Backup and Restore PR #20 and early deployment PR #21. The [Pages deployment](https://github.com/okdarshan01/liminal/actions/runs/46581329702) succeeded on that commit. |

## Work completed

- Gave Habits its own navigation and routes in the first commit. The weekly check-in table and its existing data stayed together. Old list, table, and saved detail links redirect to Habits.
- Added the Sheets catalog, blank sheets and four synthetic templates, CSV preview and import, and safe CSV and Markdown export. The virtualized grid supports keyboard selection, clipboard, cell formatting, structural edits, sort, filter, find, and 30 steps of undo and redo.
- Added additive Dexie v8 storage, sparse rows and transactional writes. Saves recover a tab-local draft on reload. Idle tabs see committed changes, and overlapping drafts can be saved as a separate copy. ZIP backups checksum both spreadsheet areas and retain the older archive layout for habits.
- Extended goal and habit links, the command palette, and workspace search. A deleted target retains its labeled chip. The owner confirmed that spreadsheet titles, counts, and cell contents stay local. A regression test compares Coach context, the system prompt, and a captured mock-provider payload before and after a spreadsheet is added and linked to a goal.

## Decisions and limits

- The catalog uses `/sheets/all` so `/sheets` can keep serving bookmarks for Habits. Stable sheet URLs use `/sheets/:sheetId`. Desktop and tablet have a sidebar, and narrow layouts use the existing labeled drawer.
- The plan previously deferred general-purpose spreadsheets, custom columns, templates, and CSV import. This milestone brings those into Build. Formula-like input stays as raw text. Formulas and charts remain deferred.
- Sheets allow 5,000 rows, 50 columns, and 20,000 characters per cell. CSV input is capped at 16 MiB. Format v1 archives retain the existing 12 MiB per-area and 16 MiB combined limits. Large sheets can exceed the backup limits. An individual sheet can still export as CSV.

## Verification

- On Node 24.23.0, Prettier, ESLint, strict TypeScript, the production build, and all 218 Vitest unit and component tests passed.
- All 66 Playwright end-to-end tests and both Pages smoke tests passed. The browser suite covers keyboard and mobile editing, immediate reload, cross-tab conflict handling, offline use, CSV interchange, goal links, and backup and restore. Axe found zero violations on the Sheets catalog and editor in light and dark mode. The monitored workflows recorded zero browser errors, warnings, and off-origin requests.
- Pages smoke checks exercised the direct Habits, Sheets catalog, and spreadsheet detail paths through the static fallback. The four-test performance run passed, including two backup sizes, the dense grid, and the native keyboard clipboard path.

## Performance

Chrome 156.0.8078.47 on Ubuntu 24.04.5 and an Intel Core i5-11300H ran the production build under Node 24.23.0. The synthetic grid fixture fills 250,000 cells. Scrolling uses 65 evenly spaced jumps from the first row to the last, with two animation frames sampled per jump.

| Dense worksheet measure | Result |
| --- | ---: |
| Choose a CSV and see the detected preview | 1.14 s |
| Commit the imported sheet and show its grid | 2.52 s |
| Reload a populated worksheet and show the first cell | 1.71 s |
| Navigate to the last cell, edit, and reach the saved status | 347 ms |
| Scroll, 95th percentile for two frames | 38.6 ms |
| Maximum mounted grid cells during the scroll | 198 |
| Collected tab JavaScript heap, catalog to loaded grid | 4.0 → 19.7 MiB |

The backup fixtures add a 5,000 × 50 sheet to 1,000 synthetic notes and 100 or 200 MiB of synthetic PDFs. The previous milestone's measurements used the notes and PDFs alone. Times and sampled process RSS describe the recorded runs.

| Backup operation | Milestone 8 time | With the dense sheet | Browser RSS baseline → peak | Longest frame gap |
| --- | ---: | ---: | ---: | ---: |
| 100 MiB · download | 1.39 s | 4.99 s | 1,024 → 1,457 MiB | 500 ms |
| 100 MiB · validate and replace | 2.50 s | 9.59 s | 1,146 → 1,380 MiB | 483 ms |
| 200 MiB · stream to file | 1.99 s | 6.71 s | 1,075 → 1,421 MiB | 483 ms |
| 200 MiB · validate and replace | 4.23 s | 15.11 s | 1,417 → 1,736 MiB | 483 ms |

The backup waiting assertions allow the PDF fixtures and the replacement step up to 30 seconds each. The benchmark retains the existing 1,200 ms maximum frame-gap check and requires a completed restore. RSS sums sampled Chrome process resident memory and can count some shared pages more than once. [Milestone 8 baseline](10-build-m8-backup.md#performance)

After building, run the benchmarks in Chromium with:

```sh
liminal_sheet_perf=1 liminal_backup_perf=1 npm run test:e2e -- --project=production tests/e2e/backup.spec.ts tests/e2e/spreadsheets.spec.ts --grep '@performance' --workers=1
```

## Files

- [Plan](../02-plan.md), [backlog](../backlog.md#epic--spreadsheet-grid), [design navigation](../design-system.md), [ADR 016](../adr/016-spreadsheet-grid.md), [architecture](../architecture.md#spreadsheet-persistence), [backup format](../backup-format.md), and [Sheets guide](../../README.md#sheets)
- [Catalog](../../src/features/sheets/sheet-list.tsx), [grid](../../src/features/sheets/sheet-grid.tsx), [storage](../../src/features/sheets/sheet-repository.ts), and [autosave](../../src/features/sheets/use-sheet-session.ts)
- [Spreadsheet browser tests and benchmark](../../tests/e2e/spreadsheets.spec.ts), [backup verification and benchmarks](../../tests/e2e/backup.spec.ts), [Coach privacy regression](../../src/features/sheets/sheet-coach-privacy.test.ts), and [Pages smoke checks](../../tests/smoke/pages.spec.ts)
