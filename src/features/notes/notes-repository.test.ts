import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceDatabase } from '../../db/database';
import { SettingsRepository } from '../../db/settings-repository';
import type { Note } from '../../db/models';
import {
  exportNote,
  normalizeDocument,
  paragraphsFromText,
  plainTextOf,
} from './note-document';
import { notePreview, selectNotes, textParts } from './note-search';
import { NoteConflict, NotesRepository } from './notes-repository';

let db: WorkspaceDatabase;
let notes: NotesRepository;
let workspace: string;

beforeEach(async () => {
  db = new WorkspaceDatabase('liminal-notes-test-' + crypto.randomUUID());
  notes = new NotesRepository(db);
  workspace = (await new SettingsRepository(db).read()).workspace.workspaceId;
});
afterEach(async () => {
  await db.delete();
});

describe('structured note documents', () => {
  const unsafe = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Outline' }],
      },
      { type: 'image', attrs: { src: 'https://example.invalid/pixel' } },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'A *literal* note.',
            marks: [
              { type: 'link', attrs: { href: 'javascript:alert(1)' } },
              { type: 'bold' },
            ],
          },
          { type: 'hardBreak' },
          { type: 'text', text: 'Second line' },
        ],
      },
    ],
  };

  it('strips unsupported nodes and link marks while preserving supported text', () => {
    const valid = normalizeDocument(unsafe);
    expect(JSON.stringify(valid)).not.toMatch(/image|javascript|https:/);
    expect(plainTextOf(valid)).toBe('Outline\nA *literal* note.\nSecond line');
    expect(
      plainTextOf(
        normalizeDocument({
          type: 'doc',
          content: paragraphsFromText('A\r\nB'),
        }),
      ),
    ).toBe('A\nB');
  });

  it('exports headings, escaping, nested lists, and plain text', () => {
    const valid = normalizeDocument(unsafe);
    const exported = exportNote('A #heading', valid, 'markdown');
    expect(exported).toContain('# A \\#heading\n\n## Outline');
    expect(exported).toContain('**A \\*literal\\* note\\.**');
    expect(exportNote('Title', valid, 'text')).toBe(
      'Title\n\nOutline\nA *literal* note.\nSecond line\n',
    );

    const list = normalizeDocument({
      type: 'doc',
      content: [
        {
          type: 'orderedList',
          attrs: { start: 3 },
          content: [
            {
              type: 'listItem',
              content: [
                ...paragraphsFromText('First'),
                {
                  type: 'bulletList',
                  content: [
                    { type: 'listItem', content: paragraphsFromText('Nested') },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(exportNote('Lists', list, 'markdown')).toContain(
      '3. First\n   - Nested',
    );
  });
});

describe('notes repository', () => {
  it('creates a local note, saves with a revision, rejects stale edits, and appends a source', async () => {
    const note = await notes.create(workspace, { title: 'First note' });
    const bodyJson = normalizeDocument({
      type: 'doc',
      content: paragraphsFromText('Original text'),
    });
    const updated = await notes.update(workspace, note.noteId, note.revision, {
      title: 'Renamed',
      bodyJson,
    });
    await expect(
      notes.update(workspace, note.noteId, note.revision, {
        title: 'Stale',
        bodyJson,
      }),
    ).rejects.toBeInstanceOf(NoteConflict);
    const appended = await notes.appendToNote(
      workspace,
      note.noteId,
      paragraphsFromText('A selected passage'),
      'Synthetic PDF, page 4',
    );
    expect(updated.revision).toBe(1);
    expect(appended.plainText).toBe(
      'Original text\nA selected passage\nSource: Synthetic PDF, page 4',
    );
    expect((await notes.getById(workspace, note.noteId))?.title).toBe(
      'Renamed',
    );
    await expect(notes.create('inactive')).rejects.toThrow(
      'active workspace changed',
    );
  });

  it('moves, nests, renames, assigns, and cleans up folders and tags atomically', async () => {
    const folder = await notes.saveFolder(workspace, 'Reading', null);
    const child = await notes.saveFolder(
      workspace,
      'Articles',
      folder.folderId,
    );
    await expect(
      notes.saveFolder(workspace, 'Too deep', child.folderId),
    ).rejects.toThrow('top-level');
    await expect(
      notes.saveFolder(workspace, ' reading ', null),
    ).rejects.toThrow('already exists');
    const renamed = await notes.saveFolder(
      workspace,
      'Sources',
      null,
      folder.folderId,
    );
    expect(renamed.name).toBe('Sources');
    const tag = await notes.saveTag(workspace, 'Methods', 'neutral');
    await notes.saveTag(workspace, 'Method', 'accent', tag.tagId);
    const note = await notes.create(workspace, { title: 'Draft' });
    const moved = await notes.moveToFolder(
      workspace,
      note.noteId,
      note.revision,
      folder.folderId,
    );
    const tagged = await notes.setTag(
      workspace,
      note.noteId,
      moved.revision,
      tag.tagId,
      true,
    );
    expect(tagged.tagIds).toEqual([tag.tagId]);
    await notes.deleteFolder(workspace, folder.folderId);
    await notes.deleteTag(workspace, tag.tagId);
    expect(await notes.folders(workspace)).toMatchObject([
      { folderId: child.folderId, parentId: null },
    ]);
    expect(await notes.getById(workspace, note.noteId)).toMatchObject({
      folderId: null,
      tagIds: [],
    });
    expect(await notes.tags(workspace)).toEqual([]);
  });

  it('validates a linked goal in the active workspace and can remove the link', async () => {
    const note = await notes.create(workspace);
    const now = new Date().toISOString();
    await db.goals.add({
      workspaceId: workspace,
      goalId: 'goal',
      title: 'Study a method',
      status: 'open',
      dueDate: '2026-11-29',
      revision: 0,
      createdAt: now,
      updatedAt: now,
    });
    await expect(
      notes.setGoal(workspace, note.noteId, note.revision, 'wrong'),
    ).rejects.toThrow('no longer available');
    const linked = await notes.setGoal(
      workspace,
      note.noteId,
      note.revision,
      'goal',
    );
    expect(linked.goalId).toBe('goal');
    expect(
      (await notes.setGoal(workspace, note.noteId, linked.revision, undefined))
        .goalId,
    ).toBeUndefined();
  });

  it('sorts pinned first, separates archive and trash, and deletes only a confirmed revision', async () => {
    const first = await notes.create(workspace, { title: 'Zebra' });
    const second = await notes.create(workspace, { title: 'Alpha' });
    const pinned = await notes.pin(
      workspace,
      first.noteId,
      first.revision,
      true,
    );
    expect(
      (await notes.list(workspace, { sort: 'title' })).map((row) => row.noteId),
    ).toEqual([first.noteId, second.noteId]);
    const archived = await notes.archive(
      workspace,
      first.noteId,
      pinned.revision,
      true,
    );
    expect(await notes.list(workspace, { view: { kind: 'archived' } })).toEqual(
      [archived],
    );
    const trashed = await notes.trash(
      workspace,
      first.noteId,
      archived.revision,
    );
    expect(await notes.list(workspace)).toEqual([second]);
    const restored = await notes.restore(
      workspace,
      first.noteId,
      trashed.revision,
    );
    await expect(
      notes.deletePermanently(workspace, first.noteId, restored.revision),
    ).rejects.toThrow('must be in Trash');
    await expect(notes.emptyTrash(workspace, [trashed])).rejects.toThrow(
      'Trash changed',
    );
    const discarded = await notes.trash(
      workspace,
      second.noteId,
      second.revision,
    );
    await notes.deletePermanently(workspace, second.noteId, discarded.revision);
    expect(await notes.getById(workspace, second.noteId)).toBeUndefined();
    const again = await notes.trash(workspace, first.noteId, restored.revision);
    await notes.emptyTrash(workspace, [again]);
    expect(await notes.all(workspace)).toEqual([]);
  });
});

describe('note search', () => {
  it('matches title and derived text literally, highlights matching spans, and filters by folder and tag', async () => {
    const base = await notes.create(workspace, {
      title: 'Practice [A]',
      bodyJson: normalizeDocument({
        type: 'doc',
        content: paragraphsFromText('Something with mixed CASE'),
      }),
    });
    const row: Note = { ...base, folderId: 'folder', tagIds: ['tag'] };
    expect(
      selectNotes([row], {
        query: '[a]',
        view: { kind: 'folder', id: 'folder' },
      }),
    ).toEqual([row]);
    expect(
      selectNotes([row], { query: 'case', view: { kind: 'tag', id: 'tag' } }),
    ).toEqual([row]);
    expect(selectNotes([row], { query: '.*' })).toEqual([]);
    expect(textParts('Mixed CASE text', 'case')).toEqual([
      { text: 'Mixed ', match: false },
      { text: 'CASE', match: true },
      { text: ' text', match: false },
    ]);
    expect(
      notePreview(
        'prefix '.repeat(100) + 'target' + ' suffix'.repeat(100),
        'target',
      ),
    ).toContain('target');
  });
});
