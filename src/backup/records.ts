import type { WorkspaceDatabase } from '../db/database';
import type {
  CalendarItem,
  CoachMessage,
  Goal,
  GoalMilestone,
  HabitLog,
  Highlight,
  LibraryItem,
  Note,
  NoteFolder,
  NoteTag,
  Sheet,
  Spreadsheet,
  SpreadsheetRow,
  WeeklyReview,
  WorkspaceSettings,
  PdfBlob,
} from '../db/models';
import { detachPdfSource, plainTextOf } from '../features/notes/note-document';

export const tables = [
  'workspaceSettings',
  'notes',
  'noteFolders',
  'noteTags',
  'sheets',
  'spreadsheets',
  'spreadsheetRows',
  'habitLogs',
  'libraryItems',
  'highlights',
  'goals',
  'goalMilestones',
  'calendarItems',
  'weeklyReviews',
  'coachMessages',
] as const;
export const binaryTable = 'pdfBlobs';
export type TableName = (typeof tables)[number];
export type WorkspaceRows = {
  workspaceSettings: WorkspaceSettings[];
  notes: Note[];
  noteFolders: NoteFolder[];
  noteTags: NoteTag[];
  sheets: Sheet[];
  spreadsheets: Spreadsheet[];
  spreadsheetRows: SpreadsheetRow[];
  habitLogs: HabitLog[];
  libraryItems: LibraryItem[];
  highlights: Highlight[];
  goals: Goal[];
  goalMilestones: GoalMilestone[];
  calendarItems: CalendarItem[];
  weeklyReviews: WeeklyReview[];
  coachMessages: CoachMessage[];
};

export interface BackupOptions {
  pdfs: boolean;
  coach: boolean;
}

export interface WorkspaceVersion {
  workspaceId: string;
  revision: number;
}

export class BackupError extends Error {}

export function ownedRows(
  db: WorkspaceDatabase,
  table: TableName | 'pdfBlobs' | 'reviewCheckpoints',
  workspaceId: string,
) {
  return db.table<{ workspaceId: string }>(table).where({ workspaceId });
}

export async function activeVersion(db: WorkspaceDatabase) {
  const meta = await db.deviceMeta.get('device');
  const generation =
    meta && (await db.workspaceGenerations.get(meta.activeWorkspaceId));
  if (generation?.state !== 'active')
    throw new BackupError('Your workspace could not be opened.');
  return generation;
}

export async function readSnapshot(
  db: WorkspaceDatabase,
  options: BackupOptions,
) {
  return db.transaction(
    'r',
    [
      ...tables,
      binaryTable,
      'workspaceGenerations',
      'deviceMeta',
      'deviceSettings',
    ],
    async () => {
      const generation = await activeVersion(db);
      const { workspaceId } = generation;
      const all = await Promise.all(
        tables.map(
          async (table) =>
            [
              table,
              table === 'coachMessages' && !options.coach
                ? []
                : await ownedRows(db, table, workspaceId).toArray(),
            ] as const,
        ),
      );
      const rows = Object.fromEntries(all) as WorkspaceRows;
      const blobs = options.pdfs
        ? await db.pdfBlobs.where({ workspaceId }).toArray()
        : [];
      const tags = new Set(rows.noteTags.map((tag) => tag.tagId));
      const notes = new Set(rows.notes.map((note) => note.noteId));
      // Deleting a note or tag in older builds could leave a Library reference.
      for (const item of rows.libraryItems)
        item.tagIds = item.tagIds.filter((id) => tags.has(id));
      for (const highlight of rows.highlights)
        if (highlight.noteId && !notes.has(highlight.noteId))
          delete highlight.noteId;
      if (!options.pdfs) omitLibrary(rows);
      return {
        generation,
        rows,
        blobs,
        device: await db.deviceSettings.get('device'),
      };
    },
  );
}

function omitLibrary(rows: WorkspaceRows) {
  rows.notes = rows.notes.map((note) => {
    const bodyJson = detachPdfSource(note.bodyJson);
    return {
      ...note,
      bodyJson,
      plainText: plainTextOf(bodyJson),
      highlightId: undefined,
      source: note.source && { ...note.source, itemId: undefined },
    };
  });
  rows.libraryItems = [];
  rows.highlights = [];
}

export async function describeWorkspace(
  db: WorkspaceDatabase,
  workspaceId: string,
) {
  return db.transaction('r', [...tables, 'workspaceGenerations'], async () => {
    const generation = await db.workspaceGenerations.get(workspaceId);
    const counts = Object.fromEntries(
      await Promise.all(
        tables.map(
          async (table) =>
            [table, await ownedRows(db, table, workspaceId).count()] as const,
        ),
      ),
    ) as Record<TableName, number>;
    const items = await db.libraryItems.where({ workspaceId }).toArray();
    const sheets = await db.sheets.where({ workspaceId }).toArray();
    const habits = sheets.reduce((sum, sheet) => sum + sheet.habits.length, 0);
    const pdfBytes = items.reduce(
      (sum, item) => sum + item.byteLength + (item.coverThumbnail?.size ?? 0),
      0,
    );
    const hasData =
      tables.some(
        (table) =>
          table !== 'workspaceSettings' &&
          table !== 'sheets' &&
          counts[table] > 0,
      ) || habits > 0;
    return {
      counts,
      habits,
      pdfBytes,
      hasData,
      createdAt: generation?.createdAt,
      revision: generation?.revision,
    };
  });
}

export function pdfEntry(blob: PdfBlob) {
  if (
    blob.mediaType !== 'application/pdf' ||
    blob.blob.size !== blob.byteLength
  )
    throw new BackupError(
      'A stored PDF has inconsistent size or type. Check it in Library.',
    );
  return blob.blob;
}
