import { workspaceWriteLockName } from '../../db/workspace-identifiers';
import { localToday } from '../../shared/lib/local-date';
import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { WorkspaceDatabase } from '../../db/database';
import { database } from '../../db/instance';
import type {
  DocumentNode,
  Goal,
  Note,
  NoteFolder,
  NoteTag,
  TagColor,
} from '../../db/models';
import {
  appendDocument,
  emptyDocument,
  normalizeDocument,
  plainTextOf,
} from './note-document';
import type { NotePdfSource } from './note-document';
import { selectNotes } from './note-search';
import type { NoteFilters } from './note-search';

export interface NoteDraft {
  title: string;
  bodyJson: DocumentNode;
}

export class NoteConflict extends Error {
  constructor(readonly saved: Note | undefined) {
    super('The saved note changed.');
  }
}

function stamp() {
  return new Date().toISOString();
}

export const tagColors: readonly TagColor[] = ['accent', 'neutral', 'quiet'];

export class NotesRepository {
  constructor(private db: WorkspaceDatabase) {}

  getById(workspaceId: string, noteId: string) {
    return this.db.notes.get([workspaceId, noteId]);
  }

  all(workspaceId: string) {
    return this.inWorkspace(this.db.notes, workspaceId);
  }

  async list(workspaceId: string, filters: NoteFilters = {}) {
    return selectNotes(await this.all(workspaceId), filters);
  }

  folders(workspaceId: string) {
    return this.inWorkspace(this.db.noteFolders, workspaceId);
  }

  tags(workspaceId: string) {
    return this.inWorkspace(this.db.noteTags, workspaceId);
  }

  goals(workspaceId: string): Promise<Goal[]> {
    return this.inWorkspace(this.db.goals, workspaceId);
  }

  create(
    workspaceId: string,
    input: Partial<NoteDraft> & {
      folderId?: string | null;
      tagIds?: string[];
      reviewWeekStart?: Note['reviewWeekStart'];
      reviewCopy?: boolean;
    } = {},
  ) {
    return this.write(workspaceId, async () => {
      for (const tagId of new Set(input.tagIds)) {
        if (!(await this.db.noteTags.get([workspaceId, tagId])))
          throw new Error('This tag is no longer available.');
      }
      if (
        input.folderId &&
        !(await this.db.noteFolders.get([workspaceId, input.folderId]))
      ) {
        throw new Error('This folder is no longer available.');
      }
      const bodyJson = normalizeDocument(input.bodyJson ?? emptyDocument());
      const createdAt = stamp();
      const note: Note = {
        workspaceId,
        noteId: crypto.randomUUID(),
        title: input.title ?? '',
        bodyJson,
        plainText: plainTextOf(bodyJson),
        createdOn: localToday(),
        createdAt,
        updatedAt: createdAt,
        revision: 0,
        folderId: input.folderId ?? null,
        tagIds: [...new Set(input.tagIds)],
        pinned: false,
        archived: false,
        trashedAt: null,
        reviewWeekStart: input.reviewWeekStart,
        reviewCopy: input.reviewCopy,
      };
      await this.db.notes.add(note);
      return note;
    });
  }

  update(
    workspaceId: string,
    noteId: string,
    revision: number,
    draft: NoteDraft,
  ) {
    return this.change(workspaceId, noteId, revision, () => {
      const bodyJson = normalizeDocument(draft.bodyJson);
      return { title: draft.title, bodyJson, plainText: plainTextOf(bodyJson) };
    });
  }

  appendToNote(
    workspaceId: string,
    noteId: string,
    blocks: readonly DocumentNode[],
    source?: string | NotePdfSource,
  ) {
    return this.change(workspaceId, noteId, undefined, (note) => {
      const bodyJson = appendDocument(note.bodyJson, blocks, source);
      const link =
        typeof source === 'object' && !note.source
          ? {
              source: {
                itemId: source.itemId,
                pdfTitle: source.pdfTitle,
                page: source.page,
                quote: source.quote,
              },
              highlightId: source.highlightId,
            }
          : {};
      return { bodyJson, plainText: plainTextOf(bodyJson), ...link };
    });
  }

  moveToFolder(
    workspaceId: string,
    noteId: string,
    revision: number,
    folderId: string | null,
  ) {
    return this.change(workspaceId, noteId, revision, async () => {
      if (folderId && !(await this.db.noteFolders.get([workspaceId, folderId])))
        throw new Error('This folder is no longer available.');
      return { folderId };
    });
  }

  setTag(
    workspaceId: string,
    noteId: string,
    revision: number,
    tagId: string,
    enabled: boolean,
  ) {
    return this.change(workspaceId, noteId, revision, async (note) => {
      if (enabled && !(await this.db.noteTags.get([workspaceId, tagId])))
        throw new Error('This tag is no longer available.');
      const tags = new Set(note.tagIds);
      if (enabled) tags.add(tagId);
      else tags.delete(tagId);
      return { tagIds: [...tags] };
    });
  }

  setGoal(
    workspaceId: string,
    noteId: string,
    revision: number,
    goalId: string | undefined,
  ) {
    return this.change(workspaceId, noteId, revision, async () => {
      if (goalId && !(await this.db.goals.get([workspaceId, goalId])))
        throw new Error('This goal is no longer available.');
      return { goalId };
    });
  }

  pin(workspaceId: string, noteId: string, revision: number, pinned: boolean) {
    return this.change(workspaceId, noteId, revision, () => ({ pinned }));
  }

  archive(
    workspaceId: string,
    noteId: string,
    revision: number,
    archived: boolean,
  ) {
    return this.change(workspaceId, noteId, revision, () => ({ archived }));
  }

  trash(workspaceId: string, noteId: string, revision: number) {
    return this.change(workspaceId, noteId, revision, () => ({
      trashedAt: stamp(),
    }));
  }

  restore(workspaceId: string, noteId: string, revision: number) {
    return this.change(
      workspaceId,
      noteId,
      revision,
      () => ({ trashedAt: null }),
      true,
    );
  }

  deletePermanently(workspaceId: string, noteId: string, revision: number) {
    return this.write(workspaceId, async () => {
      const note = await this.getById(workspaceId, noteId);
      if (!note || note.revision !== revision) throw new NoteConflict(note);
      if (!note.trashedAt)
        throw new Error(
          'This note must be in Trash before it can be permanently deleted.',
        );
      await this.db.notes.delete([workspaceId, noteId]);
    });
  }

  emptyTrash(
    workspaceId: string,
    entries: readonly Pick<Note, 'noteId' | 'revision'>[],
  ) {
    return this.write(workspaceId, async () => {
      const keys: [string, string][] = entries.map(({ noteId }) => [
        workspaceId,
        noteId,
      ]);
      const notes = await this.db.notes.bulkGet(keys);
      if (
        notes.some(
          (note, index) =>
            !note?.trashedAt || note.revision !== entries[index].revision,
        )
      ) {
        throw new Error(
          'Trash changed. Review the current notes and confirm again.',
        );
      }
      await this.db.notes.bulkDelete(keys);
    });
  }

  saveFolder(
    workspaceId: string,
    name: string,
    parentId: string | null,
    folderId?: string,
  ) {
    return this.write(workspaceId, async () => {
      const folders = await this.folders(workspaceId);
      const current = folderId
        ? folders.find((folder) => folder.folderId === folderId)
        : undefined;
      if (folderId && !current)
        throw new Error('This folder is no longer available.');
      const parent = current ? current.parentId : parentId;
      if (
        parent &&
        !folders.some(
          (folder) => folder.folderId === parent && !folder.parentId,
        )
      ) {
        throw new Error('Choose a top-level folder.');
      }
      const label = validateName(name);
      if (
        folders.some(
          (folder) =>
            folder.folderId !== folderId &&
            folder.parentId === parent &&
            normalizeName(folder.name) === normalizeName(label),
        )
      )
        throw new Error('A folder with that name already exists here.');
      const now = stamp();
      const folder: NoteFolder = {
        workspaceId,
        folderId: folderId ?? crypto.randomUUID(),
        name: label,
        parentId: parent,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
        revision: (current?.revision ?? -1) + 1,
      };
      await this.db.noteFolders.put(folder);
      return folder;
    });
  }

  deleteFolder(workspaceId: string, folderId: string) {
    return this.write(workspaceId, async () => {
      const folder = await this.db.noteFolders.get([workspaceId, folderId]);
      if (!folder) throw new Error('This folder is no longer available.');
      const children = (await this.folders(workspaceId)).filter(
        (item) => item.parentId === folderId,
      );
      for (const child of children) {
        await this.db.noteFolders.put({
          ...child,
          parentId: null,
          updatedAt: stamp(),
          revision: child.revision + 1,
        });
      }
      const notes = (await this.all(workspaceId)).filter(
        (note) => note.folderId === folderId,
      );
      await this.db.notes.bulkPut(
        notes.map((note) => ({
          ...note,
          folderId: null,
          revision: note.revision + 1,
        })),
      );
      await this.db.noteFolders.delete([workspaceId, folderId]);
    });
  }

  saveTag(workspaceId: string, name: string, color: TagColor, tagId?: string) {
    return this.write(workspaceId, async () => {
      const tags = await this.tags(workspaceId);
      const current = tagId
        ? tags.find((tag) => tag.tagId === tagId)
        : undefined;
      if (tagId && !current)
        throw new Error('This tag is no longer available.');
      const label = validateName(name);
      if (
        tags.some(
          (item) =>
            item.tagId !== tagId &&
            normalizeName(item.name) === normalizeName(label),
        )
      ) {
        throw new Error('A tag with that name already exists.');
      }
      const now = stamp();
      const tag: NoteTag = {
        workspaceId,
        tagId: tagId ?? crypto.randomUUID(),
        name: label,
        color,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
        revision: (current?.revision ?? -1) + 1,
      };
      await this.db.noteTags.put(tag);
      return tag;
    });
  }

  deleteTag(workspaceId: string, tagId: string) {
    return this.write(workspaceId, async () => {
      const notes = (await this.all(workspaceId)).filter((note) =>
        note.tagIds.includes(tagId),
      );
      await this.db.notes.bulkPut(
        notes.map((note) => ({
          ...note,
          tagIds: note.tagIds.filter((id) => id !== tagId),
          revision: note.revision + 1,
        })),
      );
      await this.db.noteTags.delete([workspaceId, tagId]);
    });
  }

  private inWorkspace<T>(
    table: Table<T, [string, string]>,
    workspaceId: string,
  ) {
    return table.where('workspaceId').equals(workspaceId).toArray();
  }

  private change(
    workspaceId: string,
    noteId: string,
    revision: number | undefined,
    patch: (note: Note) => Partial<Note> | Promise<Partial<Note>>,
    allowTrash = false,
  ) {
    return this.write(workspaceId, async () => {
      const note = await this.getById(workspaceId, noteId);
      if (
        !note ||
        (!allowTrash && note.trashedAt) ||
        (revision !== undefined && note.revision !== revision)
      ) {
        throw new NoteConflict(note);
      }
      const updated = {
        ...note,
        ...(await patch(note)),
        revision: note.revision + 1,
        updatedAt: stamp(),
      };
      await this.db.notes.put(updated);
      return updated;
    });
  }

  private async write<T>(
    workspaceId: string,
    action: () => Promise<T>,
  ): Promise<T> {
    const {
      deviceMeta,
      workspaceGenerations,
      notes,
      noteFolders,
      noteTags,
      goals,
    } = this.db;
    if (Dexie.currentTransaction?.db === this.db) return action();
    const run = async () =>
      this.db.transaction(
        'rw',
        [deviceMeta, workspaceGenerations, notes, noteFolders, noteTags, goals],
        async () => {
          const meta = await deviceMeta.get('device');
          const generation = await workspaceGenerations.get(workspaceId);
          if (
            meta?.activeWorkspaceId !== workspaceId ||
            generation?.state !== 'active'
          ) {
            throw new Error(
              'The active workspace changed. Reopen Notes to continue.',
            );
          }
          const result = await action();
          await workspaceGenerations.update(workspaceId, {
            revision: generation.revision + 1,
          });
          return result;
        },
      );
    return navigator.locks
      ? await navigator.locks.request(workspaceWriteLockName, run)
      : run();
  }
}

function normalizeName(name: string) {
  return name.trim().normalize('NFKC').toLocaleLowerCase();
}

function validateName(name: string) {
  const label = name.trim();
  if (!label || label.length > 60)
    throw new Error('Enter a name between 1 and 60 characters.');
  return label;
}

export const notesRepository = new NotesRepository(database);
