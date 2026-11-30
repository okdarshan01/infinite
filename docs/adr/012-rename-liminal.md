# ADR 012 · Rename product from Infinite to Liminal

## Context

The GitHub repository moved to `okdarshan01/liminal`. The product needs an identity and install assets for the new Pages address. Existing browser workspaces still need to open at the new subpath on the same origin.

## Decision

Use Liminal in product copy and titles, and liminal for public technical names. Use a threshold mark for the wordmark, favicon, and install icons. Configure the current Pages path in [app.config.ts](../../app.config.ts) and derive the manifest identity, start URL, scope, and browser test URLs from it.

## Storage identifier exception

| Identifier | Purpose |
| --- | --- |
| `infinite-workspace` | The existing IndexedDB database. Its schema and record identifiers remain stable. |
| `infinite-workspace` | The browser write lock used to coordinate both older tabs and the renamed build. |
| `infinite:tab-draft:` | The sessionStorage namespace for interrupted note edits. |

Theme and onboarding still use the existing device and workspace settings rows. The app defines no branded localStorage key. The new service worker removes the exact old `infinite-precache-v2-<origin>/infinite/` and `infinite-precache-v2-<origin>/Infinite/` caches after activation. It leaves unrelated caches alone.

## Consequences

The new static app opens same-origin browser data directly. The current install identity is `/liminal/`. An existing launch shortcut may still point at `/infinite/`. Opening the new address and installing the new identity creates a current shortcut. Prior evidence and Git history retain the original name.
