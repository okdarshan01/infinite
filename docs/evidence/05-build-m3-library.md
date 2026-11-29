# Stage 3 evidence · Build milestone 3 · Library

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, B2 Library slice |
| Date | 29 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inspection, PDF.js API research, React and Dexie implementation, shell and Git commands, Vitest, Playwright, axe, and browser performance measurements. |

## Changes

- Added locally stored PDFs, separate Blob and catalog records, a Dexie v3 migration, SHA-256 duplicate detection, metadata editing, tags, and atomic deletion with highlight cascade.
- Added multiple-file import, drag and drop, progress and cancel, content checks, thumbnails, and plain-language storage feedback. Settings shows the total size of originals and covers.
- Added the same-origin PDF.js worker and support assets, page and zoom navigation, a three-page rendering window, reading-position resume, outlines, thumbnails, and document text search. The installed app precaches the reader and its local assets.
- Added named highlight tones, normalized rectangles and text anchors, a keyboard-accessible text panel, comments, undo, highlight Markdown export, and send-to-note with an exact page and highlight link. Removing a source keeps its excerpt and label in Notes.
- Added PDF titles and Add PDF to the command palette, PDF-title results to workspace search, and Continue reading on the Library landing screen.

## Scope and decisions

- The plan redirects the root to onboarding or Notes, so Continue reading lives in Library. Soft surround changes the area around the document and preserves the PDF’s source colors as required by the design system.
- The Library shares the existing workspace tag taxonomy. The Pages base uses the repository’s exact lowercase path, `/infinite/`.
- Password-protected PDFs and OCR remain outside the planned reader scope. Scanned pages render as images. Text features require embedded text.
- A converted highlight has one canonical note. Repeating the send opens it and avoids duplicating the excerpt. Deleting the linked PDF or highlight keeps the readable source snapshot.

## Dependency

`pdfjs-dist` supplies parsing, rendering, and aligned text geometry through its supported worker API. A native embedded viewer cannot provide the text anchors required for local highlights. The production build lazily loads the reader and precaches its worker, CMaps, fonts, and image and color decoders. Infinite ships the upstream licenses with those assets and omits the PDF scripting engine.

## Verification

- Formatting, ESLint, strict TypeScript, the production build, and 52 Vitest unit and component tests passed on Node 24.22.3.
- All 28 Playwright regression tests passed on pinned Chromium 159.0.8154.6. Axe reported zero violations, including the populated Library, the reader, and its narrow dark-theme view. Browser diagnostics recorded zero console warnings, errors, or off-origin app requests.
- The browser suite verified original and corrupted files, a renamed text file, a generated password-protected PDF, and an image-only scan. It exercised duplicate and canceled imports, search, zoom, pointer and keyboard highlights, note links, cascaded deletion, and offline reload.
- The development smoke test opened a PDF from the repository subpath and verified the same-origin worker, CMap, font, and decoder asset paths. The production service worker installed its expanded offline cache and passed the two-build update test.
- N3 and N4 are complete. The release-stage screen-reader walkthrough remains to be done.

## Measurements

The production preview runs under `/infinite/` on Ubuntu 24.04.5 LTS, an Intel Core i5-11300H with four physical cores and eight logical CPUs, 8 GB RAM, and NVMe storage. Desktop timings use a 1440 × 900 CSS-pixel viewport. Each 20 MiB sample measures from navigation start until page 1 has rendered with its text layer. Assets are cached from the initial load. A valid unused stream brings the synthetic text fixture to the target size, so these timings measure transfer, parsing, and simple first-page rendering.

| Measurement | Chrome 156.0.8078.47 | Edge 156.0.4314.50 |
| --- | --- | --- |
| 20 MiB first readable page | 897–1,025 ms, 10 of 10 under 2,000 ms | 907–1,021 ms, 10 of 10 under 2,000 ms |
| 200 metadata records, navigation to rendered catalog | 1,475 ms | 1,109 ms |
| 300 pages, peak active render surfaces | 3 canvases, 3,286,374 pixels total | 3 canvases, 3,286,374 pixels total |
| 300 pages, collected page JavaScript heap before, after scroll, after exit | 5.68 → 6.93 → 6.81 MiB | 5.71 → 6.90 → 6.79 MiB |

The 300-page test scrolls to six separated positions. Each rendered canvas stays under 3 million pixels. No page canvases remain after leaving the reader. The collected page heap omits worker and GPU allocations. The 200-record test seeds local metadata and cover Blobs and includes application startup and test polling in its timing.

The 20 MiB SHA-256 is `6e0b0a49718c282d6244221830c1ad832b8d554f581b92494483bf9ce81a96d0`. The 300-page SHA-256 is `e4acffaa8bcc0c2e12b74f39907052722279529b79b8441151bf2037c7e56960`. The 200-record catalog uses a generated cover from the three-page fixture.

Run `INFINITE_LIBRARY_PERF=1 npm run test:e2e -- tests/e2e/library.spec.ts --grep '@performance|bounded render window' --workers=1` after building. Set `INFINITE_BROWSER_EXECUTABLE` to the installed Chrome or Edge binary for the corresponding measurement.

## Files

- [Library catalog](../../src/features/library/library-screen.tsx), [import queue](../../src/features/library/library-import.tsx), and [storage repository](../../src/features/library/library-repository.ts)
- [PDF reader](../../src/features/library/reader-screen.tsx), [render window](../../src/features/library/virtual-pages.tsx), [highlights](../../src/features/library/highlights-panel.tsx), and [database migration](../../src/db/database.ts)
- [Browser tests and performance commands](../../tests/e2e/library.spec.ts), [synthetic PDF generator](../../tests/fixtures/synthetic-pdf.ts), [README](../../README.md), and [Build backlog](../backlog.md)
