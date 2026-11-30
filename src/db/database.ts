import { workspaceDatabaseName } from './workspace-identifiers';
import Dexie from 'dexie';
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

const schemaV4: SchemaVersion = {
  version: 4,
  stores: {
    goalMilestones: '[workspaceId+goalId+milestoneId], [workspaceId+goalId]',
    habitLogs:
      '[workspaceId+sheetId+habitId+localDate], [workspaceId+localDate], [workspaceId+sheetId+habitId]',
  },
  upgrade: async (transaction) => {
    await transaction
      .table<Sheet>('sheets')
      .toCollection()
      .modify((sheet) => {
        sheet.habits = sheet.habits.map((habit) => ({
          ...habit,
          revision: 0,
          links: [],
          startOn: habit.createdOn,
          schedules: [
            { effectiveOn: habit.createdOn, rule: { kind: 'daily' } },
          ],
        }));
      });
    await transaction
      .table<HabitLog>('habitLogs')
      .toCollection()
      .modify({ state: 'completed' });
    await transaction
      .table<CalendarItem>('calendarItems')
      .toCollection()
      .modify({
        kind: 'event',
        completed: false,
        links: [],
      });
  },
};

const schemaV5: SchemaVersion = {
  version: 5,
  stores: {},
  upgrade: async (transaction) => {
    await transaction
      .table<Sheet>('sheets')
      .toCollection()
      .modify({ frozenHeader: true });
  },
};

const schemaV6: SchemaVersion = {
  version: 6,
  stores: {},
  upgrade: async (transaction) => {
    await transaction.table('deviceSettings').update('device', {
      coachNoticeAccepted: false,
      allowedContext: [],
      provider: undefined,
    });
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
  upgrade: async (transaction) => {
    await transaction
      .table<PreviousReview>('weeklyReviews')
      .toCollection()
      .modify((review) => {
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

export const schemaVersions: readonly SchemaVersion[] = [
  schemaV1,
  schemaV2,
  schemaV3,
  schemaV4,
  schemaV5,
  schemaV6,
  schemaV7,
];
type EntityKey = [workspaceId: string, entityId: string];

export class WorkspaceDatabase extends Dexie {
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
  declare goalMilestones: Table<GoalMilestone, [string, string, string]>;
  declare goals: Table<Goal, EntityKey>;
  declare calendarItems: Table<CalendarItem, EntityKey>;
  declare weeklyReviews: Table<WeeklyReview, [string, LocalDate]>;
  declare reviewCheckpoints: Table<ReviewCheckpoint, [string, LocalDate]>;
  declare coachMessages: Table<CoachMessage, EntityKey>;

  constructor(name = workspaceDatabaseName, versions = schemaVersions) {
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
