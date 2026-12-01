# ADR 017 · Bounded local spreadsheet formulas

## Context

Milestone 9 shipped local worksheets with editable raw text. Learners now need formulas, and existing equals-prefixed text must keep its meaning. Sheets operate within a static, offline-capable app whose Coach cannot read any sheet content.

## Decision

Implement a bounded TypeScript interpreter, a single function registry, and incremental dependencies in a same-origin worker. Send only the current sheet’s sparse rows, column types, and time snapshot to the worker. Keep calculated results in memory. Publish only results that match the most recent worksheet state.

Keep formula text, formatting, and a compatibility marker in Dexie v9 and the existing format v1 archive. Copy and fill adjust unlocked references. Structural edits update stored references in the same undoable change. Sort and filter use transient views so calculation keeps stable addresses.

## Alternatives

A spreadsheet library would add a dependency and broaden the grammar and security review. Persisting results would need invalidation across migrations, devices, clocks, concurrent writes, and restore. Sorting stored rows would require a separate permutation and range policy.

## Consequences

Calculation works offline, stays within one sheet, and adds no runtime dependencies. The editor may briefly show a calculation indicator after changes. Large expressions return defined errors at documented limits. Growth Coach remains outside the calculation and data boundary. [Architecture](../architecture.md#formula-calculation-and-compatibility)
