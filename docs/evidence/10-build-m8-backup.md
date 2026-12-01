# Stage 3 evidence · Build milestone 8 · Backup and Restore

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, Backup and Restore |
| Date | 1 December 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Capabilities used | Repository and dependency inspection, TypeScript, React, IndexedDB and Web Locks, synthetic data generation, Vitest and Testing Library, Playwright and axe, browser process measurement, Git, and GitHub CLI. |
| Starting point | `main` at `ccc03b21` after the PDF.js security PR #9 merged. Rebased to `b32f0d68`, including its Router, Vitest, jsdom, Node types, and PWA dependency updates. |

## Work completed

- Designed a versioned portable ZIP with per-area JSON, PDF originals and covers, section counts, and a SHA-256 digest for every payload. The first commit contains the approved architecture, format, and ADR changes. The zip.js 2.25.1 dependency is BSD-3-Clause, has no npm runtime dependencies, and supports seekable reads and streamed writes without another format or library.
- Added offline validation and a comparison preview, safety export, typed replacement, and generation-based activation. Existing database migrations run during read-only validation. A failed or interrupted stage stays invisible. Other tabs pause editing during the operation and reopen the activated workspace after commit.
- Added PDF omission, opt-in conversation export, last backup date, local reminders, palette entry points, and separately confirmed erasure. Keep device appearance on restore. Clear Coach connection and consent on workspace replacement.
- Added synthetic tests for all areas, archive integrity, older and newer schema versions, exact table and PDF round trip, failure injection, concurrent tabs, session-key exclusion, and offline and accessible recovery.

## Decisions and limits

- The owner approved per-area files in place of one `records.json`. A 12 MiB per-area limit has a file-specific error. The 16 MiB combined structured limit, 50 MiB per PDF, 512 MiB payload limit, and 128 MiB buffered-download limit remain in force.
- The earlier plan included full backup and replacement. Milestone 8 also covers optional sections, keyboard launch commands, in-app reminders, and local erasure. Merge restore remains deferred. Archives use plaintext ZIP. Passphrase encryption remains deferred.
- The reminder starts 14 local days after the last recorded backup or workspace creation if a backup has never been made. A snooze lasts seven days.
- Exports flush pending edits in the initiating tab and use an exclusive, consistent snapshot of committed records across tabs. Browser fallback records completion when the archive is prepared and the download is handed to the browser. The browser manages the final save destination.
- A safety copy of the previous workspace is optional after explicit acknowledgment. Replacement requires space for both generations during staging. An offline browser can still show first run immediately after erase. Reloading offline after cache removal requires a fresh online installation.

## Verification

- Node 24.22.3 passed formatting, ESLint, strict TypeScript, the production build, and 201 Vitest unit and component tests. The final verification used a clean locked install after rebasing. The production npm audit reported zero vulnerabilities.
- All 59 Playwright tests passed in Chrome. Backup coverage includes clean-profile restore, a safety download, corrupt and unsupported files, cancellation, multi-tab replacement, offline mobile keyboard use, older-schema migration, reminders, and erasure with a second tab open and unrelated cache and storage preservation.
- Axe reported zero violations for Backup, restore preview, and erase dialogs in both themes. The monitored recovery flows reported no browser errors or warnings and made no off-origin requests. The isolated Coach test exported real mock conversation records with their configured synthetic session key absent from the complete archive bytes.

## Performance

Chrome 156.0.8078.47 on Ubuntu 24.04.5 and an Intel Core i5-11300H ran the production preview using Node 24.22.3. Each fixture contained 1,000 synthetic notes and unique 25 MiB PDFs. The 100 MiB run used a regular browser download. The 200 MiB run wrote through a real File System Access writable stream backed by an origin-private file, exercising direct streaming without an interactive picker. Restore time includes file validation, preview, confirmation, staging, and activation.

| Library size and operation | Time | Browser RSS baseline → sampled peak | Rendered frames | Longest sampled frame gap |
| --- | ---: | ---: | ---: | ---: |
| 100 MiB · download | 1.39 s | 993 → 1,272 MiB | 73 | 67 ms |
| 100 MiB · validate and replace | 2.50 s | 1,263 → 1,265 MiB | 124 | 67 ms |
| 200 MiB · stream to file | 1.99 s | 1,043 → 1,287 MiB | 121 | 17 ms |
| 200 MiB · validate and replace | 4.23 s | 1,287 → 1,585 MiB | 207 | 67 ms |

RSS is the sum of Chrome process resident memory sampled every 125 ms. It includes browser overhead and may count shared pages more than once. Frame observations show the UI continued rendering through each operation. The workload uses valid synthetic PDF padding and is a size test rather than a limit on arbitrary PDF parsing time.

After building, run `liminal_backup_perf=1 npm run test:e2e -- --project=production tests/e2e/backup.spec.ts --grep '@performance' --workers=1` on Linux. Set `liminal_browser_executable` to the installed Chrome binary to match the measurement.

## Files

- [Backup format](../backup-format.md), [ADR 015](../adr/015-backup-recovery.md), [architecture](../architecture.md#backup-and-large-pdfs), and [usage guidance](../../README.md#backup-and-restore)
- [Archive](../../src/backup/archive.ts), [validation](../../src/backup/validation.ts), and [transactional operations](../../src/backup/operations.ts)
- [Backup screen](../../src/features/settings/backup-screen.tsx), [reminder](../../src/features/settings/backup-reminder.tsx), and [backlog](../backlog.md#epic--find-and-recover)
- [Unit and atomicity tests](../../src/backup/backup.test.ts), [component tests](../../src/features/settings/backup-components.test.tsx), and [browser tests and benchmarks](../../tests/e2e/backup.spec.ts)
