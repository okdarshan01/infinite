# ADR 010 · Quality gates and delivery

## Context

A solo build needs a fast feedback loop and a reproducible static release without sending workspace data to CI.

## Decision

Use ESLint, Prettier, Vitest with Testing Library, and Playwright with axe. Start GitHub Actions CI on the first Build PR and deploy passing release artifacts through GitHub Pages. Use synthetic fixtures and mock provider traffic.

## Alternatives

Considered manual-only checks, end-to-end-only tests, and publishing from a locally built output branch.

## Consequences

PR failures are visible early and a checked version can be deployed repeatably. Browser tests need maintained fixtures and stable selectors. Manual keyboard and screen-reader checks remain part of release.
