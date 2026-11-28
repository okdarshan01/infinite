# ADR 003 · Local persistence

## Context

Notes, goals, text highlights, and original PDF bytes require client-side storage, efficient lookup, and coordinated writes.

## Decision

Store persistent app data with Dexie over IndexedDB. Use versioned schemas, transactions, reactive queries, and workspace generation keys. Coordinate multi-tab transactions with Web Locks and verify revisions on writes.

## Alternatives

Considered raw IndexedDB, Web Storage, and a local database compiled to WebAssembly.

## Consequences

Dexie provides a migration and transaction layer without app infrastructure. Quotas and browser eviction still apply. Recovery needs portable backups and tested migrations. [Dexie design notes](https://dexie.org/docs/Tutorial/Design)
