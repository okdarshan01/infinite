# Chore evidence · Liminal product rename

| Field | Record |
| --- | --- |
| Stage | Product rename chore after Build milestone 6 |
| Date | 30 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inventory, TypeScript and CSS review, SVG and PNG asset generation using Chromium, Vitest, Playwright, axe, Git, and GitHub CLI. |

## Changes

- Reviewed the [pre-change inventory](chore-rename-liminal-inventory.md) against clean, up-to-date main. GitHub listed no open pull requests.
- Renamed product copy, titles, package metadata, the Coach prompt, documentation, and active tooling. Kept the tagline on onboarding, Settings’ About card, and the README.
- Designed the threshold mark and generated the adaptive favicon, install icons, and Apple touch icon using the same path as the in-app wordmark.
- Changed the Pages base and install identity to `/liminal/`. The new worker removes the two exact historical precaches after activation. The workspace database, write lock, and interrupted note draft prefix keep their original values.
- Preserved the numbered evidence and Git history. Recorded the storage exception in [ADR 012](../adr/012-rename-liminal.md).

## Verification

- On Node 24.22.3, formatting, ESLint, strict TypeScript, all 161 Vitest tests, and the production build passed. The branding guard checks names and text in the application, static assets, HTML entry point, and README.
- All 42 Playwright tests passed. Chromium verified manifest and installability metadata, favicon and icon dimensions, service worker scope, nested deep links, and offline reload at `/liminal/`. Axe reported zero violations on all routes in light and dark. The rename and foundation tests reported zero browser console warnings or errors.
- A synthetic workspace using the previous schema opened at the new path. A saved note and its pending draft, the original PDF blob, a goal, a habit and its completed check-in, and the device theme all loaded. Both obsolete precaches were removed and an unrelated cache was preserved.
- Regenerating all five visual assets produced identical checksums. The favicon rendered a contrasting mark at 16 px in both color schemes.
- The repository-wide audit found the earlier name only in explicit runtime exceptions, compatibility fixtures, the rename history and decision record, and preserved evidence.

## Files

- [Application base](../../app.config.ts), [Vite and PWA configuration](../../vite.config.ts), and [cache cleanup](../../public/prune-legacy-precache.js)
- [Brand geometry](../../src/shared/brand.ts), [icon generator](../../scripts/generate-icons.ts), and [design system](../design-system.md)
- [Storage identifiers](../../src/db/workspace-identifiers.ts), [branding guard](../../tests/branding.test.ts), and [browser regression](../../tests/e2e/rename.spec.ts)
