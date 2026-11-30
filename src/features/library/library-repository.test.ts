import { afterEach, describe, expect, it, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { WorkspaceDatabase } from '../../db/database';
import { SettingsRepository } from '../../db/settings-repository';
import { exportNote } from '../notes/note-document';
import { NotesRepository } from '../notes/notes-repository';
import { DuplicatePdf, LibraryRepository } from './library-repository';
import { libraryError } from './library-domain';

let db: WorkspaceDatabase | undefined;

async function setup() {
  const database = new WorkspaceDatabase('library-test-' + crypto.randomUUID());
  db = database;
  const { workspace } = await new SettingsRepository(database).read();
  return {
    database,
    workspaceId: workspace.workspaceId,
    library: new LibraryRepository(database),
    notes: new NotesRepository(database),
  };
}

const input = {
  file: new NodeBlob(['%PDF-1.4']) as Blob,
  originalFilename: 'synthetic.pdf',
  title: 'Synthetic guide',
  author: 'Sample Press',
  pageCount: 4,
  contentHash: 'synthetic-digest',
};

const quote = {
  page: 2,
  quote: 'Practice makes progress.',
  tone: 'sage' as const,
  textRange: { start: 0, end: 24 },
  rectangles: [{ x: 0.1, y: 0.2, width: 0.4, height: 0.03 }],
};

afterEach(async () => {
  await db?.delete();
  db = undefined;
});

describe('Library repository', () => {
  it('stores original bytes separately, detects duplicates, and filters metadata', async () => {
    const { database, workspaceId, library } = await setup();
    const item = await library.add(workspaceId, input);
    expect(item).toMatchObject({
      status: 'to-read',
      lastPage: 1,
      lastZoom: 'width',
      progress: 0,
    });
    expect(await (await library.blob(workspaceId, item.blobId))?.text()).toBe(
      '%PDF-1.4',
    );
    expect(await library.totalBytes(workspaceId)).toBe(input.file.size);
    await expect(library.add(workspaceId, input)).rejects.toBeInstanceOf(
      DuplicatePdf,
    );
    expect(await database.pdfBlobs.count()).toBe(1);
    const other = await library.add(
      workspaceId,
      { ...input, title: 'A second copy' },
      { allowDuplicate: true },
    );
    await library.updateMetadata(
      workspaceId,
      item.itemId,
      {
        title: 'Revised guide',
        author: 'Sample Press',
        status: 'reading',
        tagIds: [],
      },
      'Reading',
    );
    const [tag] = await library.tags(workspaceId);
    await library.updateProgress(workspaceId, item.itemId, 3, 1.4);
    expect(
      await library.list(workspaceId, {
        status: 'reading',
        query: 'sample',
        tag: tag.tagId,
      }),
    ).toMatchObject([{ lastPage: 3, lastZoom: 1.4, progress: 75 }]);
    expect(
      (await library.list(workspaceId, { sort: 'title' })).map(
        ({ itemId }) => itemId,
      ),
    ).toEqual([other.itemId, item.itemId]);
  });

  it('rolls back a quota-failing metadata write and rejects stale generations', async () => {
    const { database, workspaceId, library } = await setup();
    const quota = new DOMException(
      'Synthetic quota reached',
      'QuotaExceededError',
    );
    vi.spyOn(database.libraryItems, 'add').mockRejectedValueOnce(quota);
    await expect(library.add(workspaceId, input)).rejects.toMatchObject({
      name: 'QuotaExceededError',
    });
    expect(libraryError(quota, 'fallback')).toContain('low on storage');
    expect(await database.libraryItems.count()).toBe(0);
    expect(await database.pdfBlobs.count()).toBe(0);
    await expect(library.add('retired', input)).rejects.toThrow(
      'active workspace changed',
    );
  });

  it('appends linked highlights atomically, reopens the same note, and keeps its snapshot after cascade deletion', async () => {
    const { database, workspaceId, library, notes } = await setup();
    const item = await library.add(workspaceId, input);
    const first = await library.addHighlight(workspaceId, item.itemId, quote);
    const second = await library.addHighlight(workspaceId, item.itemId, {
      ...quote,
      page: 3,
      quote: 'Later passage.',
    });
    await library.updateHighlight(workspaceId, first.highlightId, {
      tone: 'mist',
      comment: 'Read again',
    });
    const existing = await notes.create(workspaceId, { title: 'Examples' });
    const sent = await library.sendToNote(
      workspaceId,
      [first.highlightId, second.highlightId],
      { noteId: existing.noteId },
    );
    expect(sent.noteId).toBe(existing.noteId);
    expect(sent.plainText).toContain('Read again');
    const markdown = exportNote(sent.title, sent.bodyJson, 'markdown');
    expect(markdown).toContain(
      '#/library/' + item.itemId + '?page=2&highlight=' + first.highlightId,
    );
    expect(sent.plainText).toContain('Later passage.');
    expect(
      (await library.sendToNote(workspaceId, [first.highlightId])).revision,
    ).toBe(sent.revision);
    await library.delete(workspaceId, item.itemId);
    expect(await library.get(workspaceId, item.itemId)).toBeUndefined();
    expect(await library.highlights(workspaceId, item.itemId)).toEqual([]);
    expect(await database.pdfBlobs.count()).toBe(0);
    const note = await notes.getById(workspaceId, existing.noteId);
    expect(note?.source).toEqual({
      pdfTitle: item.title,
      page: 2,
      quote: quote.quote,
      itemId: undefined,
    });
    expect(note?.highlightId).toBeUndefined();
    expect(note?.plainText).toContain('Synthetic guide · p. 2');
    expect(exportNote(note!.title, note!.bodyJson, 'markdown')).not.toContain(
      '#/library/',
    );
  });

  it('can restore a removed highlight while its PDF still exists', async () => {
    const { workspaceId, library } = await setup();
    const item = await library.add(workspaceId, input);
    const highlight = await library.addHighlight(
      workspaceId,
      item.itemId,
      quote,
    );
    const removed = await library.deleteHighlight(
      workspaceId,
      highlight.highlightId,
    );
    expect(await library.highlights(workspaceId, item.itemId)).toEqual([]);
    await library.restoreHighlight(removed);
    expect(await library.highlights(workspaceId, item.itemId)).toMatchObject([
      { highlightId: highlight.highlightId, rectangles: quote.rectangles },
    ]);
    await library.delete(workspaceId, item.itemId);
    await expect(library.restoreHighlight(removed)).rejects.toThrow(
      'no longer in your Library',
    );
  });
});
