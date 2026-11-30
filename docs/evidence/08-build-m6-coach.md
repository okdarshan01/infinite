# Stage 3 evidence · Build milestone 6 · Growth Coach

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, B4 Growth Coach |
| Date | 30 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inspection, React and Dexie implementation, local resource verification, Vitest, Testing Library, Playwright, axe, shell, Git, and GitHub CLI. |

## Changes

- Added offline study prompts, a reflection draft in tab memory, a first-use privacy notice, and persistent human-help access.
- Built a separate Playwright mock experience for session-key setup, connection test, exact single-use context previews, streaming, abort, retry, and regeneration.
- Reused local progress summaries, added explicit note excerpt selection, and kept all four context categories off by default. Confirmation checks for workspace revisions and changes to permissions.
- Added a single local chat with clear history, interrupted and stopped states, safe text rendering, and explicit note and goal actions. No dependency was added.
- Added reviewable English and transliterated Hindi and Gujarati crisis patterns. Detected drafts stay in the composer and bypass chat history and transport.

## Scope decisions

- Added reply handoffs and fuller chat verification to the plan and backlog. [ADR 011](../adr/011-coach-milestone.md) records the test-build split.
- The release gate keeps live provider setup and outbound requests disabled. Credentials are session-only. The architecture limits context to goal summaries, computed streaks, selected note excerpts, and independently approved chat history. Calendar, reading activity, note titles, table counts, and direct PDF highlight attachments are outside that boundary.
- The architecture specifies one local conversation and plain-text replies. A new conversation starts with confirmed history deletion. Renaming and maintaining multiple conversations and Markdown formatting remain outside scope.
- C1 and C2 are complete. C3 remains a release integration story that includes backup and release qualification.

## Human-help resources

| Country | Resource | Source | Verified |
| --- | --- | --- | --- |
| India | Tele MANAS | [Government of India Tele MANAS](https://telemanas.mohfw.gov.in/home) | 30 November 2026, checked through the helpline lookup |

[Find a Helpline](https://findahelpline.com/) is the international fallback. The app includes direct regional contact details only for India. Online directories and official websites need connectivity.

## Verification

- Node 24.22.3 passed formatting, ESLint, strict TypeScript, the production build, and 160 Vitest tests.
- All 41 Playwright tests passed on Chromium, with 37 in the production project and four in the isolated mock project. Axe reported zero violations in the tested Coach views and overlays. Coach browser diagnostics reported zero errors and warnings.
- A preliminary three-worker run exceeded the existing Library test's time limit. The unchanged production suite passed with two workers.
- The production asset check found no mock credentials or mock server code.

The browser suite verifies the public and mock builds independently. It checks offline help, privacy, exact preview and request parity, consent changes, real stream cancellation, error recovery, credential handling, local persistence, expected network destinations, keyboard flows, and axe.

## Files

- [Coach screen](../../src/features/coach/coach-screen.tsx), [settings](../../src/features/coach/coach-settings-screen.tsx), and [provider transport](../../src/features/coach/coach-provider.ts)
- [Crisis policy](../../src/features/coach/coach-policy.ts), [resources](../../src/features/coach/support-resources.ts), [local history](../../src/features/coach/coach-repository.ts), and [migration](../../src/db/database.ts)
- [Public browser test](../../tests/e2e/coach-public.spec.ts) and [mock browser tests](../../tests/e2e/coach-mock.spec.ts)
- [Product plan](../02-plan.md), [backlog](../backlog.md), and [README](../../README.md)
