# ADR 005 · PDF reader

## Context

The Library must render original PDFs, expose selectable text for highlighting, and keep files on the device.

## Decision

Use the bundled worker and text layer from pdfjs-dist. Store the original Blob and page-local highlight anchors. Render a bounded window of pages.

## Alternatives

Considered embedding the browser's native PDF viewer and using a hosted PDF service.

## Consequences

Infinite controls local highlight anchors and text selection. It owns the toolbar, keyboard text panel, asset packaging, and PDF timing checks. [PDF.js API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html)
