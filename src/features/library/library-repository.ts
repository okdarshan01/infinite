import { workspaceWriteLockName } from '../../db/workspace-identifiers';
import type { WorkspaceDatabase } from '../../db/database';
import { database } from '../../db/instance';
import type {
  DeviceSettings,
  Highlight,
  LibraryItem,
  PdfZoom,
} from '../../db/models';
import {
  detachPdfSource,
  paragraphsFromText,
  plainTextOf,
} from '../notes/note-document';
import { NotesRepository } from '../notes/notes-repository';
import {
  filterLibrary,
  LibraryError,
  MAX_LIBRARY_BYTES,
  readingProgress,
} from './library-domain';
import type { LibraryFilters } from './library-domain';

export interface PreparedPdf {
  file: Blob;
  originalFilename: string;
  title: string;
  author?: string;
  pageCount: number;
  contentHash: string;
  coverThumbnail?: Blob;
}

type Metadata = Pick<LibraryItem, 'title' | 'author' | 'status' | 'tagIds'>;
type NewHighlight = Pick<
  Highlight,
  'page' | 'quote' | 'textRange' | 'rectangles' | 'tone'
>;

export class DuplicatePdf extends LibraryError {
  constructor(readonly item: LibraryItem) {
    super('This PDF is already in your Library.');
  }
}

const stamp = () => new Date().toISOString();
const changed = <T extends { updatedAt: string; revision: number }>(
  record: T,
) => ({
  ...record,
  updatedAt: stamp(),
  revision: record.revision + 1,
});

export class LibraryRepository {
  private notes: NotesRepository;

  constructor(private db: WorkspaceDatabase) {
    this.notes = new NotesRepository(db);
  }

  async list(workspaceId: string, filters?: LibraryFilters) {
    return filterLibrary(
      await this.db.libraryItems
        .where('workspaceId')
        .equals(workspaceId)
        .toArray(),
      filters,
    );
  }

  get(workspaceId: string, itemId: string) {
    return this.db.libraryItems.get([workspaceId, itemId]);
  }

  async blob(workspaceId: string, blobId: string) {
    return (await this.db.pdfBlobs.get([workspaceId, blobId]))?.blob;
  }

  tags(workspaceId: string) {
    return this.notes.tags(workspaceId);
  }

  findDuplicate(workspaceId: string, contentHash: string) {
    return this.db.libraryItems
      .where('[workspaceId+contentHash]')
      .equals([workspaceId, contentHash])
      .first();
  }

  async totalBytes(workspaceId: string) {
    const items = await this.db.libraryItems
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();
    return items.reduce(
      (bytes, item) =>
        bytes + item.byteLength + (item.coverThumbnail?.size ?? 0),
      0,
    );
  }

  add(
    workspaceId: string,
    pdf: PreparedPdf,
    options: { allowDuplicate?: boolean; signal?: AbortSignal } = {},
  ) {
    return this.write(workspaceId, async () => {
      options.signal?.throwIfAborted();
      const duplicate = await this.findDuplicate(workspaceId, pdf.contentHash);
      if (duplicate && !options.allowDuplicate)
        throw new DuplicatePdf(duplicate);
      const byteLength = pdf.file.size;
      if (
        (await this.totalBytes(workspaceId)) +
          byteLength +
          (pdf.coverThumbnail?.size ?? 0) >
        MAX_LIBRARY_BYTES
      )
        throw new LibraryError(
          'Your Library is full. Remove a PDF before adding another.',
        );
      const now = stamp();
      const item: LibraryItem = {
        workspaceId,
        itemId: crypto.randomUUID(),
        blobId: crypto.randomUUID(),
        title: pdf.title,
        author: pdf.author,
        originalFilename: pdf.originalFilename,
        contentHash: pdf.contentHash,
        coverThumbnail: pdf.coverThumbnail,
        byteLength,
        pageCount: pdf.pageCount,
        lastPage: 1,
        lastZoom: 'width',
        status: 'to-read',
        progress: 0,
        tagIds: [],
        addedAt: now,
        createdAt: now,
        updatedAt: now,
        revision: 0,
      };
      options.signal?.throwIfAborted();
      await this.db.pdfBlobs.add({
        workspaceId,
        blobId: item.blobId,
        blob: pdf.file,
        byteLength,
        mediaType: 'application/pdf',
      });
      await this.db.libraryItems.add(item);
      options.signal?.throwIfAborted();
      return item;
    });
  }

  updateMetadata(
    workspaceId: string,
    itemId: string,
    draft: Metadata,
    newTag?: string,
  ) {
    return this.write(workspaceId, async () => {
      const item = await this.requireItem(workspaceId, itemId);
      const title = draft.title.trim();
      if (!title) throw new LibraryError('Enter a title for this PDF.');
      const tags = await this.tags(workspaceId);
      const tagIds = draft.tagIds.filter((id) =>
        tags.some((tag) => tag.tagId === id),
      );
      if (newTag?.trim()) {
        const existing = tags.find(
          (tag) =>
            tag.name.normalize('NFKC').toLocaleLowerCase() ===
            newTag.trim().normalize('NFKC').toLocaleLowerCase(),
        );
        tagIds.push(
          (
            existing ??
            (await this.notes.saveTag(workspaceId, newTag, 'neutral'))
          ).tagId,
        );
      }
      await this.db.libraryItems.put({
        ...changed(item),
        ...draft,
        title: title.slice(0, 300),
        author: draft.author?.trim().slice(0, 200) || undefined,
        tagIds: [...new Set(tagIds)],
        finishedAt:
          draft.status === 'finished'
            ? (item.finishedAt ??
              (item.status === 'finished' ? item.updatedAt : stamp()))
            : undefined,
        progress:
          draft.status === 'finished'
            ? 100
            : draft.status === 'to-read'
              ? 0
              : readingProgress(item.lastPage, item.pageCount),
      });
    });
  }

  updateProgress(
    workspaceId: string,
    itemId: string,
    page: number,
    zoom: PdfZoom,
  ) {
    return this.write(workspaceId, async () => {
      const item = await this.requireItem(workspaceId, itemId);
      const lastPage = Math.min(
        item.pageCount,
        Math.max(1, Math.trunc(page) || 1),
      );
      const status =
        item.status === 'finished' || lastPage === item.pageCount
          ? 'finished'
          : 'reading';
      await this.db.libraryItems.put({
        ...changed(item),
        lastPage,
        lastZoom: zoom,
        status,
        progress:
          status === 'finished'
            ? 100
            : readingProgress(lastPage, item.pageCount),
        lastOpenedAt: stamp(),
        finishedAt:
          status === 'finished'
            ? (item.finishedAt ??
              (item.status === 'finished' ? item.updatedAt : stamp()))
            : undefined,
      });
    });
  }

  delete(workspaceId: string, itemId: string) {
    return this.write(workspaceId, async () => {
      const item = await this.requireItem(workspaceId, itemId);
      const highlights = await this.highlights(workspaceId, itemId);
      await this.detachNotes(
        workspaceId,
        itemId,
        new Set(highlights.map(({ highlightId }) => highlightId)),
      );
      await this.db.highlights
        .where('[workspaceId+itemId]')
        .equals([workspaceId, itemId])
        .delete();
      await this.db.pdfBlobs.delete([workspaceId, item.blobId]);
      await this.db.libraryItems.delete([workspaceId, itemId]);
    });
  }

  highlights(workspaceId: string, itemId: string) {
    return this.db.highlights
      .where('[workspaceId+itemId]')
      .equals([workspaceId, itemId])
      .toArray();
  }

  addHighlight(workspaceId: string, itemId: string, input: NewHighlight) {
    return this.write(workspaceId, async () => {
      const item = await this.requireItem(workspaceId, itemId);
      if (
        !Number.isInteger(input.page) ||
        input.page < 1 ||
        input.page > item.pageCount ||
        !input.quote.trim() ||
        input.textRange.start < 0 ||
        input.textRange.end <= input.textRange.start
      )
        throw new LibraryError('Select some text on a single page first.');
      const now = stamp();
      const highlight = {
        ...input,
        workspaceId,
        itemId,
        highlightId: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        revision: 0,
      };
      await this.db.highlights.add(highlight);
      return highlight;
    });
  }

  updateHighlight(
    workspaceId: string,
    highlightId: string,
    patch: Partial<Pick<Highlight, 'tone' | 'comment'>>,
  ) {
    return this.write(workspaceId, async () => {
      const current = await this.requireHighlight(workspaceId, highlightId);
      await this.db.highlights.put({ ...changed(current), ...patch });
    });
  }

  deleteHighlight(workspaceId: string, highlightId: string) {
    return this.write(workspaceId, async () => {
      const current = await this.requireHighlight(workspaceId, highlightId);
      await this.detachNotes(workspaceId, undefined, new Set([highlightId]));
      await this.db.highlights.delete([workspaceId, highlightId]);
      return current;
    });
  }

  restoreHighlight(highlight: Highlight) {
    return this.write(highlight.workspaceId, async () => {
      await this.requireItem(highlight.workspaceId, highlight.itemId);
      await this.db.highlights.add(changed(highlight));
    });
  }

  async linkedNote(workspaceId: string, highlights: readonly Highlight[]) {
    if (!highlights.length) return undefined;
    const noteId = highlights[0].noteId;
    if (!noteId || highlights.some((entry) => entry.noteId !== noteId))
      return undefined;
    const note = await this.notes.getById(workspaceId, noteId);
    return note?.trashedAt ? undefined : note;
  }

  sendToNote(
    workspaceId: string,
    highlightIds: readonly string[],
    target?: { noteId: string } | { title: string },
  ) {
    return this.write(workspaceId, async () => {
      const highlights = await Promise.all(
        [...new Set(highlightIds)].map((id) =>
          this.requireHighlight(workspaceId, id),
        ),
      );
      const previous = await this.linkedNote(workspaceId, highlights);
      if (previous) return previous;
      const pending = [];
      for (const entry of highlights) {
        if (!(await this.linkedNote(workspaceId, [entry]))) pending.push(entry);
      }
      if (!pending.length)
        throw new LibraryError(
          'These highlights already belong to different notes. Open them one at a time.',
        );
      const firstItem = await this.requireItem(workspaceId, pending[0].itemId);
      const note =
        target && 'noteId' in target
          ? await this.notes.getById(workspaceId, target.noteId)
          : await this.notes.create(workspaceId, {
              title:
                target?.title.trim() || firstItem.title + ' · Reading notes',
            });
      if (!note || note.trashedAt)
        throw new LibraryError(
          'This note is unavailable. Choose another note.',
        );
      let result = note;
      for (const entry of pending) {
        const item =
          entry.itemId === firstItem.itemId
            ? firstItem
            : await this.requireItem(workspaceId, entry.itemId);
        result = await this.notes.appendToNote(
          workspaceId,
          note.noteId,
          [
            ...paragraphsFromText('“' + entry.quote + '”'),
            ...(entry.comment ? paragraphsFromText(entry.comment) : []),
          ],
          {
            itemId: item.itemId,
            highlightId: entry.highlightId,
            pdfTitle: item.title,
            page: entry.page,
            quote: entry.quote,
            label: item.title + ' · p. ' + entry.page,
          },
        );
        await this.db.highlights.put({
          ...changed(entry),
          noteId: note.noteId,
        });
      }
      return result;
    });
  }

  async setDevice(
    patch: Pick<
      DeviceSettings,
      'libraryView' | 'pdfContinuous' | 'pdfSoftSurround' | 'libraryPersistence'
    >,
  ) {
    await this.db.deviceSettings.update('device', patch);
  }

  private async requireItem(workspaceId: string, id: string) {
    const item = await this.get(workspaceId, id);
    if (!item) throw new LibraryError('This PDF is no longer in your Library.');
    return item;
  }

  private async requireHighlight(workspaceId: string, id: string) {
    const entry = await this.db.highlights.get([workspaceId, id]);
    if (!entry)
      throw new LibraryError('This highlight is no longer available.');
    return entry;
  }

  private async detachNotes(
    workspaceId: string,
    itemId: string | undefined,
    ids: Set<string>,
  ) {
    for (const note of await this.notes.all(workspaceId)) {
      const linked = note.highlightId && ids.has(note.highlightId);
      let bodyJson = note.bodyJson;
      if (itemId) bodyJson = detachPdfSource(bodyJson, itemId);
      else
        for (const id of ids)
          bodyJson = detachPdfSource(bodyJson, undefined, id);
      const source =
        note.source && (linked || (itemId && note.source.itemId === itemId))
          ? { ...note.source, itemId: undefined }
          : note.source;
      if (bodyJson !== note.bodyJson || source !== note.source || linked) {
        await this.db.notes.put({
          ...changed(note),
          bodyJson,
          plainText: plainTextOf(bodyJson),
          source,
          highlightId: linked ? undefined : note.highlightId,
        });
      }
    }
  }

  private async write<T>(workspaceId: string, action: () => Promise<T>) {
    const {
      deviceMeta,
      workspaceGenerations,
      libraryItems,
      pdfBlobs,
      highlights,
      notes,
      noteTags,
    } = this.db;
    const run = () =>
      this.db.transaction(
        'rw',
        [
          deviceMeta,
          workspaceGenerations,
          libraryItems,
          pdfBlobs,
          highlights,
          notes,
          noteTags,
        ],
        async () => {
          const meta = await deviceMeta.get('device');
          const generation = await workspaceGenerations.get(workspaceId);
          if (
            meta?.activeWorkspaceId !== workspaceId ||
            generation?.state !== 'active'
          )
            throw new LibraryError(
              'The active workspace changed. Reopen the Library to continue.',
            );
          const result = await action();
          await workspaceGenerations.update(workspaceId, {
            revision: generation.revision + 1,
          });
          return result;
        },
      );
    return navigator.locks
      ? navigator.locks.request(workspaceWriteLockName, run)
      : run();
  }
}

export const libraryRepository = new LibraryRepository(database);
