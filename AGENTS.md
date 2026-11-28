# Working on Infinite

Infinite is a premium, calm personal workspace for students and self-learners who want to connect what they read, write, and practice to their goals. The one-month individual project uses Codex to build a local-first browser app with Notes, Sheets, Library, Goals and Calendar, Weekly Review, and a planned opt-in Growth Coach. The core workspace stores data in the browser and supports export and import. Infinite has no backend or accounts. Any Growth Coach integration uses the user's own API key, stored only on their device, and sends workspace context to the chosen provider only with explicit permission.

## Lifecycle

| Stage | Done when |
| --- | --- |
| 1. Understand | The problem, users, competitive landscape, MVP boundaries, success criteria, risks, and recommended defaults for open questions are documented. This stage produces documents only. |
| 2. Plan | The core workflows, milestones, architecture, data and recovery strategy, and acceptance checks are specified. The highest-risk assumptions have a validation plan and each MVP feature has a definition of done. |
| 3. Build | MVP features work through their intended entry points, have automated tests, and are delivered through focused feature branch PRs. |
| 4. Test | The automated suite and manual checks pass, including accessibility, performance, and backup and restore. Known defects in the shipped scope are fixed and rechecked. |
| 5. Review | The staged release has been reviewed for product fit, UX, accessibility, maintainability, privacy, and safety. Release-blocking findings are resolved and verified. |
| 6. Document | A first-time user can get started and recover from a backup using the user guide. A maintainer can set up, verify, and release the app using the project documentation. |
| 7. Ship | The versioned static release is available at its intended URL, release notes are published, and smoke tests pass on the deployed version. |
| 8. Automate | Repeatable checks, builds, and releases are automated as appropriate. A clean run passes and failures are visible and actionable. |

At the end of every stage, append an entry to the evidence pack in `docs/evidence/`. Link the deliverables, record how they were verified, and note any open decisions. Follow the [evidence pack guide](docs/evidence/README.md).

## Working agreements

- Make small, focused commits with Conventional Commit messages. For Build-stage features, work on branches and open pull requests.
- Never commit secrets, credentials, or `.env` files. Keep API keys out of source, fixtures, logs, and workspace exports.
- Build original work for this repository. Never reuse code from any earlier project, including one also named Infinite. Keep confidential employer code, customer data, and real personal data out of the repository. Use synthetic fixtures.
- Ship every feature with tests that cover its primary workflow and meaningful failure cases.
- Prefer few dependencies. For each new dependency, explain its purpose, why existing options are insufficient, and its impact on maintenance in the PR.

## UX principles

- Use a restrained, classic palette, serif display type, a clean sans-serif body, and generous spacing.
- Make workflows keyboard-friendly with visible focus, predictable navigation, and accessible names for controls. Check contrast and screen-reader behavior in the shipped flows.
- Give empty, loading, and error states specific copy. Offer a clear next action or recovery step where one exists.
- Every visible button must work or have a clear disabled state with a reason. Use product copy and intentional examples throughout. Never use lorem ipsum.
