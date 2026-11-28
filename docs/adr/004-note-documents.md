# ADR 004 · Rich-text documents

## Context

Notes need keyboard-friendly rich text, portable storage, and plain-text search.

## Decision

Use TipTap with a small extension set, store its document JSON, and derive plain text locally. Validate imported documents against the enabled schema.

## Alternatives

Considered raw contenteditable with HTML persistence and a Markdown textarea.

## Consequences

Structured documents make formatting and imports predictable. Changes to editor nodes need compatibility and keyboard checks. Load the editor with its feature route. [TipTap document content reference](https://tiptap.dev/docs/editor/api/commands/content/set-content)
