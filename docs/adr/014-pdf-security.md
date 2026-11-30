# ADR 014 · Render untrusted PDFs with a restricted loader and static CSP

## Context

Liminal renders learner-imported PDFs in a browser origin that also holds private workspace data. GHSA-hq66-cqwq-w95j affects the previous PDF.js package version when PDF viewer scripting is active and the hosting origin lacks an effective script-blocking CSP. GitHub Pages serves the app as static files and gives the app no response-header configuration. [Vendor advisory](https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j)

## Decision

- Use the patched PDF.js 6.5.438 core and its matching parsing worker. Use it through a single byte-only loader. The wrapper passes `enableScripting: false` explicitly. PDF.js exposes that setting at the viewer level, so the core integration excludes the scripting manager, sandbox and QuickJS assets entirely. XFA is off, canvas rendering excludes PDF annotations, and outline navigation accepts only internal destinations.
- Serve the worker, CMaps, fonts, ICC profile and image decoders from `/liminal/` with the app and precache them. The page fetches support bytes through a factory that accepts only the bundled directories and simple filenames and rejects redirects. PDF.js resolves its fixed-name ICC profile and image decoder fallbacks from the bundled worker paths. Keep the v6 optional renderer worker off and retain the existing page canvas lifecycle.
- Prepend a CSP meta tag to the production document. Deny resources by default. Allow same-origin app scripts, styles, fonts, worker and install manifest. Allow Wasm compilation for the PDF image and colour decoders, same-origin and Blob images for local covers, and same-origin connections for bundled support assets and the test-only Coach mock. Block inline scripts, inline script handlers, JavaScript eval, frames, plug-ins, base overrides and form submissions. The local Vite development server uses its own hot-reload tooling.
- The public Coach remains gated, so there is no approved live provider host. A future live connection requires a reviewed production build with an exact provider origin in `connect-src` and the existing per-send destination check and consent flow. [Coach release decision](011-coach-milestone.md)

## Alternatives

An upgrade alone leaves safeguards implicit. Disabling Wasm would remove the policy allowance for Wasm and switch image decoders or colour conversion to fallback behavior. A wildcard HTTPS policy could support arbitrary providers and would remove the origin allowlist enforced by the browser. A host with configurable headers could enforce additional controls, including `frame-ancestors`.

## Consequences

The existing text and canvas reader, links to workspace notes, and offline reading remain available. PDF actions and interactive form content stay disabled. The deployment policy applies to the app document. Pages on the same origin share browser privileges according to the architecture’s origin decision. Verify the policy on each release that changes PDF.js, app assets, hosting, or Coach connections. [PDF reader decision](005-pdf-reader.md)
