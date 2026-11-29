import Dexie from 'dexie';
import type { Table, Transaction } from 'dexie';
import type {
  CalendarItem,
  CoachMessage,
  DeviceMeta,
  DeviceSettings,
  Goal,
  HabitLog,
  Highlight,
  LibraryItem,
  LocalDate,
  Note,
  NoteFolder,
  NoteTag,
  PdfBlob,
  Sheet,
  WeeklyReview,
  WorkspaceGeneration,
  WorkspaceSettings,
} from './models';

interface SchemaVersion {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (transaction: Transaction) => Promise<void>;
}

const schemaV1: SchemaVersion = {
  version: 1,
  stores: {
    workspaceGenerations: 'workspaceId, state',
    deviceMeta: 'id',
    deviceSettings: 'id',
    workspaceSettings: 'workspaceId',
    notes:
      '[workspaceId+noteId], [workspaceId+goalId], [workspaceId+updatedAt], &[workspaceId+highlightId]',
    sheets: '[workspaceId+sheetId], &[workspaceId+kind]',
    habitLogs:
      '[workspaceId+sheetId+habitId+localDate], [workspaceId+localDate]',
    libraryItems:
      '[workspaceId+itemId], [workspaceId+addedAt], &[workspaceId+blobId]',
    pdfBlobs: '[workspaceId+blobId]',
    highlights: '[workspaceId+highlightId], [workspaceId+itemId+page]',
    goals: '[workspaceId+goalId], [workspaceId+dueDate], [workspaceId+status]',
    calendarItems: '[workspaceId+calendarItemId], [workspaceId+localDate]',
    weeklyReviews: '[workspaceId+weekStart]',
    coachMessages:
      '[workspaceId+messageId], [workspaceId+createdAt+messageId], [workspaceId+turnId]',
  },
};

const schemaV2: SchemaVersion = {
  version: 2,
  stores: {
    noteFolders: '[workspaceId+folderId]',
    noteTags: '[workspaceId+tagId]',
  },
  upgrade: async (transaction) => {
    await transaction.table('notes').toCollection().modify({
      folderId: null,
      tagIds: [],
      pinned: false,
      archived: false,
      trashedAt: null,
    });
  },
};

const schemaV3: SchemaVersion = {
  version: 3,
  stores: {
    libraryItems:
      '[workspaceId+itemId], [workspaceId+addedAt], &[workspaceId+blobId], [workspaceId+contentHash]',
    highlights:
      '[workspaceId+highlightId], [workspaceId+itemId+page], [workspaceId+itemId]',
  },
  upgrade: async (transaction) => {
    await transaction
      .table<LibraryItem>('libraryItems')
      .toCollection()
      .modify((item) => {
        item.lastZoom = 'width';
        item.status =
          item.lastPage > 1
            ? item.lastPage === item.pageCount
              ? 'finished'
              : 'reading'
            : 'to-read';
        item.progress =
          item.lastPage > 1
            ? Math.round((item.lastPage / Math.max(item.pageCount, 1)) * 100)
            : 0;
        item.tagIds = [];
      });
    await transaction
      .table<Highlight>('highlights')
      .toCollection()
      .modify({ tone: 'sage' });
  },
};

export const schemaVersions: readonly SchemaVersion[] = [
  schemaV1,
  schemaV2,
  schemaV3,
];
type EntityKey = [workspaceId: string, entityId: string];

export class InfiniteDatabase extends Dexie {
  declare workspaceGenerations: Table<WorkspaceGeneration, string>;
  declare deviceMeta: Table<DeviceMeta, 'device'>;
  declare deviceSettings: Table<DeviceSettings, 'device'>;
  declare workspaceSettings: Table<WorkspaceSettings, string>;
  declare notes: Table<Note, EntityKey>;
  declare noteFolders: Table<NoteFolder, EntityKey>;
  declare noteTags: Table<NoteTag, EntityKey>;
  declare sheets: Table<Sheet, EntityKey>;
  declare habitLogs: Table<HabitLog, [string, string, string, LocalDate]>;
  declare libraryItems: Table<LibraryItem, EntityKey>;
  declare pdfBlobs: Table<PdfBlob, EntityKey>;
  declare highlights: Table<Highlight, EntityKey>;
  declare goals: Table<Goal, EntityKey>;
  declare calendarItems: Table<CalendarItem, EntityKey>;
  declare weeklyReviews: Table<WeeklyReview, [string, LocalDate]>;
  declare coachMessages: Table<CoachMessage, EntityKey>;

  constructor(name = 'infinite-workspace', versions = schemaVersions) {
    super(name);

    for (const { version, stores, upgrade } of versions) {
      const definition = this.version(version).stores(stores);
      if (upgrade) definition.upgrade(upgrade);
    }

    this.on('populate', async (transaction) => {
      const workspaceId = crypto.randomUUID();
      await Promise.all([
        transaction.table('workspaceGenerations').add({
          workspaceId,
          state: 'active',
          createdAt: new Date().toISOString(),
          revision: 0,
        }),
        transaction
          .table('deviceMeta')
          .add({ id: 'device', activeWorkspaceId: workspaceId }),
        transaction
          .table('deviceSettings')
          .add({ id: 'device', theme: 'system', allowedContext: [] }),
        transaction
          .table('workspaceSettings')
          .add({ workspaceId, formatVersion: 1, onboarded: false }),
      ]);
    });
  }
}
