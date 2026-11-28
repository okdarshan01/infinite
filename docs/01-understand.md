# Infinite · Stage 1 Understand

## Problem and why it matters

Students and self-learners often read PDFs in one tool, take notes in another, and track goals or habits elsewhere. At the end of the week, they have to reconstruct what they learned, which work moved a goal forward, and what to do next. That friction makes it easier to count activity than to understand progress or change course. Infinite aims to make the evidence behind a learning goal easy to capture and revisit in one calm, account-free workspace.

The product hypothesis is that a learner who can turn a PDF highlight into a note, connect it to a goal, and see it alongside habit check-ins in Weekly Review can choose their next action with less effort. The personas and this hypothesis are starting points for validation in Plan.

## User personas

| Persona | Goals | Frustrations |
| --- | --- | --- |
| University student with several courses | Read assigned PDFs, capture evidence for assignments, and make steady progress toward deadlines. | Highlights stay in course files, notes lack page references, and task lists give little visibility into what has been learned. |
| Self-directed learner with limited time | Build a daily practice, finish a learning resource, and decide which topic to work on each week. | Habit streaks show that they showed up, while notes and reading live elsewhere. A weekly review means reopening several apps, so they often skip it. |

## Competitive landscape

These are representative products. Documented capabilities were checked against first-party sources on 28 November 2026. The opportunity for Infinite is an inference to test with learners.

| Category | How representative products handle the work |
| --- | --- |
| Note apps | Obsidian stores local Markdown notes and supports links between notes and attachments. Notion lets users organize the same database as tables and calendars, with a page for each entry. These are flexible ways to connect knowledge and plans. [Obsidian storage](https://obsidian.md/help/data-storage), [Obsidian links](https://obsidian.md/help/links), [Notion databases](https://www.notion.com/help/guides/calendar-view-databases) |
| Habit trackers | Loop Habit Tracker records check-ins, supports flexible schedules and reminders, and shows progress with charts and a habit score. It works offline without an account and exports data. [Loop features](https://github.com/iSoron/uhabits#features) |
| PDF and reading tools | Readwise Reader supports PDF highlights and notes, exports annotated PDFs, and sends highlights to note-taking apps through its Readwise integration. [Reader PDFs](https://docs.readwise.io/reader/docs/faqs/pdfs), [Reader exports](https://docs.readwise.io/reader/docs/faqs/exporting) |
| AI journaling and coaching | Rosebud offers guided reflection, draws on journal history, and produces weekly insights. Its product documentation also describes setting and tracking goals and habits based on entries. [Rosebud features](https://help.rosebud.app/about-us/press-kit), [Rosebud weekly report](https://help.rosebud.app/ai-analysis/weekly-report) |

Infinite's opportunity is to make a specific learning workflow available from the first session. A learner can turn a PDF highlight into a note with a source link, connect that note and a practice habit to a goal, and see both during Weekly Review. A browser workspace with no account and a portable backup keeps setup simple. Weekly Review gives the workflow a useful ending without requiring AI.

## One-month scope

| Area | MVP | Stretch and reason to defer |
| --- | --- | --- |
| Notes | Create, edit, and save notes with headings, emphasis, and lists. Link a note to a goal and retain the source of a note made from a highlight. | Advanced formatting, attachments, and backlinks add editor and navigation complexity. |
| Sheets | Provide a habit table with editable habit names, daily checkboxes, and a current streak. Allow each habit to link to a goal. | General-purpose tables, formulas, and flexible schedules expand the data model and date logic. |
| Library | Add user-supplied PDFs and read them in the app. For supported text PDFs, save a text highlight and convert it into a note linked to the source PDF and page. | OCR, scanned-text highlighting, and richer annotations need more performance and accessibility work. |
| Goals and Calendar | Create goals with a due date and completion status. Show dated goals and daily habit check-ins in a week view. | Separate month, quarter, and year views, recurring events, and calendar integrations add scheduling cases and UI. |
| Weekly Review | Show relevant goals, habit check-ins, and linked notes for the selected week. Save a short reflection and one next action. | Review comparisons, trends, and AI summaries depend on a reliable review history and add scope. |
| Growth Coach | Weekly Review provides guided reflection in the MVP. | Opt-in chat can use approved goals, streaks, and note excerpts. Direct provider access, data consent, key handling, and crisis behavior need independent validation before release. |
| Workspace and backup | Save data in the browser and provide a versioned workspace export and import with original PDFs. | Selective imports and merging require conflict resolution. Account-based sync and app backends are outside the project constraints. |

Build the thin workflow from goal creation through Weekly Review before adding polish to individual modules. Keep recovery, keyboard use, and the quality checks in scope. Treat each stretch feature as optional and reconsider it only after the MVP passes its checks.

## Proposed release criteria

These are targets for Test and Ship. In Plan, record the reference device, browser versions, production build, and synthetic fixture set so runs are reproducible. Use test sessions and aggregate results without in-app analytics.

| Measure | Pass condition |
| --- | --- |
| First note | At least 4 of 5 first-time testers create a note with a title and body within 60 seconds of opening a fresh workspace, without guidance. The note survives a reload. |
| Connected learning workflow | At least 4 of 5 testers complete a prepared scenario in under 5 minutes. They turn a highlight into a note, link it to an existing goal, check in a linked habit, and save a next action from Weekly Review. The review shows the linked note and check-in. |
| PDF opening | In at least 9 of 10 fresh page loads on the reference device, an already-imported 20 MB synthetic text PDF shows its first readable page in under 2 seconds from activating its Library entry. |
| Recovery | A full export restored into a fresh browser profile retains every record, original PDF, and cross-module link in the synthetic fixture. A corrupt import and an interrupted replacement leave the prior workspace intact. |
| Accessibility | Each shipped view scores at least 95 in Lighthouse accessibility. All core workflows pass a keyboard walkthrough with visible focus and no traps, and a screen-reader smoke test confirms labels and status feedback. |
| Reliability and privacy | All release tests pass with zero console errors or unhandled exceptions in supported workflows and zero known reproducible defects in the shipped scope. A network capture shows zero outbound workspace content in core flows. |

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Browser storage is cleared, evicted, or full | Explain that the workspace belongs to the current browser profile and site address. Request persistent storage where supported. Show failed saves clearly and offer a retry or export when possible. Show the last successful backup export and prompt users to back up periodically. Validate imports before changing stored data and apply a confirmed replacement atomically. Test restore in a clean profile and simulate quota failures. [MDN storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) |
| Workspace details leak through app traffic, logs, or backups | Keep the core workspace local, with no telemetry or third-party scripts. Tell users that a downloaded backup contains readable personal material and should be stored privately. Use synthetic data in tests and evidence. For any coach request, preview the provider and exact workspace context, get permission before sending, and explain that the provider may process or retain what it receives. Send only the approved context. |
| Browser-stored credentials are exposed or a provider requires a server | Keep the user's key only on their device between requests and prefer session-only storage. Exclude keys from backups, logs, and fixtures. Before implementing the coach, verify that a supported provider expressly allows direct browser use with user-owned credentials. Defer the integration if this cannot be validated within the no-backend constraint. |
| The Growth Coach gives unsafe advice or mishandles a crisis | Limit coaching to learning goals, routines, reflection, and practical next steps. Redirect requests for therapy, diagnosis, or treatment to qualified human support. In a crisis, interrupt ordinary coaching with a short supportive message directing the user to verified human help. Point to local emergency services for immediate danger. Use a verified crisis resource for the user's chosen region, with a maintained directory when the region is unknown. Keep help available without an API key, use reviewed app copy instead of model-generated contact details, and test both direct and indirect crisis messages, unknown regions, and provider outages before enabling the coach. [NIMH guidance on connecting people with help](https://www.nimh.nih.gov/health/publications/5-action-steps-to-help-someone-having-thoughts-of-suicide) |
| PDF formats and editor behavior consume the schedule | Try representative synthetic PDFs and keyboard editing early. Set a clear supported PDF profile and show actionable messages for unreadable or unsupported files. Keep the original PDF and page reference when making a note. |
| Separate modules recreate the original problem | Prioritize links from goals to notes and habits, and show their activity together in Weekly Review. Use the end-to-end test to identify unnecessary navigation or manual copying. |

## Open questions and recommended defaults

| Open question | Recommended default |
| --- | --- |
| Who should the first usability sessions prioritize? | Recruit university students who study from PDFs first. Include at least one self-directed learner to check that the same workflow transfers. |
| Which browsers and devices are release targets? | Make current desktop Chrome and Edge the documented release targets. Check smaller layouts and re-evaluate browser coverage during Plan. |
| How should dates and streaks work? | Use the user's local calendar date for check-ins and due dates, with Monday as the start of the week. Count consecutive checked days and let users correct missed entries. |
| How broad is PDF support for the first release? | Guarantee the reading and highlight workflow for unencrypted PDFs with selectable text. Defer OCR and password-protected PDFs. |
| Should import replace or merge a workspace? | Restore a complete, validated backup in one operation. If a workspace already exists, offer an export and show a clear confirmation before replacing it. Defer merge. |
| Does the Growth Coach ship in month one? | Defer it. Revisit once the core workflow passes and a browser-compatible provider, consent controls, and crisis handling have been verified. |
