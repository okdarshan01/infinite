# Liminal architecture

[Product plan](02-plan.md) · [Backlog](backlog.md) · [Architecture decisions](adr/README.md)

## Stack and deployment

| Concern | Selection |
| --- | --- |
| Client | Vite, React, TypeScript in strict mode, and React Router. Use npm with a lockfile and pin one supported Node LTS line in Build. |
| Persistence | Dexie over IndexedDB for all persistent workspace data and preferences. Use browser Cache Storage only for public app assets and in-memory state for the coach key. |
| Editors and reader | TipTap with a small extension set for note documents. Use `pdfjs-dist` with a same-origin worker for PDF rendering and the text layer. |
| UI | Plain CSS, CSS variables for tokens, and CSS Modules for feature styles. Self-host font files and licenses. Use native HTML controls where practical. |
| Quality | Vitest and Testing Library for unit and component tests, Playwright for browser workflows, axe for automated accessibility, and ESLint and Prettier for style and static checks. |
| Offline and hosting | Installable PWA using `vite-plugin-pwa` and its Workbox-generated service worker. Use GitHub Pages for the static artifact and GitHub Actions for CI and deployment. |
| Backup | `@zip.js/zip.js` for the streamed archive writer and seekable reader. |

The requested stack is unchanged. The PWA build plugin and archive library support requirements that would otherwise need custom cache or archive code. Review shipped size, license, and maintenance for both during B1. Follow the [Vite PWA guide](https://vite-pwa-org.netlify.app/guide/) and [zip.js documentation](https://github.com/gildas-lormeau/zip.js).

Use React Router's `HashRouter` and source the Pages base `/liminal/` from `app.config.ts`. A URL such as `/liminal/#/notes/abc` requests only `/liminal/` from Pages, so reloads work without server rewrites. The build copies `index.html` to `404.html` so an address such as `/liminal/notes/abc` can also open the app. The app moves the path and query into the fragment with a same-origin history update before mounting the router. Unknown routes show Liminal’s recovery view. Keep the PDF worker, supporting assets, fonts, icons, manifest, and service worker under the same base. [App base](../app.config.ts), [routing decision](adr/002-static-routing.md)

CI begins on the first Build PR. Install with `npm ci`, then check formatting, lint, strict types, Vitest, the production build, and Playwright with axe. Publish failure traces using synthetic data. The early preview deploys checked static artifacts from pushes to `main` or a manual run on `main`. A separate job verifies the published URL. Give Pages write and OIDC permissions to the deploy job only. The formal Ship stage still requires a versioned release, release notes, and full release checks. [Deployment guide](deployment.md)

## Source layout and ownership

| Path | Responsibility |
| --- | --- |
| `src/app/` | Entry point, hash routes, shell, app-level providers, and the install and update UI. |
| `src/features/notes/`, `sheets/`, `habits/`, `library/`, `goals/`, `calendar/`, `review/` | Module routes, views, domain queries, and use cases. Library owns PDF parsing and highlight anchors. |
| `src/features/coach/`, `search/`, `settings/` | Coach adapter, policy, and chat UI. Local search and command definitions. Settings, backup controls, and recovery entry points. |
| `src/db/` | Dexie tables and versions, typed repositories, workspace generation, and transactions spanning modules. |
| `src/backup/` | Format codecs, validators, and archive readers and writers. |
| `src/shared/ui/`, `src/shared/lib/`, `src/styles/` | Accessible primitives, pure date and text utilities, global tokens, and base styles. |
| `public/` | Self-hosted fonts and licenses, icons, manifest assets, and required local PDF support assets. |
| `tests/e2e/`, `tests/fixtures/` | Browser tests and synthetic fixtures. Keep focused unit and component tests alongside the code under test. |
| `.github/workflows/`, `docs/` | CI and deploy workflows, project documents, ADRs, and evidence. |

Feature views call feature use cases and typed repository APIs. Shared modules and the database layer never import feature views. Cross-feature operations such as converting a highlight into a note use an explicit use case with a database transaction. React component state holds drafts and transient interaction state. The URL holds only navigation, opaque record IDs, and dates. Use React context for shell concerns such as theme and palette. Dexie live queries expose persistent snapshots. Pending edits remain explicit until committed. Derive streaks, review summaries, and the local search index from records. Use no external state store.

Workspace writes use short Dexie transactions and check the active workspace generation and, for editable records, the observed revision. On a conflict, preserve the user's draft and offer to reload or copy it. Coordinate workspace mutations through one workspace Web Lock across tabs. Export takes an exclusive snapshot lock, pausing writes with a visible status until completion or cancellation. Restore stages independently and takes the same lock when activating the new generation, after any pre-restore export has finished. A tab with a stale generation must refresh before saving again. Use the [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API).

## Local data model

Data schema starts at version 1. Workspace records use a generated workspace ID plus an opaque entity ID. Scope the primary key and all secondary indexes to the workspace. Store timestamps in UTC and local calendar dates as `YYYY-MM-DD` strings captured in the learner's calendar when a record is created or due. Calculate week ranges and streaks using calendar arithmetic without converting day keys to UTC. Store `createdAt` and `updatedAt` and an edit `revision` where applicable. Fields below describe the planned logical schema.

| Entity | Fields, constraints, and access |
| --- | --- |
| Workspace generations | `workspaceId`, state (staging, active, retired), created time, workspace revision that advances on each mutation. Device metadata has one active workspace pointer. Staging is invisible to normal repositories. |
| Notes | `noteId`, title, TipTap `bodyJson`, derived `plainText`, `createdOn`, optional `goalId`, optional source with `itemId`, `highlightId`, original PDF title, page, and quote. Index by goal and updated time. A unique lookup for notes with a live `highlightId` makes conversion idempotent. |
| Habit container | `sheetId`, title, kind `habits`, ordered habit definitions with `habitId`, title, description, optional `goalId` and resource links, start and end dates, effective-dated schedules, and active or archived status, and a frozen-header preference. Maintain one habit sheet per workspace. Archived habits retain prior logs. |
| Spreadsheets | `sheetId`, title, description, workspace tag IDs, ordered column definitions, row count, freeze-first-row flag, archived state, optional Trash timestamp, timestamps and revision. Each definition contains a stable column ID, heading, width and type hint. |
| Spreadsheet rows | Sparse records keyed by workspace, sheet and zero-based row. Each record maps stable column IDs to original text and optional explicit formatting. A `literal: true` marker preserves legacy and imported text. Other values beginning with `=` are formulas. |
| Habit logs | `sheetId`, `habitId`, `localDate`, state (completed or skipped), optional note, and the exact time the check-in was written. The compound key prevents duplicate habit days. A missing row leaves the day open until it ends. Index by workspace date and habit. Reject future check-ins. |
| Library items | `itemId`, display title, optional author, original filename, `blobId`, byte length, SHA-256, small cover Blob, page count, reading status and progress, saved page and zoom, tags, and added and opened timestamps. Library and Notes share workspace tags. Query catalog metadata without reading original PDF bytes. |
| PDF blobs | `blobId`, original `Blob`, byte length, media type. One blob per library item. Commit metadata and blob together after validating the file. Delete both together and cascade related highlights. |
| Highlights | `highlightId`, `itemId`, one-based page, selected quote, normalized page-text range, optional normalized page rectangles, named tone, optional comment, and a canonical note reference. Index by item and page. Reconstruct the keyboard-selected highlight from the same page text map. If an anchor cannot be matched, show the quote and page with a clear fallback. |
| Goals | `goalId`, title, optional description and start date, required due date, horizon, area, one optional parent, status, completion day, progress mode, and resource links. Index by due date and status. Reopening clears the completion day. |
| Goal milestones | `milestoneId`, `goalId`, title, position, and completion. The goal and checklist changes commit together. |
| Calendar items | `calendarItemId`, title, local date, and optional details for a single-day study entry. Index by date. Goal deadlines and habit checks are projections from their source records. |
| Weekly reviews | `weekStart` is a local civil date. One record per Monday per workspace, with an opaque ID, editable revision, optional answers and energy, at most three focus goals, draft or completed status, and completion time. Derive the draft look-back from that week’s activity. A completed review stores numeric aggregates and focus-goal labels taken at completion. |
| Coach messages | `messageId`, `turnId`, role, text, state (complete, stopped, failed), and created time. One local conversation, ordered by time and ID. Keep current streamed text in memory and save terminal messages. Recover a submitted turn left without a reply by showing it as interrupted. Clear chat deletes its records. |
| Workspace settings | Single versioned settings record for onboarding completion and workspace preferences. Settings restored from a backup cannot enable provider access or grant consent. |
| Device settings | Theme (system, light, dark), last completed backup time, optional region chosen for help, optional provider origin, path and model, and allowed context categories. Each category starts off. Connection and consent stay on the local device and are excluded from the backup. Credentials never enter IndexedDB. |

A note retains a human-readable PDF title, page, and excerpt if its linked highlight or PDF is deleted. Clear the live references in the same deletion transaction so Notes, Search, and Review never link to removed records. Keep this snapshot when backing up. Verify imported references and keep user-visible labels separate from opaque IDs.

Schema version 2 adds workspace-scoped folders and tags, plus a note's folder, tag IDs, pin, archive, and Trash fields. The migration initializes organization fields on v1 records and preserves content, links, and revisions. The note record in IndexedDB is authoritative. While a write is pending, the editor keeps a transient checkpoint in the current tab's session storage for immediate reload recovery. It clears that checkpoint after confirmation from IndexedDB.

### Schema evolution

Declare Dexie versions explicitly. Retain shipped upgrade steps and use short transactional upgrades with deterministic defaults. Validate imported note JSON against the enabled TipTap schema and regenerate derived plain text and indexes. Test upgrades from populated fixtures at each supported version, including interrupted or failed upgrades and data created with optional fields absent. On upgrade failure, preserve existing data and expose retry and recovery instructions. Prompt older tabs to close or refresh if they block an upgrade. Version the backup format independently and up-convert supported older backups in staging. Reject unknown future versions with an actionable message. Follow the [Dexie design notes](https://dexie.org/docs/Tutorial/Design) and [TipTap document content reference](https://tiptap.dev/docs/editor/api/commands/content/set-content).

Dexie v3 adds a workspace-scoped PDF hash index and an item index for highlights. The upgrade initializes Library tags, reader fit mode, progress, and highlight tones on older records. Existing PDF blobs and note revisions are preserved. The import transaction rechecks duplicates and commits metadata with the original Blob. Device-only preferences store the catalog view, continuous scrolling, soft surround, and storage-persistence outcome.

Dexie v4 adds goal milestones and the per-habit index. It migrates existing habit definitions to daily schedules, preserves check-in date keys and timestamps, and gives earlier calendar entries an all-day event type. Existing goals keep their status and dates. Outbound links to notes and PDFs retain a display label if the target is removed. Removing a goal clears its references from notes, children, and linked habits in the same transaction.

Dexie v5 adds a frozen-header preference to the existing habit sheet. It leaves older habits, check-in states, and date keys intact.

Dexie v6 resets previously unused provider and consent preferences to unapproved defaults and records first-use Coach notice acknowledgement on the device. It preserves the help region and existing workspace records, including Coach messages.

### Habit table

The Habits check-in table projects one Monday-start week over the existing habit definitions and sparse check-in records. Its fixed columns show the habit and linked goal, seven local dates, and the current streak. Empty dates allocate no records. Rendering keeps only the visible rows and a small buffer in the document. The list, table, and habit detail routes use the same Dexie data.

Range edits apply to editable dates in a single transaction. Tab-separated paste accepts check-in states within the table and rejects unsupported or out-of-bounds values before writing. Each change checks the last observed state, note, and timestamp before committing. Undo and redo keep 20 steps in the table session and restore the original check-in values and timestamps. CSV and Markdown exports contain the displayed week's check-in states, habit names, and linked goal names. CSV defaults to escaping formula-like text. Habit check-ins remain in their existing tables. The old `/sheets` and habit deep links redirect to Habits.

### Spreadsheet persistence

Dexie v8 adds the `spreadsheets` metadata and `spreadsheetRows` stores without rewriting previously shipped tables. The row compound key is `[workspaceId+sheetId+row]`. Empty rows and untouched cells allocate no records. Explicit formatting counts as cell content. Stable column IDs let a column move by changing metadata alone. Each edit transaction checks the active workspace and observed sheet revision and writes only changed row records. The history holds up to 30 reversible edits and is scoped to the current editor.

The sheet editor debounces saves and checkpoints changed rows in the current tab for immediate reload recovery. Flush pending edits at blur, navigation and page visibility changes. Idle tabs follow committed revisions. On a conflicting save, the editor keeps the draft and offers a copy. A browser quota or unavailable tab recovery storage surfaces a retry or recovery message. The catalog opens from `/sheets/all` to preserve the old bare `/sheets` bookmark. Existing habit IDs still resolve to Habits, and spreadsheets have stable `/sheets/:sheetId` URLs.

CSV parsing and type inference run in a same-origin worker. The editor virtualizes rows and columns with an overscan buffer, sticky headers and optional first-row pinning. Limits are 5,000 rows, 50 columns, 20,000 characters per cell, and 16 MiB per CSV input. V9 adds the per-cell literal marker without changing raw strings or spreadsheet IDs.

Search, the palette, and local title/count summaries read only spreadsheet metadata. Sheet titles, counts, and cell values cannot be shared with Growth Coach. The product may reconsider this privacy boundary later. Goals and habits store labeled links so a missing spreadsheet preserves a readable association.

### Formula calculation and compatibility

A bounded tokenizer and parser build an expression tree. The evaluator reads only same-sheet cells, a finite function registry, and the shared calendar clock. A same-origin worker receives height, column IDs and type hints, changed sparse rows, and the clock snapshot. It receives no workspace provider, database handle, other sheet, or network destination. React renders formula values as text. The same function registry supplies help and completion. [ADR 017](adr/017-sheet-formulas.md)

Store raw inputs only. A new worker computes results when a sheet opens and keeps results in memory. Incremental messages carry row patches. A tiled reverse range index identifies affected formulas without scanning unrelated inputs. An iterative strongly connected component walk orders updates and identifies cycles. A reply is displayed only for the current input snapshot. TODAY and NOW refresh at local midnight and on open from the shared day source. Dates used as numbers count days from 1899-12-30. NOW includes the local time fraction. In the production benchmark a 5,000-formula sheet opened in 946 ms, and its 5,000-formula dependency chain recalculated in 170 ms. [Milestone 10 benchmark](evidence/12-build-m10-formulas.md#performance)

V9 marks existing cells beginning with an equals sign or apostrophe as literal. This migration also runs for v8 backups and older tab drafts. It preserves exact stored text and formatting. Editing the raw entry or choosing Calculate as formula opts a preserved equals entry into calculation. A leading apostrophe in a new entry displays the following characters as text.

Insertions and deletions update references on the edited axis, including locked references. Insertions before a target shift it and insertions inside a range expand it. Deletions shrink a referenced range and leave `#REF!` when a targeted cell or entire range is removed. Moving a row or column follows a single referenced cell to its new coordinates. Ranges enclose all originally referenced surviving rows or columns after a move. Copy and fill translate only unlocked axes. Cut and paste preserve the moved cell’s raw formula and leave other formulas’ addresses unchanged. Sorting and filtering are transient views and calculate against stored addresses. Undo and redo restore the exact raw inputs and structure of the previous edit.

Bound formulas to 2,000 characters, 64 levels or operators at one level, 10,000 cells per range, a 20,000-character result, and 1,000,000 work units for dependency indexing and evaluation. Large or malformed expressions return a cell error. A formula may produce a date, number, Boolean, text, blank, or a defined error. CSV imports keep equals-prefixed data as text by default and expose an opt-in. CSV exports calculated values by default, with formulas-as-text optional. Markdown uses calculated values. CSV’s safe-export option applies to both modes.

### Dates, schedules, and streaks

- Store goal dates, habit days, and calendar dates as civil day keys. Gregorian arithmetic handles week boundaries, month lengths, and leap years without elapsed-time division. The shared day source detects the next local midnight and rechecks when the app regains focus or the time zone changes. Traveling leaves saved day keys intact. Timed study entries record the chosen wall-clock times within their saved day. Audit and edit timestamps record exact instants.
- For daily or weekday habits, consecutive completed scheduled days count toward a streak. Explicit skips and unscheduled days leave it intact. A past scheduled day without a check-in breaks the streak. The current day stays open until midnight. Correcting a past check-in recalculates the streak.
- For flexible weekly habits, count consecutive Monday-start weeks that met the target. The current week stays open until its last day ends. Calendar’s device preference can start the display on Sunday. It leaves the weekly targets and streak boundaries intact.
- Schedule edits keep the old rule for past days and the current day. Apply changes tomorrow, or next Monday when either rule uses a weekly target. Starting a habit in the future allows edits to its initial schedule before it begins.
- The pure progress summary accepts explicit records, a date range, and time zone. It returns numeric progress, streaks, overdue counts, and totals for notes and PDF activity. It contains no titles, identifiers, notes, or passages and makes no network calls.

### Weekly Review persistence and activity

Dexie v7 migrates any older review into a draft, preserving its text and timestamps. A workspace-scoped checkpoint table holds unfinished changes until the debounced save commits. Checkpoint and authoritative writes preserve the same review identity and observed revision. Completion captures activity in the same transaction. Reopening keeps the writing and recomputes the draft look-back. A second completion replaces the earlier snapshot.

The review uses explicit recorded activity and the existing habit schedule and streak rules. Calendar has no attendance record. Its event metric counts past scheduled events. Notes and PDFs contribute through their available metadata, and older records have limited timing detail. A source note stores the week of its review for deduplication. Its body and the body of an explicit duplicate are excluded from search matching and search previews.

Reminder day and snooze preferences are device settings. A user-requested snooze can surface the original review once the next day. The Coach handoff opens the existing composer with a date-only prompt. Reflection text stays out of automatic context and review search. An excerpt can still be selected manually from an explicitly saved note within the existing Coach permissions and confirmation flow.

## Backup and large PDFs

Export a standard `.liminal.zip` archive with `manifest.json`, one JSON file per portable data area, and `files/` for PDF originals and covers. The manifest lists counts and SHA-256 digests. Exclude device settings, provider credentials, and transient checkpoint data. Coach conversations are a separate choice and default off. Show the archive's contents and privacy implications before export. Export uses a consistent snapshot and updates the last backup time when the writing stream closes or the Blob download is prepared. [Format specification](backup-format.md)

Process PDF entries sequentially. Use Blob inputs and stream the ZIP to a user-selected file where `showSaveFilePicker` is available. Use a 128 MiB buffered download limit elsewhere. Cap a PDF at 50 MiB and aggregate uncompressed workspace export content at 512 MiB, including a 16 MiB cap for structured records. Apply workspace limits when adding data so a supported-sized backup remains possible on the target browsers. Use actual decompressed byte counts during restore as well as archive metadata limits. Accept only the declared layout and allowed paths, with no duplicate entries, and verify archive checksums. Use bounded reads with a seekable File for ZIP import and write one original PDF Blob at a time. Reject archives with invalid records, references, sizes, or file types. Follow the [zip.js reader documentation](https://github.com/gildas-lormeau/zip.js/blob/master/docs/classes/ZipReader.md) and [file picker documentation](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker).

Validate the complete archive offline before any workspace write. Apply existing schema migrations in memory, show the comparison, and offer a safety backup by default. After confirmation, stage into a new generation and verify the active generation and revision. Switch the active pointer and states in one transaction. If the revision changed, require a refreshed confirmation. Reset Coach connection and consent, clear the session key, and notify other tabs to pause writes and refresh on commit. Startup can clean abandoned staging and retired rows under the same lock. Staging can require room for both copies. A failed or interrupted import leaves the previous active workspace available unless the pointer transaction already committed.

The PDF viewer fetches one locally stored Blob at a time and transfers a byte buffer to its bundled worker. Render the current and adjacent pages lazily with bounded canvas size, cancel obsolete tasks, and release buffers and render surfaces when leaving the reader. Keep text selectable and provide a keyboard-operable page text panel. Store no base64 PDF copies. Follow the [PDF.js API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html).

## Growth Coach

Growth Coach supports learning routines, study goals, and reflection. It presents itself as a growth coach and directs requests for therapy, diagnosis, or treatment toward qualified human support. Offline prompts, a local reflection draft, and help work with no provider or key. The offline draft lives in tab memory and survives a visit to Coach settings.

1. **Provider boundary.** A small adapter interface accepts a request, yields typed text and completion events, and supports cancellation. Its OpenAI-compatible implementation posts to a configured Chat Completions endpoint and reads streaming server-sent events. Compatibility requires the chat request and streaming shape, browser-permitted CORS for the Pages origin and authorization header, and documented permission for browser-based user-owned credentials. The OpenAI service's own key guidance rules out making it the built-in browser provider. There is no default live endpoint. Follow [OpenAI's API key guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).
2. **Key and destination.** Accept a key only into a tab-session memory field and clear it on reload, disconnect, or provider change. Use it only in the chosen provider's authorization header over HTTPS. Validate the endpoint, block redirects, omit cookies and referrers, and never put secrets in logs, backup, service-worker caches, browser storage, or URLs. Show the chosen destination and explain possible provider retention and charges.
3. **Explicit context.** Start with every category disabled. The context builder offers only approved goals, computed streak summaries, and selected note excerpts, subject to a size limit. The user can remove each item. Recent conversation text is a separate opt-in. A single-use send confirmation previews the exact content, including the typed message and any approved history, model, and provider. Rebuild the preview if either the destination or content changes. No automatic note or PDF attachment. Treat imported content and workspace excerpts as untrusted text. The coach has no tools, write access, or external browsing.
4. **Stream behavior.** Parse chunk boundaries, stop on abort, handle timeout, offline, authentication failures, rate limits, malformed events, and partial responses. Render plain text and save a partial reply only with a visible stopped status. Require explicit retry and a fresh preview. Keep token announcements batched so screen readers can use the composer while a response is arriving.
5. **Crisis handling.** Check newly submitted reflection and chat text locally before any live request, even without a key. Pause normal coaching on detected crisis language and show reviewed, supportive copy that guides the learner to human help. For immediate danger, direct them to local emergency services and encourage contacting a trusted person nearby. Use verified regional resources selected by the learner and a maintained crisis-resource directory for an unknown region. Keep a help entry visible independently of detection. Use app-owned resources rather than model-generated contact details. Test direct and indirect language, ordinary study phrasing, unknown region, offline access to guidance, and provider outages. Limit live rollout to languages for which the crisis path is reviewed. Follow [NIMH guidance on connecting people with help](https://www.nimh.nih.gov/health/publications/5-action-steps-to-help-someone-having-thoughts-of-suicide).
6. **Release gate.** Live access remains off in the month-one public build by default. Review evidence for browser compatibility and provider terms, zero unapproved outbound data, key handling, tested crisis responses, current resources, and the passing core workflow before proposing activation. All automated and project-run manual tests use a mock provider and synthetic data. The mock can stream, delay, fail, and abort. It runs in a separate Playwright build on its own local origin. No real key is required in this project or CI.

## Security and privacy

- Workspace data stays in the current browser profile. Explain eviction, quota, shared-device access, and the plaintext contents of backups. Request persistent storage when supported and keep export available where data can still be read.
- Review the Pages origin before shipping. Repository subpaths on one origin share browser storage access. Keep the published workspace database and write lock names stable across the rename. Use a Liminal-scoped precache and a dedicated Pages origin if the default origin hosts pages outside the project's trust boundary. [Same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy)
- Serve and precache only same-origin versioned app assets. Verify the precache includes lazy feature chunks, the PDF worker, and required support files. Keep coach responses, user data, and remote resources out of caches. Prompt for updates after pending edits are saved, then reload. The next version must be able to read existing data. Static hosting still receives ordinary asset requests.
- Apply a restrictive static content security policy compatible with locally bundled workers and fonts. Allow HTTPS connections in the browser policy only as needed for the optional configurable adapter, and enforce the exact consented destination in that adapter. Ship the deferred build with same-origin connection policy. Keep workspace content out of URLs, logs, telemetry, and crash reporting.
- Treat backups, note documents, PDFs, and model output as untrusted. Validate structured data, use React text rendering, restrict editor nodes and marks, disable PDF scripting, and gate links that leave the app. Self-host fonts and worker assets. Audit dependencies and test release builds with a network capture.

## Performance budgets

Use the [reference protocol](02-plan.md#validation-before-release), a production build, and synthetic data. Report measured results with the browser and build identifiers.

| Measure | Budget and method |
| --- | --- |
| Initial shell | At most 180 KiB gzipped JavaScript before lazy feature routes and at most 120 KiB of initial web fonts. First interactive shell within 2 seconds on a cold load at 10 Mbps and 50 ms round-trip latency. Record browser traces. |
| Note persistence | Save within 1 second of the last edit in at least 19 of 20 edits, including debounce time. Render pending and failed saves truthfully. |
| PDF reader | First readable page of an imported 20 MB text PDF in under 2 seconds on 9 of 10 fresh page loads in each target browser. Keep at most three rendered page surfaces alive, with a resolution cap and cancellation for obsolete pages. |
| Local search | Render results within 150 ms of input for at least 19 of 20 queries on a warm index with 1,000 synthetic notes and 100 additional records. Load PDF metadata without opening file blobs. |
| Backup | Retain at most one PDF's bytes at a time beyond archive or file-output buffering. Show progress for any operation lasting more than 500 ms. Verify a restore with a 20 MB PDF and a streamed round trip with at least 200 MiB of synthetic PDFs. |
| Accessibility and runtime | Lighthouse accessibility at least 95 on each shipped view, zero serious or critical axe findings, and zero console errors on release workflows. Confirm keyboard and screen-reader behavior manually. |
