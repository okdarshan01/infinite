# Working on Liminal

Liminal is a premium, calm personal workspace for students and self-learners who want to connect what they read, write, and practice to their goals. The one-month individual project uses Codex to build a local-first browser app with Notes, Sheets, Library, Goals and Calendar, Weekly Review, and a planned opt-in Growth Coach. The core workspace stores data in the browser and supports export and import. Liminal has no backend or accounts. Any Growth Coach integration uses the user's own API key, stored only on their device, and sends workspace context to the chosen provider only with explicit permission.

## Lifecycle

| Stage | Done when |
| --- | --- |
| 1. Understand | The problem, users, competitive landscape, MVP boundaries, success criteria, risks, and recommended defaults for open questions are documented. This stage produces documents only. |
| 2. Plan | The core workflows, milestones, architecture, data and recovery strategy, and acceptance checks are specified. The highest-risk assumptions have a validation plan and each MVP feature has a definition of done. |
| 3. Build | MVP features work through their intended entry points, have automated tests, and are delivered through focused feature branch PRs. |
| 4. Test | The automated suite and manual checks pass, including accessibility, performance, and backup and restore. Known defects in the shipped scope are fixed and rechecked. |
| 5. Review | The staged release has been reviewed for product fit, UX, accessibility, maintainability, privacy, and safety. Release-blocking findings are resolved and verified. |
| 6. Document | A first-time user can get started and recover from a backup using the user guide. A maintainer can set up, verify, and release the app using the project documentation. |
| 7. Ship | The versioned static release is available at its intended URL, release notes are published, and smoke tests pass on the deployed version. |
| 8. Automate | Repeatable checks, builds, and releases are automated as appropriate. A clean run passes and failures are visible and actionable. |

At the end of every stage, append an entry to the evidence pack in `docs/evidence/`. Link the deliverables, record how they were verified, and note any open decisions. Follow the [evidence pack guide](docs/evidence/README.md).

## Working agreements

- Make small, focused commits with Conventional Commit messages. For Build-stage features, work on branches and open pull requests.
- Never commit secrets, credentials, or `.env` files. Keep API keys out of source, fixtures, logs, and workspace exports.
- Build original work for this repository. Never reuse code from any earlier project, including any project with the same current or former name. Keep confidential employer code, customer data, and real personal data out of the repository. Use synthetic fixtures.
- Ship every feature with tests that cover its primary workflow and meaningful failure cases.
- Prefer few dependencies. For each new dependency, explain its purpose, why existing options are insufficient, and its impact on maintenance in the PR.

## Stack and source layout

- Use Vite, React, strict TypeScript, React Router hash routes, and Dexie over IndexedDB. Use TipTap for notes and `pdfjs-dist` with a local worker for reading. Use plain CSS, CSS variables, CSS Modules, and self-hosted fonts.
- Use `vite-plugin-pwa` for the installable offline shell and `@zip.js/zip.js` for backups. Host the static build on GitHub Pages. Begin GitHub Actions CI on the first Build PR.
- Use Vitest and Testing Library for unit and component tests, Playwright and axe for browser checks, and ESLint and Prettier for source checks. All coach tests use a mock provider and synthetic data.
- Keep routing and the shell in `src/app/`, workflows in `src/features/`, Dexie and migrations in `src/db/`, and backup codecs in `src/backup/`. Keep shared primitives and utilities in `src/shared/` and design tokens in `src/styles/`. Put static assets in `public/`, browser tests and synthetic data in `tests/`, workflows in `.github/workflows/`, and documentation in `docs/`.

See the [architecture](docs/architecture.md) and [decision records](docs/adr/README.md).

## Commands and checks

Set up these commands in the first Build milestone. Run them from the repository root after the Build scaffold exists.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the locked dependencies with the pinned Node LTS version. |
| `npm run dev` | Start the Vite development server. |
| `npm run format:check`, `npm run lint`, `npm run typecheck` | Check Prettier, ESLint, and strict TypeScript. |
| `npm run test:unit` | Run Vitest unit and Testing Library component tests once. |
| `npm run build`, `npm run preview` | Build and serve the static production output locally. |
| `npx playwright install chromium`, `npm run test:e2e` | Install the browser and run production-build Playwright tests, including axe checks. |

PR CI runs formatting, lint, strict types, unit and component tests, the production build, and Playwright checks. Run the relevant checks locally before opening a PR. During Test, also verify release workflows in current desktop Chrome and Edge.

## Definition of Done

- The feature meets its story acceptance criteria through the normal entry point and handles supported existing data.
- Required tests pass, including relevant failure states, migrations, offline behavior, and local data recovery. CI is green and no console errors occur in verified workflows.
- Keyboard navigation, focus, screen-reader labels, both themes, and applicable empty, loading, and error states work. Verify privacy boundaries and use synthetic data throughout.
- The PR explains behavior, dependencies, and verification. Update affected documentation and link evidence. Resolve known defects in the shipped scope before release.

Use the [backlog checklist](docs/backlog.md#bug-prevention-checklist) on each applicable story.

## UX principles

- Use a restrained, classic palette, serif display type, a clean sans-serif body, and generous spacing.
- Make workflows keyboard-friendly with visible focus, predictable navigation, and accessible names for controls. Check contrast and screen-reader behavior in the shipped flows.
- Give empty, loading, and error states specific copy. Offer a clear next action or recovery step where one exists.
- Every visible button must work or have a clear disabled state with a reason. Use product copy and intentional examples throughout. Never use lorem ipsum.
