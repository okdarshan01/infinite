import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '../../db/models';
import { NoteAutosave, readTabDraft } from './note-autosave';
import { emptyDocument } from './note-document';
import { NoteConflict } from './notes-repository';
import type { NoteDraft } from './notes-repository';

let note: Note;
const bodyJson = emptyDocument();

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  note = {
    workspaceId: 'workspace',
    noteId: crypto.randomUUID(),
    title: '',
    bodyJson,
    plainText: '',
    createdAt: '2026-11-29T00:00:00Z',
    updatedAt: '2026-11-29T00:00:00Z',
    createdOn: '2026-11-29',
    revision: 0,
    folderId: null,
    tagIds: [],
    pinned: false,
    archived: false,
    trashedAt: null,
  };
});
afterEach(() => {
  vi.useRealTimers();
});

function successfulWrite() {
  return vi.fn(async (revision: number, draft: NoteDraft) => ({
    ...note,
    ...draft,
    revision: revision + 1,
  }));
}

describe('note autosave', () => {
  it('debounces rapid typing and checkpoints it before IndexedDB responds', async () => {
    const write = successfulWrite();
    const save = new NoteAutosave(note, write);
    save.edit({ title: 'First', bodyJson });
    save.edit({ title: 'Newest', bodyJson });
    expect(readTabDraft(note.workspaceId, note.noteId)?.title).toBe('Newest');
    await vi.advanceTimersByTimeAsync(299);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledExactlyOnceWith(0, {
      title: 'Newest',
      bodyJson,
    });
    expect(save.getSnapshot().status).toBe('saved');
    expect(readTabDraft(note.workspaceId, note.noteId)).toBeUndefined();
  });

  it('flushes immediately and coalesces edits made while a save is in flight', async () => {
    let resolveFirst: (saved: Note) => void = () => {};
    const write = successfulWrite();
    write.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const save = new NoteAutosave(note, write);
    save.edit({ title: 'First', bodyJson });
    const flushing = save.flush();
    save.edit({ title: 'Next', bodyJson });
    resolveFirst({ ...note, title: 'First', revision: 1 });
    await expect(flushing).resolves.toBe(true);
    expect(
      write.mock.calls.map(([revision, draft]) => [revision, draft.title]),
    ).toEqual([
      [0, 'First'],
      [1, 'Next'],
    ]);
  });

  it('keeps a failed draft in memory and retries against the same revision', async () => {
    const write = successfulWrite();
    write.mockRejectedValueOnce(
      new DOMException('Disk full', 'QuotaExceededError'),
    );
    const save = new NoteAutosave(note, write);
    save.edit({ title: 'Keep this draft', bodyJson });
    await expect(save.flush()).resolves.toBe(false);
    expect(save.getSnapshot()).toMatchObject({
      draft: { title: 'Keep this draft' },
      status: 'quota',
    });
    await vi.advanceTimersByTimeAsync(600);
    expect(save.getSnapshot().status).toBe('saved');
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('restores an unsaved checkpoint on a new page and keeps conflicts recoverable', async () => {
    const initial = new NoteAutosave(note, successfulWrite());
    initial.edit({ title: 'Local text', bodyJson });
    const savedElsewhere = { ...note, title: 'Other tab', revision: 1 };
    const write = successfulWrite();
    const reloaded = new NoteAutosave(savedElsewhere, write);
    expect(reloaded.getSnapshot()).toMatchObject({
      draft: { title: 'Local text' },
      status: 'conflict',
    });
    await expect(reloaded.flush()).resolves.toBe(false);
    expect(write).not.toHaveBeenCalled();
    reloaded.loadSaved();
    expect(reloaded.getSnapshot().draft.title).toBe('Other tab');
  });

  it('preserves a dirty draft when the repository reports a revision conflict', async () => {
    const write = successfulWrite();
    write.mockRejectedValueOnce(
      new NoteConflict({ ...note, title: 'Other version', revision: 1 }),
    );
    const save = new NoteAutosave(note, write);
    save.edit({ title: 'Draft copy', bodyJson });
    await expect(save.flush()).resolves.toBe(false);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(write).toHaveBeenCalledOnce();
    expect(save.getSnapshot()).toMatchObject({
      status: 'conflict',
      draft: { title: 'Draft copy' },
      saved: { title: 'Other version' },
    });
  });
});
