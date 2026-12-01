# Liminal

A calm place between who you are and who you're becoming.

Liminal is a local-first personal workspace for students and self-learners. The foundation includes the workspace shell, local onboarding and appearance settings, and an installable offline app.

## Live site

The early preview address is [Liminal on GitHub Pages](https://okdarshan01.github.io/liminal/). Use the GitHub Actions deployment run to check whether the current preview is available. [Deployment and recovery guide](docs/deployment.md)

## Run locally

Use Node.js 24 through the project's `.nvmrc`.

```sh
git clone https://github.com/okdarshan01/liminal.git
cd liminal
nvm install
npm ci
npm run dev
```

Open http://localhost:5173/liminal/ or the URL Vite prints. Liminal stores workspace data in the current browser profile. An initial online load of the production build makes the app available offline in that profile.

## Project history

The project was originally named Infinite. It adopted the name Liminal on 30 November 2026.

## Notes

Create and format notes with headings, emphasis, and lists. Press `/` at the start of a block to choose a format. Organize notes with folders, tags, pins, and Archive. Search by title or text from Notes, or open the command palette with Ctrl+K or Cmd+K.

Notes save automatically in this browser. Trash supports restore, and individual notes can be downloaded as Markdown or plain text. If another tab saves a conflicting edit, Liminal keeps your draft and offers to save it as a new note, download it, or load the saved version.

## Library

Add local PDFs up to 50 MiB each. Browse by title, author, status, or tag, and resume reading from your last page and zoom. The reader supports page thumbnails, document outlines, text search, continuous scrolling, a soft reading surround, and a keyboard-accessible page text panel.

Select a passage, choose a named highlight color, and add a comment if you like. Send highlights to a new or existing note with links to the source pages, or download them as Markdown. Originals and highlights stay in this browser and can be opened offline after the production app is cached.

## Goals, Habits, and Calendar

Set a dated goal, break it into milestones, and link the notes, PDFs, and sheets that support it. Open Habits to check in, skip a scheduled day, or correct a past date. Calendar combines the selected week with a day agenda. Today shows study events and tasks, scheduled habits, goals due soon, and a reading link when a PDF is in progress.

Calendar starts weeks on Monday by default. Settings can switch the display to Sunday. Weekly habit targets keep Monday boundaries so history stays consistent.

## Habits

Open **Habits → Open check-in table** to see a week of habits, linked goals, and current streaks. Select dates with the mouse or keyboard, then complete, skip, or clear check-ins together. Press F2 on a date to edit its note. The list and table share the same check-ins, including changes made in another open tab.

Export the displayed week as CSV or Markdown. The CSV defaults to treating formula-like values as text. You can also copy, cut, and paste check-in states with tab-separated text.

## Sheets

Open **Sheets** to start with a blank worksheet, choose a sample template, or import CSV. Edit the grid with the keyboard, format columns and cells, sort or filter rows, and use Find to search within the worksheet. Use Ctrl/Cmd+K to create a sheet or open it by title. Sheets are stored on this device and included in workspace backups. CSV and Markdown exports offer protection for formula-like text.

### Formulas

Type `=` in a cell or in the formula bar. Use a decimal point and separate arguments with commas. For example, `=SUM(B1:B5)` adds a range, `=B2*$C$1` keeps C1 fixed when you copy, and `=IFERROR(A1/B1, 0)` uses a fallback. Use **Formula help** for syntax and examples. Prefix an entry with an apostrophe to keep it as text. Older equals-prefixed entries stay literal until edited or converted explicitly.

| Purpose                | Functions                                                             |
| ---------------------- | --------------------------------------------------------------------- |
| Totals and counts      | SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, COUNTBLANK                     |
| Numbers and conditions | ROUND, ABS, MOD, IF, AND, OR, NOT, IFERROR, SUMIF, COUNTIF, AVERAGEIF |
| Text                   | CONCAT, LEN, UPPER, LOWER, TRIM, LEFT, RIGHT                          |
| Calendar               | TODAY, NOW, DATE, DAY, MONTH, YEAR                                    |

Select a range and press Ctrl/Cmd+D to fill down or Ctrl/Cmd+R to fill right. Sorting and filtering change the view while formulas use stored addresses. CSV imports keep formula-like cells as text by default. CSV exports calculated values by default and can also export raw formulas as text. Keep **Protect against formulas in other apps** on when opening CSV in a spreadsheet app.

## Growth Coach

Open **Growth Coach** for four study prompts and a private reflection draft. The draft lives in this tab and clears when you close or reload it. **Need support now?** opens human-help guidance, including while offline. Growth Coach supports learning and reflection. For health or crisis concerns, contact qualified human support.

Live provider setup is unavailable in the public build. In the tested connection flow, the learner chooses a compatible provider and model and enters a key for the current tab. All workspace sharing starts off. Each send requires review of the exact destination, message, and selected context. Chats are saved in this browser and can be cleared under **Settings → Coach**. The provider’s terms determine how it uses or retains data it receives.

To exercise the connection flow locally, install Chromium with Playwright, run `npm run build`, then run `npm run test:e2e -- --project=coach-mock`. The browser suite sets a synthetic session key in a separate build and sends only to its local mock. Use a real key only after a live provider has been approved and the public build offers setup.

## Weekly Review

Open **Weekly Review** to look back on a Monday-start week, write a few optional reflections, and choose an intention or up to three focus goals. Drafts save locally as you write. Completed reviews keep their saved look-back, and history lets you reopen a past week. You can add next-week tasks to Calendar, save the review to Notes, or download Markdown. Settings lets you change or turn off the in-app reminder.

## Security

Liminal treats every imported PDF as untrusted. The Library reads local bytes through a patched PDF.js worker. It disables PDF scripting and interactive forms and bundles its own rendering assets. The production browser policy blocks inline scripts and off-origin connections. [Reader security decision](docs/adr/014-pdf-security.md)

CI blocks high and critical production dependency advisories. If an alert appears incorrect, run `npm audit --omit=dev --json` and `npm explain <package>`. Check the resolved version against the vendor advisory, then record the advisory ID, dependency path, and supporting evidence in the PR. Ask the maintainer to review the finding and report a registry error upstream. Keep the audit gate in place while the report is resolved.

## Backup and restore

Open **Settings → Open backup and restore**, or choose **Back up my data** from the command palette. Liminal saves a single `.liminal.zip` file with workspace records and, by default, the PDF originals, covers, and highlights. Turn off **Include PDF files** for a smaller archive. Coach conversations are optional and off by default. Credentials, device preferences, and tab drafts stay on the device.

Keep the backup somewhere you control, such as an encrypted drive or secure folder. The archive contains personal data in plaintext. Use the Backup screen or **Restore a backup** from the welcome page to choose a file, review its contents, and replace a workspace. Download a safety backup before replacement if you may need the work currently in this browser. Restore works offline and keeps local appearance settings.

Liminal can show a reminder on Today or in Settings after 14 days without a backup. You can snooze it for seven days or turn it off. The separate erase action removes the local workspace after typed confirmation. It offers a safety copy first. [Backup format](docs/backup-format.md)

## Known limitations

- The Library supports unencrypted PDFs. Scanned pages are readable as images and require embedded text for search, copy, and text highlights. Embedded PDF scripts, form interaction, and links to external sites in PDFs are disabled. OCR and annotations beyond highlights and comments are outside this milestone.
- Browser storage can be cleared. Keep backups and original PDFs outside the browser. Restore replaces the workspace. Merge and passphrase encryption are outside this release.
- Backups limit each data area to 12 MiB, structured data to 16 MiB total, and all payloads to 512 MiB. Large sections are not split. The buffered download limit is 128 MiB. Use direct file saving in a supported browser or export without PDFs. Restore needs space for a temporary copy. After erasing cached app assets, an online load is needed to reinstall the offline app.
- Notes can recover an immediate reload from the current tab’s session storage when the browser makes it available. An abrupt browser or device shutdown can interrupt a pending save.
- Calendar entries span one local day. Timed entries keep their recorded date and clock times when you travel. Recurrence, month and year planning views, and reminder notifications are deferred.
- Sheets supports up to 5,000 rows, 50 columns, and 20,000 characters per cell. CSV imports accept up to 16 MiB. Formulas use the supported functions above and same-sheet references. Cross-sheet references and charts are deferred. Formula limits are 2,000 characters, 64 nested levels or operations at a single level, 10,000 cells per range, 20,000 characters in a result, and a 1,000,000-step calculation budget. Large sheet data can hit the backup limit of 12 MiB per area or 16 MiB across structured data. Export individual sheets as CSV if needed.

- Growth Coach keeps one local chat and renders replies as plain text in the mock-tested flow. Regional support details are verified for India. The support panel includes an international directory for other regions. Phrase matching can miss or misread crisis language and is not a clinical assessment.

- Weekly Review reports recorded activity. Calendar tracks past scheduled events without recording attendance. Historical note edits and reading activity use the available metadata. The Coach handoff starts with a date-only prompt and follows the existing preview and consent flow.

## Icons

Install Playwright Chromium and run `npm run icons:generate` to regenerate the favicon, install icons, and Apple touch icon from the shared mark geometry.

## Checks

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:smoke
```

Use `npm run preview` to serve the production build locally. Browser tests start their own preview servers and cover all routes, both themes, keyboard navigation, offline reload, and the service-worker update prompt. The smoke suite serves the build with the same missing-path behavior as GitHub Pages.
