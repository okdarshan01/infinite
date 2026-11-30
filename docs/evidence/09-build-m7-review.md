# Stage 3 evidence · Build milestone 7 · Weekly Review

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, Weekly Review |
| Date | 30 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inspection, React and Dexie implementation, data migrations, Vitest, Testing Library, Playwright, axe, synthetic performance measurement, Git, and GitHub CLI. |

## Changes

- Built the four-step guided review, optional answers and energy, focus goals, a draft checkpoint and autosave, completion snapshots, history pagination, and eight-week trends with a data table.
- Added a configurable in-app reminder on Today and Review. The default is Sunday, and a snooze brings the same review back the following day.
- Reused Calendar’s explicit task creation and Notes’ document repository. A review creates one structured note per week. Repeated saves open that note and preserve any edits made in Notes.
- Added Markdown export, Review search and palette commands, and the date-only Coach starter. The handoff uses the existing preview and crisis checks.
- Updated the plan, backlog, and architecture for the expanded flow. C3 remains open for release integration. This milestone adds no dependencies.

## Architecture decisions and limits

- Monday remains the stored week boundary. Changing the Calendar display preference preserves all review keys.
- Coach uses the existing local conversation and remains gated in the public build. Review writing is excluded from automatic Coach context and search suggestions. Users can choose an excerpt from a review note they explicitly save, using the existing Coach permissions and preview.
- Calendar’s event count uses past scheduled events. Reading and note-edit counts use the timing metadata the app has recorded. A browser shutdown before a checkpoint transaction commits can interrupt an unsaved edit. The progress snapshot stays frozen until the review is reopened and completed again.

## Verification

- On Node 24.22.3, the clean install, formatting, ESLint, strict TypeScript, 182 Vitest tests, and production build succeeded.
- All 48 Playwright tests passed with local Chrome. They included draft recovery after closing a tab, a catch-up review, reopen and delete, offline completion, the Calendar and Notes handoffs, Markdown download, and the mock Coach preview. Axe reported zero violations in the tested Review screens in light and dark modes. Review browser diagnostics reported zero warnings or errors and no off-origin requests.
- The dependency audit flagged the PDF.js version inherited from main. The existing build omits the PDF scripting engine. The advisory and reader upgrade belong to the release dependency checks. [PDF.js advisory](https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j)

## Measurements

The production history measurement begins at navigation to Weekly Review and ends at the first visible saved review. The look-back measurement begins before starting a review and ends when its habit statistic appears. Both include browser rendering and Playwright polling. The fixture contains 200 completed reviews, 1,000 synthetic notes, and 5,000 check-ins.

The runs used production implementation `5a2025bf`, Node 24.22.3, Chrome 156.0.8078.47, and Ubuntu 24.04.5 on an Intel Core i5-11300H. The viewport was 1280 × 720 CSS pixels.

| Run | First history rows | Look-back |
| --- | ---: | ---: |
| 1 | 394.6 ms | 1,362.9 ms |
| 2 | 436.1 ms | 1,133.8 ms |
| 3 | 432.1 ms | 1,029.5 ms |

After building, run `liminal_review_perf=1 npm run test:e2e -- --project=production tests/e2e/review.spec.ts --grep '@performance' --repeat-each=3 --workers=1`. Set `liminal_browser_executable` to the Chrome binary to match these runs.

## Files

- [Review screens and history](../../src/features/review/review-screen.tsx), [guided steps](../../src/features/review/review-editor.tsx), and [look-back data](../../src/features/planning/progress-summary.ts)
- [Review repository](../../src/features/review/review-repository.ts), [autosave](../../src/features/review/use-review-autosave.ts), and [Dexie migration](../../src/db/database.ts)
- [Browser tests and benchmark](../../tests/e2e/review.spec.ts), [mock Coach tests](../../tests/e2e/coach-mock.spec.ts), [backlog](../backlog.md), and [ADR 013](../adr/013-weekly-review.md)
