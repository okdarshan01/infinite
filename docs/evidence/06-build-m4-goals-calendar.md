# Stage 3 evidence · Build milestone 4 · Goals, Habits, and Calendar

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, B2 goals and B3 habit and calendar slices |
| Date | 29 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inspection, React and Dexie implementation, shared date design, shell and Git commands, Vitest, Testing Library, Playwright, axe, and browser performance measurements. |

## Changes

- Built one shared civil date module with predictable week math, an injectable clock, midnight rollover, and time-zone checks. Notes now use the same date source when recording their creation day.
- Added dated goals with one level of nesting, status changes, manual or milestone progress, keyboard milestone ordering, and linked notes and PDFs.
- Added daily, selected-weekday, and weekly-target habits in the planned Sheets route. The list supports skip, undo, corrections, schedule history, archival, and an optional two-year heatmap.
- Added the weekly calendar and selected-day agenda. Timed study entries can overlap in separate columns, and all-day tasks have their own section. Today combines the current day’s plan with due goals and an in-progress PDF.
- Added goal and habit search, palette shortcuts, a week-start preference, and a typed reset confirmation. Added a pure summary of progress and activity with no text, record identifiers, or network access.
- Added Dexie v4 migration and transactional writing across planning tables. This milestone uses the existing dependencies.

## Scope decisions

- The plan’s exact Calendar MVP covers one week and single-day study entries. Its scope defers recurrence, editing individual occurrences, and month-to-year planning views. The built-in date picker jumps to another date and the mobile agenda presents the selected day.
- The plan starts weeks on Monday and dates goals. Calendar’s Sunday option changes the display. Historical habit weeks remain Monday-based. Goals require target dates, and horizons classify those goals.
- The root still opens onboarding or Notes. Today is in Calendar. Habits use the planned Sheets route and single habit sheet with an accessible list. A wider Sheets table remains outside this milestone.
- N2 and P2 are complete. The habit workflow in P1 is complete in the list. Goal and habit titles extend D1 and D2.

## Verification

- Formatting, ESLint, strict TypeScript, all 77 Vitest unit and component tests, and the production build passed on Node 24.22.3.
- All 33 Playwright regression tests passed with Chromium 159.0.8154.6. Axe reported zero violations in the tested views and overlays. Browser diagnostics recorded zero warnings, errors, or off-origin requests.
- Date tests exercised UTC, Asia/Kolkata, America/New_York at both DST transitions, and Pacific/Auckland, including an injected-clock midnight and a simulated time-zone change.
- The browser suite exercised goal milestones, source removal, dated check-ins across midnight, missed and skipped days, historical corrections, overlapping timed entries, mobile keyboard navigation, offline calendar writes, and the protected planning reset.
- Manual screen-reader walkthroughs and Lighthouse checks remain in the release validation plan.

## Measurements

The benchmarks use the production preview at 1440 × 900 CSS pixels on Ubuntu 24.04.5 LTS, Intel Core i5-11300H, 8 GB RAM, and NVMe storage. The calendar fixture stores 1,000 synthetic entries in one week. The habit fixture stores 730 check-ins and expands to 728 displayed cells across 104 weeks.

| Measurement | Chrome 156.0.8078.47 | Edge 156.0.4314.50 |
| --- | --- | --- |
| Calendar with 1,000 entries, reload to visible agenda | 603–645 ms | 662–854 ms |
| Calendar with 1,000 entries, change the selected day | 148–182 ms | 160–190 ms |
| Expand the 104-week heatmap with 730 stored check-ins | 260–373 ms | 345–508 ms |

Three runs per browser on production build `027b03c0`. The first number includes navigation and startup after assets have been cached. The other timings include browser automation from immediately before the action until its expected result is visible. Calendar loads the displayed week and shows 30 entries for the chosen day at a time.

After building, run `INFINITE_PLANNING_PERF=1 npm run test:e2e -- tests/e2e/planning.spec.ts --grep '@performance' --repeat-each=3 --workers=1`. Set `INFINITE_BROWSER_EXECUTABLE` to the installed Chrome or Edge binary.

## Files

- [Shared dates](../../src/shared/lib/local-date.ts), [Dexie migration](../../src/db/database.ts), [Planning repository](../../src/db/planning-repository.ts), and [Habit streaks](../../src/shared/lib/habit-stats.ts)
- [Goals](../../src/features/goals/goals-screen.tsx), [Habits](../../src/features/sheets/habits-screen.tsx), and [Calendar and Today](../../src/features/calendar/calendar-screen.tsx)
- [Structured progress summary](../../src/features/planning/progress-summary.ts), [Browser tests](../../tests/e2e/planning.spec.ts), [Backlog](../backlog.md), and [README](../../README.md)
