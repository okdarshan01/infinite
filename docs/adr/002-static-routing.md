# ADR 002 · Static hosting and routing

## Context

GitHub Pages must serve a static artifact under a repository base path. Opening and refreshing a note or PDF link should work there and offline.

## Decision

Use React Router's HashRouter and Vite's repository base path. Deploy to GitHub Pages using the static artifact. The early deployment adds a `404.html` copy of the built entry page to accept clean path aliases. The app normalizes those paths to hash URLs before the router mounts.

## Alternatives

Considered a history router that would rely on a 404 fallback for every deep link, and generating one HTML file per route.

## Consequences

The fragment identifies the app route while the static host receives the base asset URL. Canonical hash URLs receive HTTP 200. Clean aliases initially receive the host’s HTTP 404, then open the corresponding route in the app. Verify deep links, fonts, workers, and PWA scope on the repository subpath. [React Router HashRouter reference](https://reactrouter.com/api/declarative-routers/HashRouter), [GitHub Pages custom 404 documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-custom-404-page-for-your-github-pages-site)
