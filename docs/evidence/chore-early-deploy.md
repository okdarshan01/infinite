# Early GitHub Pages deployment evidence

| Field | Record |
| --- | --- |
| Stage | Build follow-up · early deployment chore |
| Date | 1 December 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Capabilities used | Repository and official documentation inspection, GitHub CLI, TypeScript, Vite, GitHub Actions, Playwright, Chrome DevTools Protocol, and Git. |
| Starting point | Clean `main` at `466cf46f` after Backup and Restore PR #20 merged. |

## Changes

- Added the main-only Pages workflow and a separate live browser job. The workflow verifies the Pages base, runs the full CI suite and a production smoke test, and publishes only its checked static artifact. The deploy job holds the Pages write and OIDC permissions. Both publishing and the live check link to the site in their job summaries.
- Kept hash routing and added a production `404.html` for clean route aliases. Vite copies the compiled entry page, so aliases use the same base-prefixed files and CSP. Before mounting the router, the app adopts the canonical fragment. Unknown paths reach the app’s not-found view, including on a first visit.
- Added a Pages-style static fixture and one smoke suite for local and published output. It verifies the brand and title, manifest and icons, CSP and theme color, scoped service worker and cache cleanup, deep links, installability criteria, and a synthetic note that survives reload and offline access.
- Added publishing, rollback, and base-path instructions. The versioned release and final release checks remain part of Ship.

## Verification

- On Node 24.22.3, formatting, ESLint, strict TypeScript, 203 Vitest tests, the production build, and all 59 Playwright end-to-end tests passed. The built `404.html` matches `index.html`.
- Both workflow files passed actionlint 1.7.12. The official Pages action metadata confirmed the base-path and published-URL outputs.
- Both local Pages smoke tests passed in Chrome 156. The canonical smoke reported no browser warnings, errors, or off-origin requests. Clean aliases receive the expected HTTP 404 document before resolving to app routes. The smoke accepts only that specific browser diagnostic for those requested aliases.
- A disposable regular Chrome profile reported zero installability errors with the Pages-scoped worker active. The Playwright suite uses isolated incognito profiles and filters only Chromium’s incognito-specific installability restriction.

## First live URL check

The first HTTP check of the intended preview returned 404. The repository API also reported `has_pages: false` and returned 404 for Pages metadata. The owner chose to review the PR before merging. The published smoke result is pending an enabled Pages source and the first deployment from `main`. [Preview address](https://okdarshan01.github.io/liminal/)

## Files

- [Pages workflow](../../.github/workflows/deploy.yml) and [PR CI](../../.github/workflows/ci.yml)
- [Vite artifact configuration](../../vite.config.ts), [route normalization](../../src/app/pages-routing.ts), and [routing decision](../adr/002-static-routing.md)
- [Smoke config](../../playwright.smoke.config.ts), [local static fixture](../../tests/fixtures/pages-preview.ts), and [browser smoke tests](../../tests/smoke/pages.spec.ts)
- [Local setup](../../README.md#run-locally) and [deployment guide](../deployment.md)
