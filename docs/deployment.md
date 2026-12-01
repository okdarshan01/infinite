# Early deployment

Liminal’s early preview uses GitHub Pages and the `/liminal/` repository base. The formal Ship stage covers the v1.0.0 release, release notes, and final release checks. [Preview URL](https://okdarshan01.github.io/liminal/)

## Publish and verify

In **Settings → Pages**, choose **GitHub Actions** as the publishing source. The repository uses the official Pages actions with full commit pins. The workflow relies on GitHub’s automatic job identity and needs no repository secrets or manually supplied credentials. [GitHub Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

1. A push to `main` runs **Deploy Liminal to Pages**. To redeploy the current main commit, open that workflow in Actions, choose **Run workflow**, and select `main`.
2. The build job verifies the Pages base reported by GitHub, installs the lockfile, runs CI checks including Playwright, and runs the smoke suite against the production output. Only the passing `dist/` artifact is uploaded for Pages.
3. The deploy job publishes to the `github-pages` environment. The run summary links to the URL. The **Verify the live site** job checks the same browser flows against that URL. The concurrency group lets an active run finish before a newer deployment starts.

For a local run, build once and run `npm run test:smoke`. The suite starts a static server on `127.0.0.1:4175` that serves the artifact under `/liminal/` and returns the artifact’s `404.html` for missing paths. To use the same test against Pages, set `liminal_smoke_url` to the published HTTPS URL. Chromium must be installed through Playwright.

## Roll back

If the live smoke fails, download the failed run’s `pages-live-smoke-report` artifact and open the last successful **Deploy Liminal to Pages** run. Choose **Re-run all jobs** to rebuild and deploy that run’s commit. This recreates its artifact even after the original expires. Re-running only the smoke job checks the currently published site. If there is no earlier working deployment, fix the issue on `main` and deploy again. A workflow rollback does not restore browser-local workspace data.

## Change the base path

Change `appBasePath` in `app.config.ts` to the published path, with a leading and trailing slash. Vite uses it for the app, PDF assets, and fallback. The manifest, scoped worker, and smoke fixture follow it. Update the published URLs in README and this guide and confirm Pages reports the same path before deploying. The browser database still belongs to the origin, so moving to another origin requires exporting and restoring workspace data there.

Use canonical links such as `/liminal/#/notes` and `/liminal/#/settings/backup` when sharing routes. When opened directly, clean aliases such as `/liminal/notes` first receive Pages’ fallback response and then become canonical hash URLs. Unknown routes display Liminal’s not-found screen. [Routing decision](adr/002-static-routing.md)
