# Liminal Build backlog

[Milestones](02-plan.md#four-week-milestone-plan) · [Architecture](architecture.md) · [Design system](design-system.md)

Sizes are solo Build timeboxes including tests. S is half a day, M is one day, and L is one and a half days. B1, B2, B3, and B4 allocate 5, 5, 4.5, and 2 days respectively, with half a day left for B3 integration. Recheck estimates after the PDF and backup spikes. The final three working days remain reserved for release stages.

## Epic · Foundation

| Story | Status | Milestone / size | Acceptance criteria | Required tests |
| --- | --- | --- | --- | --- |
| F1 · Scaffold and CI | Implemented, hosted CI pending | B1 / L | The first PR adds npm scripts, strict TypeScript, format and lint checks, Vitest, and a production build smoke test. GitHub Actions runs all checks and Playwright on pull requests. | Verify a passing CI run, a deliberate failing check on the feature branch, and the production Playwright smoke test. |
| F2 · Navigation and themes | Done | B1 / L | The shell has a labeled, responsive navigation with visible focus, current-route state, and missing-route recovery. Light, Dark, and System apply across the shell and persist. | Component tests for navigation and theme behavior. Playwright keyboard and narrow-layout tests. Axe in both themes. |
| F3 · Local workspace and first run | Done | B1 / M | A new workspace opens onboarding and offers Start writing and Restore a backup. Start writing lands in the Notes area and preserves a requested deep link through onboarding when appropriate. Opening storage with existing data uses that workspace. | Unit tests for initial schema and defaults. Playwright fresh-profile and reopen flows. Simulate storage failure. Complete note and restore targets in N1 and D3. |
| F4 · Install and offline | Done | B1 / M | A repository-subpath build supports direct hash links, an installable manifest, and offline reload after caching. Updates activate after pending edits are saved. | Playwright subpath reload and offline smoke test. Verify manifest scope and an update using two production builds. Manually confirm installability in Chrome and Edge. |

See the [B1 verification record](evidence/03-build-m1.md).

## Epic · Reading, notes, and goals

| Story | Milestone / size | Acceptance criteria | Required tests |
| --- | --- | --- | --- |
| N1 · Write and link a note | B2 / L · Done | Create a note from the shell or Notes, format it with the supported marks and lists, optionally link a goal, and see honest save status. The note reopens with the same content. Deleting it requires confirmation. | Component tests for toolbar labels and save states. Unit tests for document schema, save conflict, and goal link. Playwright create, edit, reload, delete, and offline edit. Observe the first-note timing task. |
| N2 · Set a goal | B2 / S · Done | Create or edit a titled goal with a local due date. Complete and reopen it. Goal detail shows linked notes, and adds habits when P1 is available. | Unit tests for status and date rules. Playwright create, edit, and reopen a goal with linked content. |
| N3 · Import and read a PDF | B2 / L · Done | An unencrypted text PDF within the limit opens locally with page and zoom controls. Unsupported, oversize, and quota-failing files leave the existing library intact. Removing a PDF confirms the action and reclaims its bytes. | Unit tests for metadata and blob transactions. Playwright read, reload offline, and handle unsupported input. Measure 20 MB first-page time and test deletion and renderer cleanup. |
| N4 · Convert a highlight | B2 / L · Done | Save a pointer selection or keyboard-selected text range and create one note containing the quote with a source link. Repeating the command reopens that note. After source removal, the note retains the title, page, and excerpt. | Unit tests for anchors, deduplication, and deletion fallback. Playwright highlight, send to note, follow the source link, and repeat using the keyboard text panel. |

The [Notes evidence entry](evidence/04-build-m2-notes.md) records N1 and the Notes portions of search and the command palette. The [Library evidence entry](evidence/05-build-m3-library.md) records N3, N4, and the Library portions of search and the command palette. The first-note usability sessions remain part of release validation.

## Epic · Progress and review

| Story | Milestone / size | Acceptance criteria | Required tests |
| --- | --- | --- | --- |
| P1 · Log habits and view streaks | B3 / M · Done | Add and edit named habits in one sheet, link a goal, toggle check-ins, and correct earlier dates. Show the current streak without counting future days. | Unit tests for streak boundaries, daylight-saving dates, uniqueness, and corrections. Playwright add, toggle, and reload offline. |
| P2 · Use the weekly calendar | B3 / S · Done | Browse Monday-start weeks and select a day. Show due goals, check-ins, and single-day study entries. Allow study entries to be created, edited, or deleted. | Unit tests for week-date mapping and projections. Playwright browse weeks and manage one entry in desktop and narrow layouts. |
| P3 · Save a weekly review | B3 / L · Done | Use a guided weekly flow, recover a local draft, choose optional focus goals and a next action, and save a completion snapshot. Open, reopen, or delete saved reviews. | Unit tests for dates, migration, drafts, and snapshots. Browser catch-up, skip, resave, delete, and offline flows. |
| P4 · Review history, trends, and reminders | B3 / M · Done | Page through older weeks, open a past date, show eight weeks of habits and goal progress, and use the chosen reminder day or snooze. | Verify history pagination, chart and data table, local midnight, configurable reminders, reflow, accessibility, and a populated history measurement. |
| P5 · Review handoffs | B3 / M · Done | Save one structured note per week, export Markdown, and open an unsent date-only Coach prompt. Allow explicit next-week study tasks. | Unit note deduplication and export tests. Browser note, Calendar, download, and mock Coach preview and privacy checks. |

The [Goals, Habits, and Calendar evidence entry](evidence/06-build-m4-goals-calendar.md) records N2, the P1 habit workflow in a list, and P2. The [Sheets evidence entry](evidence/07-build-m5-sheets.md) records completion of the editable habit table in P1 and the Sheets search and palette additions. Milestone 9 gives Habits its own navigation entry and adds a separate spreadsheet catalog. Goals and habit titles continue to appear in local search and the command palette.

## Epic · Find and recover

| Story | Milestone / size | Acceptance criteria | Required tests |
| --- | --- | --- | --- |
| D1 · Search across the workspace | B3 / S · Done | Search locally across the fields listed in the MVP. Group matches, open the matching record, show useful copy for zero results, and keep query text out of URLs. | Unit tests for match normalization and grouping. Playwright search and follow deep links offline. Measure warm search on the synthetic corpus. |
| D2 · Use the command palette | B3 / S · Done | Open with Ctrl+K, Cmd+K, or the launcher. Filter commands, navigate with keys, create a note, and close with focus restoration. | Testing Library keyboard and focus tests. Playwright use navigation and New note commands from different routes. Axe on the open overlay. |
| D3 · Export and restore a backup | M8 / L · Done | Export a checksummed workspace ZIP, with original PDFs optional and Coach conversations opt-in. Verify and preview it offline, offer a safety copy, and confirm replacement. Preserve active data when validation fails or replacement is cancelled or interrupted. | Validate files and references, migrate older schemas, preserve every portable table and PDF hash, and test failure injection, concurrent tabs, offline use, and both regular and streamed downloads. |
| D4 · Find backup and receive a reminder | M8 / S · Done | Offer both palette commands and show a dismissible reminder on Today and Settings after 14 days when the workspace has data. Keep the reminder and last backup date on the device. | Test the clock boundary, successful and cancelled export dates, snooze and disable, mobile reflow, keyboard flow, and axe in both themes. |
| D5 · Erase local data | M8 / M · Done | Offer a safety copy, require typed confirmation, remove the app's local data and cached assets, and return to first run. | Test the confirmation guard, fresh workspace, and removal of the app's local state. |

## Epic · Growth Coach and integration

| Story | Milestone / size | Acceptance criteria | Required tests |
| --- | --- | --- | --- |
| C1 · Offline prompts and human help | B4 / S · Done | Show practical prompts, a transient local reflection draft, and a persistent help entry. For detected crisis language, surface reviewed human-help guidance and prevent a provider call. Show guidance while offline and when no region or key is selected. | Unit tests for direct and indirect crisis phrases, everyday study language, and regional fallback. Playwright initial use, no key, offline help, and zero requests. |
| C2 · Settings, consent, and streaming | B4 / M · Done | Allow provider setup in the gated experience. The key remains in tab memory, each category starts off, and the preview enumerates the exact content and endpoint. The mock streams, stops, retries, regenerates, and reports failure. Clear chat removes local history. Reply actions copy text or open a confirmation for an existing note or a new goal. | Unit tests for context filters, confirmation invalidation, endpoint checks, SSE chunking, cancellation, and storage exclusions. Playwright with the mock for preview parity, successful and rejected requests, abort, regeneration, key handling, and explicit note and goal handoffs. Verify no outbound traffic in the production Coach. |
| C3 · Integrate the release candidate | B4 / S | All planned modules can be reached from their documented entry points. The public build exposes offline coaching and explains live availability. Verify the CI artifact, backup progress, and the connected workflow with no network access after precache. | Run CI, a production network capture, all-mode axe smoke tests, and the connected-workflow Playwright check. Record whether the live gate has enough evidence for reconsideration. |

## Epic · Spreadsheet grid

| Story | Milestone / size | Acceptance criteria | Required tests |
| --- | --- | --- | --- |
| S1 · Separate Habits | M9 / S · Done | Move Habits and its check-in table to dedicated navigation and preserve old links and stored check-ins. | Existing habit suite plus legacy hash and Pages path aliases. |
| S2 · Store and recover sheets | M9 / L · Done | Add transactional sparse spreadsheet storage, v8 migration, archive and Trash, older backup compatibility, and erase integration. | Migration, batch rollback, revision conflicts, delete, older restore, full archive round trip and large backup benchmarks. |
| S3 · Create and edit a worksheet | M9 / L · Done | Provide a searchable catalog, four starter templates, row and column operations, keyboard navigation, clipboard, formatting, undo and redo, sort, filter, and find. | Domain, catalog, grid and browser tests including keyboard use, mobile, both themes, offline and virtualized scrolling. |
| S4 · Exchange CSV and Markdown | M9 / M · Done | Import asynchronously with delimiter and header handling and type preview. Offer protected CSV with optional BOM and Markdown downloads. | Parser and exporter units, preview tests, browser import and download, and large CSV benchmarks. |
| S5 · Save and connect sheets locally | M9 / M · Done | Recover immediate reloads, preserve overlapping drafts, link from goals or habits, and search titles in the palette and workspace. Keep sheet data out of Coach. | Browser rapid reload, concurrent tabs, removed links, direct Pages paths, and Coach context and request privacy regression test. |

See the [Milestone 9 evidence](evidence/11-build-m9-sheets-grid.md). Milestone 10 adds formula calculation. Charts remain future work.

## Epic · Spreadsheet formulas

| Story | Milestone / size | Acceptance criteria | Required tests |
| --- | --- | --- | --- |
| S6 · Calculate local formulas | M10 / L · Done | Evaluate supported expressions in a bounded interpreter, recalculate affected cells, report errors and cycles, and keep results current on the device. | Lexer, parser, function registry, propagation, clock, cycle, long chain, limits, fuzz, and performance. |
| S7 · Edit formulas and preserve references | M10 / L · Done | Provide a formula bar, completion, help, visual reference cues, keyboard fill, and correct transformations on structural or clipboard changes. Sorting keeps stored addresses. | Reference rewrite and clipboard units, component interactions, keyboard and pointer browser flows, history, and axe. |
| S8 · Keep old sheets compatible | M10 / M · Done | Preserve v8 sheets and archives, keep CSV literal by default, and export calculated or protected raw values. | Database migration, v8 restore, v9 round trip, workbook and CSV modes, and browser backup flows. |
| S9 · Verify the formula worker | M10 / M · Done | Refresh formulas without stale values, keep screen and keyboard use responsive, and keep sheet data out of Growth Coach. | Mock-provider privacy regression, browser diagnostics, mobile and offline checks, Pages smoke, and a 5,000-formula benchmark. |

## Definition of Done

- The story meets its acceptance criteria through its normal entry point and stays within the MVP.
- Required tests pass, including failure cases and supported existing data. The branch passes formatting, lint, strict type checking, unit and component tests, production build, and relevant Playwright and axe checks.
- Primary actions work with keyboard and assistive technology, including focus and status feedback. Review both themes and narrow layouts.
- Offline and storage behavior is verified. No workspace content leaves the browser without the approved coach flow.
- The feature PR describes the change, dependencies, and verification. Link relevant evidence and document visible or operational changes.
- Resolve known defects within the shipped scope and recheck the fix before release.

## Bug-prevention checklist

- Check empty, loading, success, error, disabled, and recovery states. Remove controls without an action and preserve pending input on recoverable failures.
- Exercise first run, reload, offline use after precache, service-worker update, and online-only coach behavior.
- Use the keyboard for the entire workflow, including dialogs, focus return, editor, and PDF text selection. Verify screen-reader labels and announcements.
- Verify the local dates, persistence, links, and migrations of existing records. Test concurrent edits, failed saves, quota, corrupt imports, and interrupted restore where relevant.
- Check permissions and outgoing requests, with synthetic data and mock credentials. Confirm zero console errors and no unhandled rejections in release workflows.
