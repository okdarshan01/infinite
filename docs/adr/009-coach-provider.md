# ADR 009 · Growth Coach provider boundary

## Context

Optional AI needs a provider while Infinite has no backend or account. Learners need control over what leaves the browser and an accessible response path for crisis language.

## Decision

Provide offline coaching and reviewed help. Build a gated OpenAI-compatible streaming adapter with a session-only BYOK key, explicit context and destination preview, and local crisis handling. Test through a mock provider.

## Alternatives

Considered a server-side proxy, a bundled on-device model, and a fixed browser API provider.

## Consequences

Core coaching is usable offline. Live access stays deferred until a browser-permitted provider and privacy and safety evidence meet the release gate. Provider policy and browser CORS limit which endpoints can use the adapter. [OpenAI key safety guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)
