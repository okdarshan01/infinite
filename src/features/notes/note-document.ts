import type { DocumentNode } from '../../db/models';

export function emptyDocument(): DocumentNode {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

function asNode(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function children(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function inlineNodes(value: unknown): DocumentNode[] {
  return children(value).flatMap<DocumentNode>((raw) => {
    const node = asNode(raw);
    if (node.type === 'hardBreak') return [{ type: 'hardBreak' }];
    if (node.type !== 'text' || typeof node.text !== 'string' || !node.text)
      return [];
    const marks = [
      ...new Set(children(node.marks).map((mark) => asNode(mark).type)),
    ].filter(
      (type): type is 'bold' | 'italic' => type === 'bold' || type === 'italic',
    );
    return [
      {
        type: 'text',
        text: node.text,
        ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
      },
    ];
  });
}

function blockNodes(value: unknown, depth = 0): DocumentNode[] {
  if (depth > 32) return [];
  return children(value).flatMap<DocumentNode>((raw) => {
    const node = asNode(raw);
    if (node.type === 'paragraph' || node.type === 'heading') {
      const content = inlineNodes(node.content);
      if (node.type === 'paragraph') return [{ type: 'paragraph', content }];
      const level = asNode(node.attrs).level;
      return [
        {
          type: 'heading',
          attrs: { level: level === 2 || level === 3 ? level : 1 },
          content,
        },
      ];
    }
    if (node.type !== 'bulletList' && node.type !== 'orderedList') return [];
    const items = children(node.content).flatMap<DocumentNode>((rawItem) => {
      const item = asNode(rawItem);
      if (item.type !== 'listItem') return [];
      const blocks = blockNodes(item.content, depth + 1);
      if (blocks[0]?.type !== 'paragraph')
        blocks.unshift({ type: 'paragraph' });
      return [{ type: 'listItem', content: blocks }];
    });
    if (!items.length) return [];
    const start = asNode(node.attrs).start;
    return [
      {
        type: node.type,
        ...(node.type === 'orderedList'
          ? {
              attrs: {
                start:
                  typeof start === 'number' &&
                  Number.isSafeInteger(start) &&
                  start > 0
                    ? start
                    : 1,
              },
            }
          : {}),
        content: items,
      },
    ];
  });
}

export function normalizeDocument(value: unknown): DocumentNode {
  const root = asNode(value);
  const blocks = root.type === 'doc' ? blockNodes(root.content) : [];
  return blocks.length ? { type: 'doc', content: blocks } : emptyDocument();
}

export function paragraphsFromText(text: string): DocumentNode[] {
  return text.split(/\r\n?|\n/).map((line) => ({
    type: 'paragraph',
    ...(line ? { content: [{ type: 'text', text: line }] } : {}),
  }));
}

export function plainTextOf(node: DocumentNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const separator =
    node.type === 'paragraph' || node.type === 'heading' ? '' : '\n';
  return (node.content ?? []).map(plainTextOf).join(separator);
}

export function appendDocument(
  previous: DocumentNode,
  blocks: readonly DocumentNode[],
  source?: string,
): DocumentNode {
  const existing = normalizeDocument(previous).content ?? [];
  const body =
    existing.length === 1 &&
    existing[0].type === 'paragraph' &&
    !existing[0].content?.length
      ? []
      : existing;
  const label = source?.trim();
  return normalizeDocument({
    type: 'doc',
    content: [
      ...body,
      ...blocks,
      ...(label ? paragraphsFromText('Source: ' + label) : []),
    ],
  });
}

function markdownText(text: string): string {
  return text.replace(/([\\`*_[\]<>#!|.+-])/g, '\\$1');
}

function markdownBlock(node: DocumentNode, indent = ''): string {
  const body = node.content ?? [];
  if (node.type === 'text') {
    return (node.marks ?? []).reduce(
      (text, mark) =>
        mark.type === 'bold'
          ? '**' + text + '**'
          : mark.type === 'italic'
            ? '*' + text + '*'
            : text,
      markdownText(node.text ?? ''),
    );
  }
  if (node.type === 'hardBreak') return '  \n';
  if (node.type === 'doc')
    return body.map((block) => markdownBlock(block)).join('\n\n');
  if (node.type === 'heading') {
    return (
      '#'.repeat(Number(node.attrs?.level ?? 1)) +
      ' ' +
      body.map((child) => markdownBlock(child)).join('')
    );
  }
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    const start = Number(node.attrs?.start ?? 1);
    return body
      .map((item, index) => {
        const prefix =
          node.type === 'bulletList' ? '- ' : String(start + index) + '. ';
        const [first, ...rest] = item.content ?? [];
        const following = rest.map((block) => {
          const nestedIndent = indent + ' '.repeat(prefix.length);
          const isList = ['bulletList', 'orderedList'].includes(block.type);
          return (
            (isList ? '' : nestedIndent) + markdownBlock(block, nestedIndent)
          );
        });
        return [
          indent + prefix + (first ? markdownBlock(first) : ''),
          ...following,
        ].join('\n');
      })
      .join('\n');
  }
  return body.map((child) => markdownBlock(child)).join('');
}

export function exportNote(
  title: string,
  document: DocumentNode,
  format: 'markdown' | 'text',
): string {
  const label = title.trim() || 'Untitled note';
  const safeDocument = normalizeDocument(document);
  return format === 'markdown'
    ? '# ' + markdownText(label) + '\n\n' + markdownBlock(safeDocument) + '\n'
    : label + '\n\n' + plainTextOf(safeDocument) + '\n';
}

export function displayedTitle(title: string): string {
  return title.trim() || 'Untitled note';
}
