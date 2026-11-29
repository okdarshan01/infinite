# Stage 3 evidence · Build milestone 1

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, B1 Foundation |
| Date | 28 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inspection, first-party technical research, repository-based frontend implementation, shell and Git commands, npm, Vitest, Playwright, axe, and browser screenshot inspection. |
| Branch | `feat/m1-foundation` |

## Changes

- Set up the Vite, React, and strict TypeScript project with Node 24, an npm lockfile, formatting and lint checks, and GitHub Actions CI for push and pull request events.
- Implemented the ivory and midnight design tokens, self-hosted Source Serif 4 and Source Sans 3, and 14 reusable UI components. The shell has a desktop sidebar, collapsible tablet sidebar, mobile drawer, keyboard command palette, labeled landmarks, document titles, and recovery screens.
- Added Dexie schema version 1 for all planned entities, transactional initialization, a migration mechanism, and a typed settings repository. Onboarding stores an optional display name. Settings persists appearance and explains the planned backup workflow.
- Built the installable PWA at the Pages-style `/Infinite/` subpath. The service worker precaches local assets and prompts before an update. Applying an update waits for settings writes before reloading.

## Backlog and scope

- **F1 · Scaffold and CI.** Implemented and verified locally. Hosted push and pull request runs are pending because the Git repository has no remote.
- **F2 · Navigation and themes.** Responsive shell, keyboard access, missing-route recovery, and persisted System, Light, and Dark.
- **F3 · Local workspace and first run.** Local onboarding, deep-link recovery, workspace defaults, and storage retry. Note creation and actual backup restore remain in N1 and D3.
- **F4 · Install and offline.** Pages-style routing, offline deep-link reload, installability, and a two-build update check.
- The product plan takes precedence for the mobile drawer and root redirect to onboarding or Notes. The architecture places shared primitives in `src/shared/ui/`. The requested shortcut covers navigation in B1. Full workspace search and the full palette remain in D1 and D2.

## Verification

- Reinstalled from the lockfile with Node 24.22.3. Formatting, lint, strict type checking, and the production build passed.
- Vitest passed 20 tests for shared components, theme handling, schema initialization, migration and rollback, and settings persistence.
- Playwright passed all 12 tests in Chrome 156 and all 12 in Edge 156 against the production build. Axe reported zero violations on every route in both themes and on the command palette and mobile drawer. The suites recorded zero browser console warnings, errors, or uncaught exceptions, and zero cross-origin app requests.
- A synthetic unused variable was rejected by the local lint gate. The probe ran through stdin and added no repository files.
- The npm registry audit reported zero vulnerabilities after the dependency lockfile update. The PWA plugin generates the worker and requires Workbox. Its build dependency on glob is overridden to the patched release line and verified by the production build and offline tests.
- The production shell JavaScript was about 124 KiB gzip. The selected WOFF2 faces totaled about 52 KiB.
- Regular-profile DevTools checks confirmed that Chrome 156 and Edge 156 consider the manifest valid and the PWA installable.
- GitHub authentication was verified outside the sandbox. A remote URL is needed to push the branch and run the hosted workflow.

## Files

- [Run locally](../../README.md), [npm scripts and dependencies](../../package.json), and [CI workflow](../../.github/workflows/ci.yml)
- [Routes and shell entry](../../src/app/routes.tsx), [design tokens](../../src/styles/tokens.css), and [shared component tests](../../src/shared/ui/components.test.tsx)
- [Dexie schema](../../src/db/database.ts), [settings repository](../../src/db/settings-repository.ts), and [onboarding](../../src/app/onboarding.tsx)
- [Production browser tests](../../tests/e2e/foundation.spec.ts) and [two-build update test](../../tests/e2e/pwa-update.spec.ts)
- [Build backlog](../backlog.md)
