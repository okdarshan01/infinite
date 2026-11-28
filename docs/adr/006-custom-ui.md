# ADR 006 · Custom UI and type

## Context

Infinite calls for a classic visual identity, two themes, and few runtime dependencies.

## Decision

Use plain CSS, CSS variables, and CSS Modules. Build accessible primitives on native controls and self-host Source Serif 4 and Source Sans 3 with their licenses.

## Alternatives

Considered a utility CSS framework, a component library, and hosted web fonts.

## Consequences

Tokens control the visual system and apply across routes. The project owns focus, keyboard behavior, and state design. Font size and contrast enter the release checks.
