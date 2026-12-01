# Liminal backup format

## Format and privacy

A Liminal backup is a standard ZIP archive with the `.liminal.zip` suffix. A backup belongs to the learner and can be inspected with an ordinary ZIP tool. It contains personal data. Version 1 is plaintext. Use a secure folder or an encrypted drive to store it.

The manifest records the format identifier, format version, app version, database schema version, creation instant, selected sections, per-section record counts and the byte length and SHA-256 digest of each payload entry. The manifest describes the payloads and cannot include its own digest. Checksums detect damage. The format has no digital signature.

## Entries

`manifest.json` uses the identifier `liminal-backup`. Its `sections` maps section names to record counts, and `entries` maps exact paths to `{ "bytes": number, "sha256": string }`. The digest is 64 lowercase hexadecimal characters over the uncompressed bytes. The other JSON files contain UTF-8 arrays of records. They use the section names `notes`, `folders`, `tags`, `sheets`, `spreadsheets`, `spreadsheet-rows`, `habits`, `habit-logs`, `library`, `highlights`, `goals`, `milestones`, `calendar`, `links`, `weekly-reviews`, `settings`, and optionally `coach`. Each habit names its container in `sheets.json`. Schema 8 adds `spreadsheets.json` for metadata and `spreadsheet-rows.json` for sparse rows with exact raw text and formatting, keyed by sheet ID and row number. Older archives omit these two sections and restore with an empty spreadsheet catalog. The archive layout remains format version 1. External record associations for goals, habits and calendar items keep their labeled targets in `links.json`. Each PDF uses `files/<blobId>.pdf`; a cover uses `files/<blobId>.webp` when one was stored. No directory entries are required.

Schema 9 adds the optional per-cell `literal: true` marker inside `spreadsheet-rows.json`. Raw text and formatting remain exact. Older archives restore equals-prefixed and apostrophe-prefixed cells as literal text. In schema 9, unmarked equals-prefixed entries are formulas. Computed results and the dependency index are transient. Format version 1 and its checksums continue to cover the same payload paths.

The manifest's database schema version controls migration after validation. Per-area files that predate a table's introduction can be absent in older archives. The existing database migrations apply to records in memory during preview. Workspace generation identifiers do not travel in the archive.

Portable settings include workspace onboarding and display name. Theme, browser backup reminders, provider configuration, consent, tab drafts and credentials stay on the device. Coach conversations require a separate export choice. An export without PDF files omits Library originals, covers and highlights. Where supported, linked records retain their source labels and quotes.

## Bounds and validation

The limits are 50 MiB per PDF, 12 MiB per data-area JSON file, 16 MiB across structured payloads and 512 MiB total uncompressed payload. An oversized area produces a message naming the area. The format uses one file per area and does not split large sections into chunks. Validate entry count and paths before inflation. Refuse duplicate, absolute, traversing, undeclared, encrypted and non-regular entries, unsupported compression methods, and implausible size claims or compression ratios. Count actual output bytes during decompression. Check declared sizes and digests, then validate payload shapes and references. Check PDF signatures and open PDFs with the restricted reader loader. Unknown newer versions require an app update.

## Snapshot and replacement

An export reads a consistent IndexedDB snapshot under the workspace write lock after flushing pending edits. Stream one asset at a time to a selected file. A normal browser download uses the bounded fallback. Record success only when the output is finished.

Validation opens the chosen archive in read-only mode and writes no workspace data. After preview and confirmation, stage validated records and binaries in a new workspace generation. Under the write lock, verify the previewed workspace revision and switch the active pointer in a single IndexedDB transaction. A missed commit leaves the old workspace active. A completed commit exposes only the new generation. Retire the old generation and remove it separately so an interrupted cleanup has no effect on visibility.
