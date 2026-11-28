# ADR 008 · Portable backups and atomic restore

## Context

Browser-local work can be lost when site data is cleared. A useful backup includes cross-module references and original PDFs, including workspaces larger than a comfortable in-memory download.

## Decision

Use a versioned ZIP with JSON records and binary PDF entries. Use zip.js with streamed output where available and a bounded fallback. Validate imports in a staging workspace and activate by switching one pointer transaction after confirmation.

## Alternatives

Considered base64 JSON, separate file exports, and writing directly into the active workspace.

## Consequences

Users get a portable full backup. Staging uses temporary storage, and restore needs quotas, cleanup, and multi-tab tests. [zip.js documentation](https://github.com/gildas-lormeau/zip.js)
