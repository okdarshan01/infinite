# ADR 011 · Growth Coach workflow and verification

## Context

The Growth Coach milestone adds a fuller chat workflow, individual context removal, and explicit note and goal actions. Live access still depends on the privacy and safety release gate in [ADR 009](009-coach-provider.md). The shipped Pages build uses a same-origin connection policy.

## Decision

Exercise setup, test connection, preview, streaming, stop, retry, and regenerate in a separate Playwright build against a same-origin mock. Keep the production Coach focused on offline reflection, settings, and human help. Keep one local conversation, a session-only key, and plain-text replies. Reply actions require the learner to select an existing note or review and submit the existing goal form.

## Alternatives

Considered adding the mock to the public build, opening the static connection policy for arbitrary HTTPS providers, and testing the adapter solely with isolated transport mocks.

## Consequences

The production artifact has no provider setup, and test traffic never reaches a provider. The automated browser suite covers both public and connected workflows. Live provider presets or wider sharing require an explicit release decision and privacy review. The phrase list and regional resources need continued review before activation.
