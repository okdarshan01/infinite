# Security chore evidence · PDF.js update

| Field | Record |
| --- | --- |
| Stage | Build follow-up · dependency security chore |
| Date | 30 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository and upstream release inspection, npm audit, Vitest, Playwright, axe, synthetic PDF generation and performance measurement, Git, and GitHub CLI. |
| Starting point | Clean `main` at `b751092e` after Weekly Review PR #8 merged. |

## Assessment

The installed `pdfjs-dist@5.7.284` was in the vulnerable range for GHSA-hq66-cqwq-w95j (CVE-2026-16633). **The pre-fix Liminal app was not exploitable through the path described in that advisory.** It used the PDF.js core API without the viewer scripting manager or the sandbox, and the shipped CSP blocked inline scripts and JavaScript eval. This assessment follows the checked-in integration and the advisory’s prerequisites. [Vendor advisory](https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j)

| Pre-fix entry point | PDF.js calls and settings |
| --- | --- |
| Import validation and metadata | `validatePdf` checked file type, size and header before PDF.js. `preparePdf` read local bytes, hashed them and checked duplicates before calling `loadPdf`, then read `getMetadata` and generated the cover. |
| Reader open and resume | `OpenReader` read the stored Blob and called the same `loadPdf`. It got the first page and its viewport, then passed the parsed document to the reading UI. |
| Document loader | `getDocument` received `data`, packed CMaps and same-origin CMap, standard font, Wasm and ICC directories. `docBaseUrl` was `undefined`, `enableXfa` and `useSystemFonts` were `false`, `stopAtErrors` was `true`, verbosity was `ERRORS`, and `maxImageSize` was `16_000_000`. `enableScripting`, `useWorkerFetch`, `useWasm`, `isEvalSupported`, remote URL, and range transport were omitted. `GlobalWorkerOptions.workerSrc` was a bundled worker URL. |
| Page rendering and thumbnails | `getPage`, `getViewport` and `page.render` with `AnnotationMode.DISABLE`. Catalog covers and reader thumbnails used the same render helper as pages. |
| Text layer and find | `getTextContent({ includeMarkedContent: true })` fed the core `TextLayer`. Find used plain `getTextContent`. The app cleaned up text layers on cancellation or closing. |
| Outline | `getOutline`, `getDestination` and `getPageIndex` resolved internal jumps. The reader excluded URL entries. It did not create an annotation layer, open attachments or call the scripting API. |
| Browser policy | Vite built a CSP meta tag with same-origin scripts and `wasm-unsafe-eval`, same-origin connections, and no allowance for inline scripts or JavaScript `eval`. The sandbox was absent from the build and `quickjs-*` files were excluded. |

## Remediation

- Upgraded to `pdfjs-dist@6.5.438`, the stable npm release at the time of verification. `getDocument`, `GlobalWorkerOptions.workerSrc`, `page.render`, `TextLayer`, and the package directories used by Liminal retained their interfaces. PDF.js v6.5 adds an optional renderer worker. The loader disables that path to keep the existing canvas lifecycle. The matching parser worker, CMaps, fonts, ICC data and image decoders are served locally under `/liminal/`; QuickJS and the PDF sandbox are omitted. The lockfile also updates the package’s optional Node canvas dependency. [PDF.js 6.0 release notes](https://github.com/mozilla/pdf.js/releases/tag/v6.0.227), [security release notes](https://github.com/mozilla/pdf.js/releases/tag/v6.2.108), [PDF.js 6.5 release notes](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438)
- Kept one byte-only document loader with fixed options. `enableScripting: false` states the policy explicitly. It is a viewer option, and the core reader enforces the policy by excluding the viewer scripting integration entirely. XFA stays off, annotations stay disabled, and external document destinations stay inactive. The main-thread support-file factory admits only bundled paths and rejects redirects. [ADR 014](../adr/014-pdf-security.md)
- Tightened the production CSP to deny by default and explicitly allow the bundled resources the app uses. The public build has no live Coach host. The isolated Coach test build uses its same-origin mock.
- Added a unit check that the fixed policy survives extra caller arguments and a unit check for bundled asset validation. Added browser regressions for a synthetic PDF containing ordinary document-level and open-action script canaries and for deliberate inline-script blocking. Added weekly Dependabot updates and a CI gate for high or critical production advisories.

## Dependency audit

Commands run before and after were `npm ls pdfjs-dist`, `npm audit --omit=dev --json`, and `npm audit --json`. The production and all-dependency JSON outputs were identical at each revision. The severity counts and direct finding from those outputs are reproduced below. The new `npm audit --omit=dev --audit-level=high` gate also returned `found 0 vulnerabilities` on the patched lockfile.

```text
Before npm ls
└── pdfjs-dist@5.7.284

Before npm audit (production and all)
pdfjs-dist  >=5.6.83 <6.2.108
Severity: high
PDF.js: Arbitrary JavaScript execution upon opening a malicious PDF
https://github.com/advisories/GHSA-hq66-cqwq-w95j
Direct dependency: node_modules/pdfjs-dist
fixAvailable: pdfjs-dist@6.5.438 (SemVer major)
{"info":0,"low":0,"moderate":0,"high":1,"critical":0,"total":1}

After npm ls
└── pdfjs-dist@6.5.438

After npm audit (production and all)
{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0}
```

## Verification

- Node 24.22.3 passed formatting, ESLint, strict TypeScript, 184 Vitest tests, and the production build. All 50 Playwright tests passed on local Chrome with the production and isolated Coach builds.
- A synthetic JPEG 2000 PDF rendered the expected pixel in dev and production preview at `/liminal/`, including after an offline reload. The smoke check observed OpenJPEG Wasm loading and verified that a CMap, a standard font, the ICC profile and all three Wasm assets returned their bytes while offline. The production precache includes the worker and support assets, and the build excludes the PDF scripting sandbox and QuickJS.
- The Library suite covers valid imports, duplicate detection, corrupt, fake and password-protected files, scroll, zoom, text search, outlines, thumbnails, durable highlights and note links, resume, and offline scanned and text PDFs. The repository contains no Hindi or Gujarati PDF fixtures.
- The new synthetic action test verified a readable PDF with zero script canary effects and no scripting asset requests. The inline CSP test deliberately generated one expected browser policy diagnostic and confirmed that the script marker was absent. Normal checked flows reported zero browser warnings or errors, off-origin requests and axe violations.

## Performance comparison

Ran the three existing Library benchmarks with one worker in Chrome 156.0.8078.47 and Edge 156.0.4314.50 on the same Ubuntu 24.04.5, Intel Core i5-11300H machine before and after the change. The two timing tests use a 1440 × 900 viewport. The 20 MiB test measures navigation to a readable first page over ten reloads. The 200-record catalog time includes navigation and test polling. The 300-page heap readings are collected page JavaScript heap before scrolling, after six jumps, and after leaving the reader. They exclude worker and GPU memory. The archived Library milestone used the earlier `/infinite/` build. [Archived measurements](05-build-m3-library.md#measurements)

| Browser and metric | Library milestone | Main before | Patched | Change from main |
| --- | ---: | ---: | ---: | ---: |
| Chrome · 20 MiB range and median | 897–1,025 ms | 859–942 ms (895.0 ms) | 858–962 ms (884.5 ms) | −1.2% median |
| Edge · 20 MiB range and median | 907–1,021 ms | 948–1,221 ms (982.5 ms) | 881–985 ms (910.5 ms) | −7.3% median |
| Chrome · 200-record catalog | 1,475 ms | 980 ms | 999 ms | +1.9% |
| Edge · 200-record catalog | 1,109 ms | 1,337 ms | 1,357 ms | +1.5% |
| Chrome · 300-page heap | 5.68 → 6.93 → 6.81 MiB | 5.88 → 7.12 → 7.01 MiB | 5.95 → 7.19 → 7.08 MiB | +1.3% maximum |
| Edge · 300-page heap | 5.71 → 6.90 → 6.79 MiB | 5.91 → 7.11 → 7.02 MiB | 5.95 → 7.19 → 7.08 MiB | +1.1% maximum |
| Both · 300-page peak render surfaces | 3 canvases, 3,286,374 pixels | 3 canvases, 3,286,374 pixels | 3 canvases, 3,286,374 pixels | 0% |

All 20 patched first-page loads finished within two seconds. Both browsers removed all PDF canvases on leaving the 300-page reader. No measured regression exceeded 10% against the same-session `main` baseline. **Historical comparison flag:** Edge's patched catalog timing was 22.4% slower than the archived milestone. The pre-upgrade `main` timing was already 20.6% above that archived value. The current before/after runs each have one catalog sample per browser.

After building, run `liminal_library_perf=1 npm run test:e2e -- --project=production tests/e2e/library.spec.ts --grep '@performance|bounded render window' --workers=1`. Set `liminal_browser_executable` to the matching Chrome or Edge binary.

## Files

- [PDF.js loader and renderer](../../src/features/library/pdf-engine.ts), [bundled assets and CSP](../../vite.config.ts), [package manifest](../../package.json), and [lockfile](../../package-lock.json)
- [Loader tests](../../src/features/library/pdf-engine.test.ts), [Library browser tests](../../tests/e2e/library.spec.ts), and [synthetic fixtures](../../tests/fixtures/synthetic-pdf.ts)
- [CI](../../.github/workflows/ci.yml), [Dependabot](../../.github/dependabot.yml), [README security policy](../../README.md#security), and [ADR 014](../adr/014-pdf-security.md)
