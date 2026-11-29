import type { TextContent } from 'pdfjs-dist/types/src/display/api';
import { normalizeRectangles } from './library-domain';

export type TextRange = { start: number; end: number };

export function pageText(content: TextContent) {
  let text = '';
  const runs: { start: number; end: number }[] = [];
  for (const item of content.items) {
    if (!('str' in item)) continue;
    const start = text.length;
    text += item.str;
    runs.push({ start, end: text.length });
    if (item.hasEOL) text += '\n';
  }
  return { text, runs };
}

export function findText(text: string, query: string) {
  if (!query.trim()) return [];
  const pattern = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'),
    'giu',
  );
  return Array.from(text.matchAll(pattern), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
  })).slice(0, 1000);
}

export function attachTextNodes(
  divs: readonly HTMLElement[],
  runs: ReturnType<typeof pageText>['runs'],
) {
  return runs.flatMap((range, index) => {
    const node = divs[index]?.firstChild;
    return node?.nodeType === Node.TEXT_NODE
      ? [{ ...range, node: node as Text }]
      : [];
  });
}

type TextNodes = ReturnType<typeof attachTextNodes>;

export function selectedText(
  nodes: TextNodes,
  layer: HTMLElement,
  selection: Selection,
) {
  if (!selection.rangeCount || selection.isCollapsed) return undefined;
  const range = selection.getRangeAt(0);
  if (
    !layer.contains(range.startContainer) ||
    !layer.contains(range.endContainer)
  )
    return undefined;
  let start: number | undefined;
  let end: number | undefined;
  for (const run of nodes) {
    if (!range.intersectsNode(run.node)) continue;
    const low = range.startContainer === run.node ? range.startOffset : 0;
    const high =
      range.endContainer === run.node ? range.endOffset : run.node.length;
    if (high <= low) continue;
    start ??= run.start + low;
    end = run.start + high;
  }
  return start !== undefined && end !== undefined ? { start, end } : undefined;
}

export function anchorRectangles(
  nodes: TextNodes,
  range: TextRange,
  page: HTMLElement,
) {
  const rects: DOMRect[] = [];
  for (const run of nodes) {
    if (run.end <= range.start || run.start >= range.end) continue;
    const part = document.createRange();
    part.setStart(run.node, Math.max(0, range.start - run.start));
    part.setEnd(run.node, Math.min(run.node.length, range.end - run.start));
    rects.push(...part.getClientRects());
  }
  return normalizeRectangles(rects, page.getBoundingClientRect());
}
