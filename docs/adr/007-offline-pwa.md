# ADR 007 · Install and offline shell

## Context

Infinite should reopen on supported browsers without a connection after the first successful precache.

## Decision

Use vite-plugin-pwa with a Workbox-generated service worker to precache same-origin versioned build assets. Prompt before activating an update and save pending edits first.

## Alternatives

Considered a hand-written service worker and a regular online-only static build.

## Consequences

Offline support covers lazy feature assets and the PDF worker as well as the shell. Test installability, update behavior, and the actual deployed subpath. Service-worker caches contain public assets only. [Vite PWA guide](https://vite-pwa-org.netlify.app/guide/)
