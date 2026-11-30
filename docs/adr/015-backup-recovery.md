# ADR 015 · Workspace recovery scope and archive layout

## Context

The recovery milestone adds a portable archive, guided replacement, backup reminders, and a separate erase action. The owner approved per-area JSON files in place of the earlier single records file. [ADR 008](008-portable-backups.md)

## Decision

Use zip.js, a standard plaintext ZIP, per-area JSON, PDF binaries, and a SHA-256 checksum manifest covering every payload. Per-area files make validation errors specific, allow one JSON payload to be encoded or decoded at a time, make optional sections explicit, and let future format changes target individual data areas. Limit each area to 12 MiB and report the affected area when it exceeds that limit. Exclude device preferences, credentials, and session drafts. Offer PDF omission and a separate opt-in for Coach conversations. Validate without writes, then stage and switch one active generation under the shared workspace lock. Make a current-workspace backup the default pre-replacement path. Include in-app reminders, palette entry points, and confirmed local erasure in this milestone.

## Alternatives

Considered a single records payload, a custom container, and an encrypted wrapper. A custom container would require its own reader. Passphrase encryption needs a versioned authenticated stream format and a dedicated security test matrix.

## Consequences

Users can inspect backups with conventional ZIP tools and decide when to include private conversations. The archive needs safe storage. Restore replaces the current workspace and needs temporary storage for both generations. [Backup format](../backup-format.md)
