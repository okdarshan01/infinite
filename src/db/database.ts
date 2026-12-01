import { workspaceDatabaseName } from './workspace-identifiers';
import Dexie from 'dexie';
import { preserveLiteralCells } from './models';
import type { Table, Transaction } from 'dexie';
import type {
  CalendarItem,
  CoachMessage,
  DeviceMeta,
  DeviceSettings,
  Goal,
  GoalMilestone,
  HabitLog,
  Highlight,
  LibraryItem,
  LocalDate,
  Note,
  NoteFolder,
  NoteTag,
  PdfBlob,
  ReviewCheckpoint,
  Sheet,
  Spreadsheet,
  SpreadsheetRow,
  WeeklyReview,
  WorkspaceGeneration,
  WorkspaceSettings,
} from './models';

interface Migration {
  modify<T extends object>(
    table: string,
    change: Partial<T> | ((record: T) => void),
  ): Promise<void>;
  resetCoach(): Promise<void>;
}

interface SchemaVersion {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (transaction: Transaction) => Promise<void>;
  workspaceUpgrade?: (migration: Migration) => Promise<void>;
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
  workspaceUpgrade: async (transaction) => {
    await transaction.modify('notes', {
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
  workspaceUpgrade: async (transaction) => {
    await transaction.modify<LibraryItem>('libraryItems', (item) => {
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
    await transaction.modify<Highlight>('highlights', { tone: 'sage' });
  },
};

const schemaV4: SchemaVersion = {
  version: 4,
  stores: {
    goalMilestones: '[workspaceId+goalId+milestoneId], [workspaceId+goalId]',
    habitLogs:
      '[workspaceId+sheetId+habitId+localDate], [workspaceId+localDate], [workspaceId+sheetId+habitId]',
  },
  workspaceUpgrade: async (transaction) => {
    await transaction.modify<Sheet>('sheets', (sheet) => {
      sheet.habits = sheet.habits.map((habit) => ({
        ...habit,
        revision: 0,
        links: [],
        startOn: habit.createdOn,
        schedules: [{ effectiveOn: habit.createdOn, rule: { kind: 'daily' } }],
      }));
    });
    await transaction.modify<HabitLog>('habitLogs', { state: 'completed' });
    await transaction.modify<CalendarItem>('calendarItems', {
      kind: 'event',
      completed: false,
      links: [],
    });
  },
};

const schemaV5: SchemaVersion = {
  version: 5,
  stores: {},
  workspaceUpgrade: async (transaction) => {
    await transaction.modify<Sheet>('sheets', { frozenHeader: true });
  },
};

const schemaV6: SchemaVersion = {
  version: 6,
  stores: {},
  workspaceUpgrade: async (transaction) => {
    await transaction.resetCoach();
  },
};

type PreviousReview = Partial<WeeklyReview> & {
  weekStart: LocalDate;
  reflection?: string;
  nextAction?: string;
  savedAt?: string;
};

const schemaV7: SchemaVersion = {
  version: 7,
  stores: {
    notes:
      '[workspaceId+noteId], [workspaceId+goalId], [workspaceId+updatedAt], &[workspaceId+highlightId], &[workspaceId+reviewWeekStart]',
    reviewCheckpoints: '[workspaceId+weekStart]',
  },
  workspaceUpgrade: async (transaction) => {
    await transaction.modify<PreviousReview>('weeklyReviews', (review) => {
      review.reviewId = 'review-' + review.weekStart;
      review.status = 'draft';
      review.wins = review.reflection ?? '';
      review.challenges = '';
      review.learned = '';
      review.intention = review.nextAction ?? '';
      review.focusGoalIds = [];
      review.createdAt ??=
        review.savedAt ?? review.weekStart + 'T00:00:00.000Z';
      review.updatedAt ??= review.savedAt ?? review.createdAt;
      review.revision ??= 0;
      delete review.reflection;
      delete review.nextAction;
      delete review.savedAt;
    });
  },
};

const schemaV8: SchemaVersion = {
  version: 8,
  stores: {
    spreadsheets: '[workspaceId+sheetId], [workspaceId+updatedAt]',
    spreadsheetRows: '[workspaceId+sheetId+row], [workspaceId+sheetId]',
  },
};

const schemaV9: SchemaVersion = {
  version: 9,
  stores: {},
  workspaceUpgrade: async (transaction) => {
    await transaction.modify<SpreadsheetRow>('spreadsheetRows', ({ cells }) => {
      if (cells && typeof cells === 'object') preserveLiteralCells(cells);
    });
  },
};

export const schemaVersions: readonly SchemaVersion[] = [
  schemaV1,
  schemaV2,
  schemaV3,
  schemaV4,
  schemaV5,
  schemaV6,
  schemaV7,
  schemaV8,
  schemaV9,
];
export const databaseSchemaVersion = schemaVersions.at(-1)!.version;

export async function migrateWorkspaceRows(
  version: number,
  rows: Record<string, object[]>,
) {
  const migration: Migration = {
    async modify<T extends object>(
      table: string,
      change: Partial<T> | ((record: T) => void),
    ) {
      for (const row of rows[table] ?? []) {
        if (typeof change === 'function') change(row as T);
        else Object.assign(row, change);
      }
    },
    async resetCoach() {
      // Device data never enters a portable workspace.
    },
  };
  for (const schema of schemaVersions) {
    if (schema.version > version) await schema.workspaceUpgrade?.(migration);
  }
}

function indexedMigration(transaction: Transaction): Migration {
  return {
    async modify<T extends object>(
      table: string,
      change: Partial<T> | ((record: T) => void),
    ) {
      const rows = transaction.table<T>(table).toCollection();
      await rows.modify((row) => {
        if (typeof change === 'function') change(row);
        else Object.assign(row, change);
      });
    },
    async resetCoach() {
      await transaction.table('deviceSettings').update('device', {
        coachNoticeAccepted: false,
        allowedContext: [],
        provider: undefined,
      });
    },
  };
}

type EntityKey = [workspaceId: string, entityId: string];

export class WorkspaceDatabase extends Dexie {
  private resetInProgress?: Promise<void>;
  declare workspaceGenerations: Table<WorkspaceGeneration, string>;
  declare deviceMeta: Table<DeviceMeta, 'device'>;
  declare deviceSettings: Table<DeviceSettings, 'device'>;
  declare workspaceSettings: Table<WorkspaceSettings, string>;
  declare notes: Table<Note, EntityKey>;
  declare noteFolders: Table<NoteFolder, EntityKey>;
  declare noteTags: Table<NoteTag, EntityKey>;
  declare sheets: Table<Sheet, EntityKey>;
  declare spreadsheets: Table<Spreadsheet, EntityKey>;
  declare spreadsheetRows: Table<SpreadsheetRow, [string, string, number]>;
  declare habitLogs: Table<HabitLog, [string, string, string, LocalDate]>;
  declare libraryItems: Table<LibraryItem, EntityKey>;
  declare pdfBlobs: Table<PdfBlob, EntityKey>;
  declare highlights: Table<Highlight, EntityKey>;
  declare goalMilestones: Table<GoalMilestone, [string, string, string]>;
  declare goals: Table<Goal, EntityKey>;
  declare calendarItems: Table<CalendarItem, EntityKey>;
  declare weeklyReviews: Table<WeeklyReview, [string, LocalDate]>;
  declare reviewCheckpoints: Table<ReviewCheckpoint, [string, LocalDate]>;
  declare coachMessages: Table<CoachMessage, EntityKey>;

  constructor(name = workspaceDatabaseName, versions = schemaVersions) {
    super(name);

    for (const { version, stores, upgrade, workspaceUpgrade } of versions) {
      const definition = this.version(version).stores(stores);
      if (workspaceUpgrade)
        definition.upgrade((transaction) =>
          workspaceUpgrade(indexedMigration(transaction)),
        );
      if (upgrade) definition.upgrade(upgrade);
    }

    this.on('versionchange', (event) => {
      if (event.newVersion !== null) return;
      // An erase from another tab needs this connection to release immediately.
      this.close({ disableAutoOpen: false });
      return false;
    });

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

  waitForReset() {
    return this.resetInProgress;
  }

  async resetStorage(
    afterDelete: () => Promise<void>,
    waitingForConnections: () => void,
  ) {
    let release!: () => void;
    this.resetInProgress = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      // Drain active reads before closing. Settings waits until the new database is ready.
      await this.transaction('rw', this.tables, () =>
        this.deviceMeta.get('device'),
      );
      this.close();
      try {
        await new Promise<void>((resolve, reject) => {
          const request = indexedDB.deleteDatabase(this.name);
          request.onblocked = waitingForConnections;
          request.onerror = () => reject(request.error);
          request.onsuccess = () => resolve();
        });
        await afterDelete();
      } finally {
        await this.open();
      }
    } finally {
      this.resetInProgress = undefined;
      release();
    }
  }
}
