# Product rename inventory

This is the pre-change inventory at main commit `2d41b2a9`. Line numbers refer to that revision. The search covered source, tooling, workflows, and documentation. Generated output, installed dependencies, the lockfile contents, and Git internals were excluded.

## User-facing text and page titles

- `src/app/onboarding.tsx` · 27, 50, 66, 89
- `src/app/pwa-updates.tsx` · 115, 116
- `src/app/settings-context.tsx` · 61
- `src/app/shell.tsx` · 75, 142, 221
- `src/features/coach/coach-policy.ts` · 1
- `src/features/library/reader-screen.tsx` · 800
- `src/features/notes/note-detail.tsx` · 268
- `src/features/notes/notes-screen.tsx` · 535
- `src/features/planning/planning-ui.tsx` · 344
- `src/features/settings/settings-screen.tsx` · 35, 47
- `src/shared/ui/surfaces.tsx` · 92

## Metadata, manifest, and assets

- `index.html` · 11, 12
- `vite.config.ts` · 85, 86
- Existing favicon `public/infinite.svg` and the three generated PNG icons.
- The old wordmark and infinity mark in the shared Logo.

## Persisted identifiers and compatibility fixtures

- `src/db/database.ts` · 193
- `src/db/planning-repository.ts` · 778
- `src/db/settings-repository.ts` · 82
- `src/features/library/library-repository.ts` · 473
- `src/features/notes/note-autosave.ts` · 9
- `src/features/notes/notes-repository.ts` · 448
- `tests/e2e/foundation.spec.ts` · 83, 307
- `tests/e2e/library.spec.ts` · 563
- `tests/e2e/notes.spec.ts` · 73, 382
- `tests/e2e/planning.spec.ts` · 382
- `tests/e2e/sheets.spec.ts` · 261

## Code identifiers

- `src/db/database.ts` · 174
- `src/db/instance.ts` · 1, 4
- `src/db/planning-repository.ts` · 2, 97
- `src/db/settings-repository.ts` · 1, 12
- `src/features/coach/coach-repository.ts` · 1, 6
- `src/features/library/library-repository.ts` · 1, 57
- `src/features/notes/notes-repository.ts` · 4, 42

## Build, deployment, and CI

- `package.json` · 2
- `playwright.config.ts` · 3, 19, 24, 30, 35, 36
- `vite.config.ts` · 9, 33, 63, 105, 108
- The GitHub Actions workflow had no name or path literal. Its existing format, build, and browser commands cover the new base.

## Documentation and ADRs

- `AGENTS.md` · 1, 3, 24
- `README.md` · 1, 3, 15, 21
- `docs/01-understand.md` · 1, 5, 18, 27
- `docs/02-plan.md` · 1, 16, 58
- `docs/adr/001-client-stack.md` · 5
- `docs/adr/005-pdf-reader.md` · 17
- `docs/adr/006-custom-ui.md` · 5
- `docs/adr/007-offline-pwa.md` · 5
- `docs/adr/009-coach-provider.md` · 5
- `docs/adr/README.md` · 1
- `docs/architecture.md` · 1, 19, 94, 116
- `docs/backlog.md` · 1
- `docs/design-system.md` · 1, 84

## Historical evidence

- `docs/evidence/01-understand.md` · 12
- `docs/evidence/03-build-m1.md` · 16
- `docs/evidence/04-build-m2-notes.md` · 21
- `docs/evidence/05-build-m3-library.md` · 21, 27, 39, 52
- `docs/evidence/06-build-m4-goals-calendar.md` · 46
- `docs/evidence/07-build-m5-sheets.md` · 42
- `docs/evidence/README.md` · 1, 3
- Existing numbered evidence files are preserved verbatim. The index receives the rename note.

## Tests and test tooling

- `src/db/database.test.ts` · 2, 5, 8, 55, 56, 79, 98, 99, 124, 150, 151, 193, 229, 230, 269, 305, 331, 347, 364
- `src/db/planning-repository.test.ts` · 2, 10, 24
- `src/features/coach/coach-repository.test.ts` · 2, 6, 9, 88, 89, 108
- `src/features/library/library-repository.test.ts` · 3, 10, 13
- `src/features/notes/notes-repository.test.ts` · 2, 14, 19
- `src/shared/ui/components.test.tsx` · 92, 98, 100, 104
- `tests/e2e/coach-mock.spec.ts` · 11
- `tests/e2e/foundation.spec.ts` · 58, 69, 71, 124, 227, 320, 376, 417, 418, 443
- `tests/e2e/library.spec.ts` · 517
- `tests/e2e/planning.spec.ts` · 456
- `tests/e2e/pwa-update.spec.ts` · 10, 27
- `tests/e2e/sheets.spec.ts` · 252
- `tests/fixtures/coach-mock.ts` · 10, 13

## Review notes

- The search found no CSS animation keyword usage needing an exception. JavaScript `Infinity` and ordinary infinity terminology are outside the product-name search.
- Synthetic test database names, plugin names, test environment variables, and scratch directories are tooling identifiers and can be renamed. The original shipped database, write lock, and session draft prefix must stay stable.
- The prior workbox precache name is used only for narrowly scoped migration cleanup. The backup extension was planned and had no shipped backup implementation.
