# ADR 002 · Static hosting and routing

## Context

GitHub Pages must serve a static artifact under a repository base path. Opening and refreshing a note or PDF link should work there and offline.

## Decision

Use React Router's HashRouter and Vite's repository base path. Deploy to GitHub Pages using the static artifact.

## Alternatives

Considered clean paths with a custom 404 rewrite and generating an HTML file for each route.

## Consequences

The fragment identifies the app route while the static host receives the base asset URL. URLs include a hash. Verify deep links, fonts, workers, and PWA scope on the repository subpath. [React Router HashRouter reference](https://reactrouter.com/api/declarative-routers/HashRouter), [Vite deployment guide](https://vite.dev/guide/static-deploy#github-pages)
