# Infinite

Infinite is a local-first personal workspace for students and self-learners. The foundation includes the workspace shell, local onboarding and appearance settings, and an installable offline app.

## Run locally

Use Node.js 24 through the project's `.nvmrc`.

```sh
nvm install
npm ci
npm run dev
```

Open http://localhost:5173/Infinite/ or the URL Vite prints. Infinite stores workspace data in the current browser profile. An initial online load of the production build makes the app available offline in that profile.

## Notes

Create and format notes with headings, emphasis, and lists. Press `/` at the start of a block to choose a format. Organize notes with folders, tags, pins, and Archive. Search by title or text from Notes, or open the command palette with Ctrl+K or Cmd+K.

Notes save automatically in this browser. Trash supports restore, and individual notes can be downloaded as Markdown or plain text. If another tab saves a conflicting edit, Infinite keeps your draft and offers to save it as a new note, download it, or load the saved version.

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
