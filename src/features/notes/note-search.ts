import type { Note } from '../../db/models';
import { displayedTitle } from './note-document';

export type NoteFilter =
  | { kind: 'all' | 'pinned' | 'archived' | 'trash' }
  | { kind: 'folder' | 'tag'; id: string };
export type NoteSort = 'updated' | 'created' | 'title';

export interface NoteFilters {
  view?: NoteFilter;
  sort?: NoteSort;
  query?: string;
}

function matchesView(note: Note, view: NoteFilter) {
  if (view.kind === 'trash') return Boolean(note.trashedAt);
  if (note.trashedAt) return false;
  if (view.kind === 'archived') return note.archived;
  if (note.archived) return false;
  if (view.kind === 'pinned') return note.pinned;
  if (view.kind === 'folder') return note.folderId === view.id;
  if (view.kind === 'tag') return note.tagIds.includes(view.id);
  return true;
}

export function literalQuery(query: string) {
  const term = query.trim();
  return term
    ? new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu')
    : null;
}

export function selectNotes(
  notes: readonly Note[],
  { view = { kind: 'all' }, sort = 'updated', query = '' }: NoteFilters = {},
): Note[] {
  const pattern = literalQuery(query);
  return notes
    .filter(
      (note) =>
        matchesView(note, view) &&
        (!pattern ||
          pattern.test(displayedTitle(note.title)) ||
          (!note.reviewWeekStart &&
            !note.reviewCopy &&
            pattern.test(note.plainText))),
    )
    .sort((left, right) => {
      if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
      if (sort === 'title') {
        const result = displayedTitle(left.title).localeCompare(
          displayedTitle(right.title),
        );
        if (result !== 0) return result;
      }
      const key = sort === 'created' ? 'createdAt' : 'updatedAt';
      return (
        right[key].localeCompare(left[key]) ||
        left.noteId.localeCompare(right.noteId)
      );
    });
}

export function textParts(text: string, query: string) {
  const pattern = literalQuery(query);
  if (!pattern) return [{ text, match: false }];
  const parts: { text: string; match: boolean }[] = [];
  let start = 0;
  for (const result of text.matchAll(new RegExp(pattern.source, 'giu'))) {
    if (result.index > start)
      parts.push({ text: text.slice(start, result.index), match: false });
    parts.push({ text: result[0], match: true });
    start = result.index + result[0].length;
  }
  if (start < text.length)
    parts.push({ text: text.slice(start), match: false });
  return parts;
}

export function notePreview(text: string, query: string): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  const match = literalQuery(query)?.exec(compact);
  const start = Math.max(0, (match?.index ?? 0) - 32);
  return (
    (start ? '…' : '') +
    compact.slice(start, start + 155) +
    (compact.length > start + 155 ? '…' : '')
  );
}
