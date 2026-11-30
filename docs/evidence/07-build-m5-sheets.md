# Stage 3 evidence · Build milestone 5 · Sheets

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, B3 habit table |
| Date | 29–30 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inspection, React and Dexie implementation, accessibility testing, shell and Git commands, Vitest, Testing Library, Playwright, axe, and browser performance measurements. |

## Changes

- Built a virtualized, keyboard-editable week table on the existing Sheets route. It shows named habits, goal links, seven local dates, and current streaks.
- Reused the habit definitions, date module, check-in editor, and streak calculations. Existing list and detail entry points keep their current behavior.
- Added range selection, atomic check-in changes, undo and redo, and synchronized local data across open tabs. A conflicting range edit preserves the saved values. A storage failure keeps the attempted changes available to retry.
- Added title and goal filtering, sorting by habit name, week navigation, and a frozen-header preference stored through Dexie v5.
- Added tab-separated check-in copy, cut, and paste, plus CSV and Markdown export of the displayed week. The default CSV option escapes formula-like text.
- Added search and command-palette access to the existing table. The local progress summary exposes its count without titles or cell contents. This milestone uses the existing dependencies.

## Scope decisions

- The exact MVP calls for one editable habit table. Formulas, custom columns, and general-purpose spreadsheets remain deferred. This also defers spreadsheet templates, generic grid editing and formatting, CSV import, and formula and CSV-import benchmarks.
- Habits remain under Sheets, with the list as the default and the table accessible beside it. Both views use the same records.
- P1 is complete. This milestone extends the Sheets portions of D1 and D2.

## Verification

- Formatting, ESLint, strict TypeScript, the production build, and all 84 Vitest unit and component tests passed on Node 24.22.3.
- All 36 Playwright regression tests passed on the pinned Chromium 159.0.8154.6. Existing habit flows passed. Axe reported zero violations in the tested views and overlays, including the table and export dialog. Browser diagnostics recorded zero warnings, errors, or off-origin requests.
- The Sheets flows covered keyboard range edits, status-only clipboard transfers, validation of invalid paste, replay of overlapping edits, past check-in notes, export, two-tab sync, offline reload, persisted header settings, and 320 px reflow.
- Manual screen-reader walkthroughs and Lighthouse checks remain part of release validation.

## Measurements

The stress fixture uses 5,000 synthetic habit rows, seven daily check-in columns, and 2,500 sparse check-ins. The benchmark uses production build `38e8db4d` on Ubuntu 24.04.5 LTS, an Intel Core i5-11300H with four physical cores, 8 GB RAM, and NVMe storage at 1440 × 900 CSS pixels. First view measures from navigation until the first habit row is visible. Scroll measures from a script-driven jump to 20%, 45%, 80%, or 100% of the viewport's scroll range until Playwright observes the changed row. The timings include test polling.

| Measurement | Chrome 156.0.8078.47 | Edge 156.0.4314.50 |
| --- | --- | --- |
| Initial view with 5,000 habits | 1,094–1,172 ms | 1,124–1,212 ms |
| Scroll jump to updated rows | 48–95 ms | 59–119 ms |
| Maximum mounted rows, including the header | 21 | 21 |

Three runs passed in each browser. After building, run `INFINITE_SHEETS_PERF=1 npm run test:e2e -- tests/e2e/sheets.spec.ts --grep '@performance' --repeat-each=3 --workers=1`. Set `INFINITE_BROWSER_EXECUTABLE` to the installed Chrome or Edge binary.

## Files

- [Habit table](../../src/features/sheets/habit-table.tsx), [virtualized grid](../../src/features/sheets/habit-week-grid.tsx), and [range and report helpers](../../src/features/sheets/habit-table-data.ts)
- [Dexie migration](../../src/db/database.ts), [transactional check-ins](../../src/db/planning-repository.ts), and [browser tests](../../tests/e2e/sheets.spec.ts)
- [Backlog](../backlog.md), [architecture](../architecture.md), and [README](../../README.md)
