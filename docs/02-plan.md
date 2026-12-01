# Liminal · Stage 2 Plan

## Decisions

| Question from Understand | Decision |
| --- | --- |
| Who should test first? | Recruit university students who study from PDFs first, plus at least one self-directed learner. Use five first-time testers and synthetic tasks. |
| Which browsers and devices are supported? | Target current desktop Chrome and Edge. Test narrower layouts in both desktop browsers and revisit wider browser and device coverage after the release. |
| How do dates and streaks work? | Use the learner's local calendar dates and Monday-start weeks. Allow corrections to past check-ins. A streak counts consecutive checked days through today, or through yesterday while today remains open. |
| Which PDFs are in scope? | Support unencrypted PDFs with selectable text. Defer OCR and password-protected files. |
| How does backup import work? | Validate the complete archive before applying it. Offer an export of the current workspace and require confirmation before atomically replacing it. Defer merge. |
| Does live Growth Coach ship in month one? | Defer live provider access by default. Include the Growth Coach screen, offline prompts, help, setup design, and mock-tested chat in the MVP. Revisit live access only after the core workflow, provider suitability, consent, and crisis handling pass their release checks. |

## Product vision

Liminal is a calm, personal workspace where a learner can follow the evidence of their progress. Capture an idea from a reading, connect it to a goal, practice a habit, and decide what to do next during Weekly Review. The workspace runs in the browser, needs no Liminal account, and keeps its core workflow available offline after the first successful online load. The learner can export a complete copy and restore it on another device.

## Exact MVP

| Feature | Shipped scope |
| --- | --- |
| Notes | Create, edit, autosave, and delete notes with headings, bold, italics, and lists. Optionally link one goal and preserve a source PDF and page for highlight notes. |
| Habits | Named habits, optional goal links, an editable weekly check-in table, past-day corrections, and current streaks. |
| Sheets | General-purpose local spreadsheets with a virtualized grid, typed columns, templates, single-sheet formulas, history, view sorting, filtering, sheet find, CSV import, CSV and Markdown export, and backup recovery. |
| Library | Add and remove supported PDFs up to 50 MiB. Open them in-app, turn pages, zoom, save text highlights, and send a highlight to a linked note. |
| Goals + Calendar | Create, edit, complete, and reopen dated goals. A Monday-start week view shows goal deadlines, habit check-ins, and single-day study entries the learner can manage. |
| Growth Coach | Offline learning prompts, a local reflection draft, and human-help guidance. Exercise session-only BYOK streaming, a single local chat, message preview, and explicit reply-to-note and reply-to-goal actions in a dedicated mock build. The public build starts with live chat unavailable and explains its status. Release live chat only if the gates in the [architecture](architecture.md#growth-coach) are met and the deferral is explicitly revisited. |
| Weekly Review | Use a guided Monday-start review with optional reflections, an energy check-in, an intention, and up to three focus goals. Save drafts locally, keep the completed look-back, browse history and eight-week trends, and choose an in-app reminder day. Save to Notes, export Markdown, or open an unsent Coach prompt. |
| Global search | Find notes by title or plain-text body, PDFs by title, goals, habits, and sheets by title, and saved reviews by week range or focus-goal title. Group results by type and link directly to each record. |
| Command palette | Open via Ctrl+K, Cmd+K, or the visible launcher. Navigate with arrow keys and Enter, dismiss with Escape, and restore focus. Support navigation, quick note creation, and backup and restore entry points. |
| Export and import backup | Export a versioned ZIP with optional PDF originals and opt-in Coach conversations. Validate it offline, offer a current-workspace safety copy, and require typed confirmation before atomic replacement. Add an in-app reminder and a separate confirmed erase action. |
| Light and dark themes | Offer Light, Dark, and System in Settings. Apply to every view, including loading and offline states, and persist the selection on the device. |

Keep cross-sheet references and charts, OCR, calendar recurrence, month-to-year planning views, AI summaries, collaboration, and sync for later. A static host, installable PWA, accessibility, and reliable recovery support the whole MVP.

## Information architecture

On desktop, the sidebar shows Notes, Habits, Sheets, Library, Goals, Calendar, Weekly Review, and Growth Coach. Search and the command palette are available from the app header. Settings sits at the bottom of the sidebar. Tablet uses a docked or collapsible sidebar, and mobile uses a labeled navigation drawer. Detail pages retain a back link and a clear heading. Route paths below are the part after `#` in the deployed URL.

| Route | Screen and entry points |
| --- | --- |
| `/` | Read workspace settings and redirect to onboarding or Notes. A storage failure shows recovery actions in the shell. |
| `/onboarding` | One screen with a brief local-storage explanation, Start writing, and Restore a backup. Preserve the requested valid destination through onboarding. |
| `/notes`, `/notes/:noteId` | Notes list and editor. Entry from navigation, search, calendar-linked goals, or a PDF highlight. New note opens the created record. |
| `/habits`, `/habits/:habitId` | Habit list, weekly check-in table via `?view=table`, and habit detail. Existing habit bookmarks under `/sheets` redirect to Habits. |
| `/sheets/all`, `/sheets/:sheetId` | Spreadsheet catalog and editor. The catalog offers templates, CSV import, and archive and Trash views. |
| `/library`, `/library/:itemId` | Local PDF list and reader. A page or highlight deep link can open the source position. |
| `/goals`, `/goals/:goalId` | Goal list and detail with edit, status, linked notes, PDFs, sheets, and habits. |
| `/calendar` | Week view with optional week and selected day. Single-day study entries open an edit dialog. |
| `/review`, `/review/:weekStart` | Current-week entry, paged history and trends, and a dated guided review. Open an older week by date. |
| `/coach` | Learning prompts, chat when eligible, and an always-available human help panel. |
| `/search` | Full local search results. The query stays in view state and out of the URL. |
| `/settings`, `/settings/backup`, `/settings/coach` | Theme and storage settings, About, review reminders, export and restore, and provider and context permissions. Onboarding restore can return to onboarding if canceled. |
| Unmatched route or missing record | Recovery view with a link to the module list or Notes. |

The palette, confirmations, file pickers, help panel, and toasts are overlays or native controls within these screens. The PWA offline experience uses the same routes. A first visit requires the app assets to be fetched once.

The review reminder appears on Today after the date heading and on the Weekly Review overview. Today also links to an open current-week draft. The review uses Monday boundaries independently of the Calendar display preference.

## Primary flows

1. **First run.** Open Liminal, read the storage summary, and choose Start writing or Restore a backup. Start writing creates a draft and focuses its title. When opening a deep link, Continue leads to that destination if it is available. Restore previews the data before applying it and proceeds to Notes after success.
2. **Create a note.** Choose New note from Notes or the command palette, add a title and text, optionally choose a goal, and observe Saved. Reopening the note restores its content and links.
3. **Add and read a PDF.** Open Library, choose a local PDF, and see import progress. Open the item, navigate pages, and adjust zoom. A rejected file leaves the library intact and shows what to try next.
4. **Turn a highlight into a note.** Select text or choose a text span using the keyboard-accessible page text panel. Save the highlight and choose Send to note. The note opens with the excerpt and a source link back to the page and highlight. Repeating the action opens the existing note.
5. **Set a goal and log a habit.** Create a due-dated goal, add a habit in Habits and link it to the goal, then check the current day. See the goal, check-in, and streak reflected in their respective views. Correct an earlier day from the habit table.
6. **Use Growth Coach.** Open Growth Coach, choose a prompt, and write a local reflection. When live chat is eligible, choose a provider in Settings, enter a session-only key, select which workspace categories may be offered, and return to compose a message. Review the exact content and destination, then confirm to stream the response. Stop, retry, or regenerate with a fresh preview. Copy a reply or explicitly review and save it to an existing note or a new goal. A crisis response shows reviewed human-help guidance without sending a provider request.
7. **Run a weekly review.** Open the current week or catch up from history. Review recorded activity, optionally answer prompts, and choose an intention or focus goals. Add a study task to Calendar if useful. Complete the review to save its look-back, then reopen it or export a local copy when needed.

8. **Back up, restore, or erase workspace data.** Choose data areas in Settings and save an archive. Choose a backup to validate and compare it offline, download a safety copy if needed, then confirm replacement. To start over, choose the separate erase action and confirm it after the safety-copy offer.

9. **Work in a spreadsheet.** Open Sheets, choose a template or import CSV, edit the grid, and link it from a goal or habit. Search by sheet title across Liminal or use Find inside the sheet for cell text. Sheet titles, counts, and cell values stay local and cannot be shared with Growth Coach. This boundary may be reconsidered later.

## Four-week milestone plan

Plan for 20 working days. Build spans four calendar weeks and ends on working day 17. Reserve days 18–20 for the five release stages. The [backlog](backlog.md) gives each story a milestone and its acceptance checks.

B1 needs a GitHub repository remote with Actions available for the first feature PR. The repository is hosted at `okdarshan01/liminal`. Configure its Pages deployment before Ship.

| Milestone | Time | Deliverable and exit checks |
| --- | --- | --- |
| B1 · Foundation | Week 1, days 1–5 | Bootstrap the app, route shell, design tokens, themes, Dexie, and installable offline shell. Set up GitHub Actions CI on the first scaffold PR with format, lint, strict typecheck, unit tests, build, and a Playwright smoke test. Verify a repository-subpath deep link and offline reload. |
| B2 · Connected reading | Week 2, days 6–10 | Ship notes, goal creation, the PDF reader, highlights, and highlight-to-note links. Confirm first-note usability and run the 20 MB PDF timing check early. |
| B3 · Progress and recovery | Week 3, days 11–15 | Deliver the habit table, calendar, Weekly Review, global search, and palette. Walk the connected learning workflow. The dedicated recovery milestone carries the backup work. |
| B4 · Coach and integration | Week 4, days 16–17 | Finish offline coach prompts and help, run the mock streaming, consent, and crisis suites, and close cross-module integration gaps. Verify the public build makes zero coach requests when live access is deferred. |

The owner assigned backup delivery to Build Milestone 8 before Test. Its added scope includes optional PDF omission, opt-in Coach conversation export, palette commands, an in-app reminder, and device erasure. The release still defers merge restore and passphrase encryption. [Recovery decision](adr/015-backup-recovery.md)

Build Milestone 9 adds standalone Habits navigation and the general-purpose Sheets grid before Test. It brings forward custom columns, templates, and CSV import. Milestone 9 stores formula-like input as plain text. [Spreadsheet decision](adr/016-spreadsheet-grid.md)

Build Milestone 10 brings forward single-sheet formula calculation, formula-aware cell operations, and compatibility for existing text. Sheet data stays local and outside Growth Coach. Cross-sheet references and charts remain deferred. [Formula decision](adr/017-sheet-formulas.md)

| Reserved stage | Time | Exit checks |
| --- | --- | --- |
| Test | Day 18 | Run the full suites and manual keyboard, screen-reader, performance, offline, and restore checks. Fix and rerun failing release checks. |
| Review | Day 19, morning | Review the release candidate, including outbound traffic, crisis copy, and the live coach gate. Resolve release blockers. |
| Document | Day 19, afternoon | Write the user and maintainer guides, including backup recovery, browser support, and coach availability. |
| Ship | Day 20, morning | Publish the checked static artifact from a versioned release and test the deployed routes, update path, and offline behavior. |
| Automate | Day 20, afternoon | Exercise the existing CI and deploy workflows, verify failure visibility, and record how to repeat and recover a release. |

## Validation before release

- Recruit the five first-time testers during B1 and run the first-note and connected-workflow tasks as their slices become available. Use the pass conditions from [Understand](01-understand.md#proposed-release-criteria) and record aggregate results.
- Start with a 4-core laptop, 8 GB RAM, SSD, default power mode, and a 1440 × 900 CSS-pixel viewport as the reference class. Record the exact machine, OS, browser versions, production commit, and synthetic fixture checksums in Test evidence. Use both target browsers and obtain ten fresh page loads for the PDF measure in each.
- Prove Pages subpath and offline reload in B1, rich-text and PDF selection with the keyboard in B2, and multi-tab interruption and quota recovery in Milestone 8. Keep live calls deferred if the provider and safety evidence is incomplete in B4.
- Protect the release days. If estimates slip, reduce convenience detail inside stories before trading away offline use, restore, keyboard access, or the release checks.
