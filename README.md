# Infinite

Infinite is a local-first personal workspace for students and self-learners. The foundation includes the workspace shell, local onboarding and appearance settings, and an installable offline app.

## Run locally

Use Node.js 24 through the project's `.nvmrc`.

```sh
nvm install
npm ci
npm run dev
```

Open http://localhost:5173/infinite/ or the URL Vite prints. Infinite stores workspace data in the current browser profile. An initial online load of the production build makes the app available offline in that profile.

## Notes

Create and format notes with headings, emphasis, and lists. Press `/` at the start of a block to choose a format. Organize notes with folders, tags, pins, and Archive. Search by title or text from Notes, or open the command palette with Ctrl+K or Cmd+K.

Notes save automatically in this browser. Trash supports restore, and individual notes can be downloaded as Markdown or plain text. If another tab saves a conflicting edit, Infinite keeps your draft and offers to save it as a new note, download it, or load the saved version.

## Library

Add local PDFs up to 50 MiB each. Browse by title, author, status, or tag, and resume reading from your last page and zoom. The reader supports page thumbnails, document outlines, text search, continuous scrolling, a soft reading surround, and a keyboard-accessible page text panel.

Select a passage, choose a named highlight color, and add a comment if you like. Send highlights to a new or existing note with links to the source pages, or download them as Markdown. Originals and highlights stay in this browser and can be opened offline after the production app is cached.

## Goals, Habits, and Calendar

Set a dated goal, break it into milestones, and link the notes and PDFs that support it. Open Habits from Sheets to check in, skip a scheduled day, or correct a past date. Calendar combines the selected week with a day agenda. Today shows study events and tasks, scheduled habits, goals due soon, and a reading link when a PDF is in progress.

Calendar starts weeks on Monday by default. Settings can switch the display to Sunday. Weekly habit targets keep Monday boundaries so history stays consistent.

## Sheets

Open **Sheets → Open check-in table** to see a week of habits, linked goals, and current streaks. Select dates with the mouse or keyboard, then complete, skip, or clear check-ins together. Press F2 on a date to edit its note. The list and table share the same check-ins, including changes made in another open tab.

Export the displayed week as CSV or Markdown. The CSV defaults to treating formula-like values as text. You can also copy, cut, and paste check-in states with tab-separated text.

## Known limitations

- The Library supports unencrypted PDFs. Scanned pages are readable as images and require embedded text for search, copy, and text highlights. OCR, form interaction, and annotations beyond highlights and comments are outside this milestone.
- Browser storage can be cleared. Keep original PDFs. Full workspace backup and restore is planned for a later milestone.
- Notes can recover an immediate reload from the current tab’s session storage when the browser makes it available. An abrupt browser or device shutdown can interrupt a pending save.
- Calendar entries span one local day. Timed entries keep their recorded date and clock times when you travel. Recurrence, month and year planning views, and reminder notifications are deferred.
- Sheets has a fixed seven-date habit table with habit and streak columns. General-purpose spreadsheets, formulas, custom columns, charts, templates, and CSV import are deferred by the plan.

## Checks

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Use `npm run preview` to serve the production build locally. Browser tests start their own preview server and cover all routes, both themes, keyboard navigation, offline reload, and the service-worker update prompt.
