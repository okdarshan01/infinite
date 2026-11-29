# Stage 3 evidence · Build milestone 2 · Notes

| Field | Record |
| --- | --- |
| Stage | 3 of 8 · Build, B2 Notes slice |
| Date | 29 November 2026 |
| Model | Codex, based on GPT-6. The exact variant was unavailable in this session. |
| Codex capabilities | Repository inspection, TipTap documentation research, editor and IndexedDB implementation, shell and Git commands, Vitest, Playwright, and axe. |

## Changes

- Replaced the Notes placeholder with a responsive note list, editor, folders and tags, and a recent-notes view. Added note search, palette integration, keyboard navigation, duplicate, and Markdown and text downloads.
- Added a TipTap editor with headings, bold, italics, bullet and numbered lists, undo and redo, and a keyboard-operable block menu. Paste accepts plain text without importing remote resources.
- Added the Dexie v2 migration, organization and lifecycle operations, revision-checked writes, and a method for appending blocks with a future Library source label. Existing goal records can be linked from a note.
- Implemented debounced autosave with retry, explicit status, a transient reload checkpoint, and cross-tab updates. A stale save preserves the draft and offers recovery. Delete flows require confirmation, and Trash supports restoration.

## Backlog and scope

- Completes **N1 · Write and link a note**. Integrates the Notes portions of D1 and D2. Goals and Library feature work remain separate.
- The plan's root redirect leads to Notes and its Recent notes view. Rich text follows the plan's limited format set. Revision checks follow the architecture's draft recovery rule when two tabs edit the same note.
- The application cannot guarantee a final IndexedDB write if the browser or device shuts down abruptly. The checkpoint protects immediate reloads in the same tab when session storage is available, and Infinite warns before leaving with a pending draft.

## Dependencies

TipTap React binds the editor to the existing React shell. StarterKit supplies the approved document schema, formatting, and history. TipTap's ProseMirror package supplies the schema-aware plain-text paste operation and matches the editor's peer dependencies. These packages are bundled with the lazy Notes route and share TipTap's release cycle.

## Verification

- Formatting, lint, type checks, 37 unit and component tests, and the production build passed on Node 24.22.3.
- All 10 Notes Playwright tests passed on CI's pinned Chromium 159.0.8154.6. Axe reported zero violations in the tested Notes views in both themes. Browser diagnostics recorded zero warnings, errors, or outbound app requests.
- With 1,050 synthetic notes loaded, warm note search rendered results in 79.3 ms at p95 over 20 queries. The list renders 60 rows at a time.
- Tests exercise rapid reload with the note's IndexedDB write held behind the workspace lock, migration from populated v1 data, quota failure and retry, revision conflicts, clean two-tab sync, offline editing, and permanent-deletion confirmation.

## Files

- [Notes screen](../../src/features/notes/notes-screen.tsx), [editor](../../src/features/notes/rich-note-editor.tsx), and [notes repository](../../src/features/notes/notes-repository.ts)
- [Autosave](../../src/features/notes/note-autosave.ts), [database migration](../../src/db/database.ts), and [browser tests](../../tests/e2e/notes.spec.ts)
- [README](../../README.md) and [Build backlog](../backlog.md)
