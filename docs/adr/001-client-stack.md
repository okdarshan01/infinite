# ADR 001 · Client stack

## Context

Infinite needs an original interactive UI, a static build, and a toolchain an individual can maintain in one month.

## Decision

Use Vite, React, and TypeScript in strict mode. Use npm with a lockfile, and pin the supported Node LTS line in the first Build milestone.

## Alternatives

Considered a vanilla TypeScript client and a React framework with server rendering.

## Consequences

The client stays deployable as a static artifact. React handles UI composition, and strict type checks cover routes, records, and provider events. The app owns feature boundaries and loading behavior.
