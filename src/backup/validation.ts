import { databaseSchemaVersion, migrateWorkspaceRows } from '../db/database';
import { cellColors, cellFills, cellKinds } from '../db/models';
import type { Habit, WorkspaceSettings } from '../db/models';
import {
  maxCellLength,
  maxColumns,
  maxRows,
  maxWidth,
  minWidth,
} from '../db/spreadsheet-limits';
import {
  normalizeDocument,
  plainTextOf,
} from '../features/notes/note-document';
import {
  validateEntryTime,
  validateGoalDates,
  validateSchedule,
} from '../features/planning/planning-domain';
import { readLocalDate, startOfWeek } from '../shared/lib/local-date';
import { limits, safeId, sections } from './limits';
import type { Section } from './limits';
import { BackupError } from './records';
import type { WorkspaceRows } from './records';

type Inspector = (value: unknown) => unknown;
type Row = Record<string, unknown>;

function invalid(): never {
  throw new BackupError('A record has an invalid field.');
}

export function object(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid();
  return value as Row;
}

export function integer(
  value: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    return invalid();
  return value;
}

const finite = (min: number, max: number) => (value: unknown) => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  )
    return invalid();
  return value;
};
const int: Inspector = (value) => integer(value);
const positive: Inspector = (value) => integer(value, 1);
const pct = finite(0, 100);
const text =
  (max: number, min = 0) =>
  (value: unknown): string => {
    if (typeof value !== 'string' || value.length < min || value.length > max)
      return invalid();
    return value;
  };
const match =
  (pattern: RegExp, max: number) =>
  (value: unknown): string => {
    const result = text(max)(value);
    if (!pattern.test(result)) return invalid();
    return result;
  };
const id = match(safeId, 100);
const hash = match(/^[a-f0-9]{64}$/, 64);
const bool: Inspector = (value) =>
  typeof value === 'boolean' ? value : invalid();
export const stamp = (value: unknown) => {
  const candidate = match(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/,
    24,
  )(value);
  const parsed = new Date(candidate);
  if (
    !Number.isFinite(+parsed) ||
    parsed.toISOString().slice(0, 19) !== candidate.slice(0, 19)
  )
    return invalid();
  return candidate;
};
const day = (value: unknown) => readLocalDate(text(10)(value)) ?? invalid();
const monday = (value: unknown) => {
  const date = day(value);
  return startOfWeek(date) === date ? date : invalid();
};
const choice =
  (...values: unknown[]): Inspector =>
  (value) =>
    values.includes(value) ? value : invalid();
const optional =
  (check: Inspector): Inspector =>
  (value) =>
    value === undefined ? undefined : check(value);
const nullable =
  (check: Inspector): Inspector =>
  (value) =>
    value === null ? null : check(value);
const array =
  (check: Inspector, max: number = limits.records): Inspector =>
  (value) => {
    if (!Array.isArray(value) || value.length > max) return invalid();
    return value.map(check);
  };

function fields(shape: Record<string, Inspector>) {
  return (value: unknown): Row => {
    const source = object(value);
    const result: Row = {};
    for (const [key, check] of Object.entries(shape)) {
      const found = check(Object.hasOwn(source, key) ? source[key] : undefined);
      if (found !== undefined) result[key] = found;
    }
    return result;
  };
}

const editable = { createdAt: stamp, updatedAt: stamp, revision: int };
const ids = array(id);
const rule: Inspector = (value) => {
  const source = object(value);
  const kind = choice('daily', 'weekdays', 'weekly')(source.kind);
  const result =
    kind === 'daily'
      ? { kind }
      : kind === 'weekdays'
        ? fields({
            kind: choice('weekdays'),
            days: array((n) => integer(n, 0, 6), 7),
          })(source)
        : fields({ kind: choice('weekly'), target: positive })(source);
  if (validateSchedule(result as Habit['schedules'][number]['rule']))
    return invalid();
  return result;
};
const link = fields({
  kind: choice('note', 'pdf', 'sheet'),
  id,
  label: text(300),
});
const openPdfSource = fields({
  itemId: optional(id),
  pdfTitle: text(300),
  page: positive,
  quote: text(32_000),
});

function noteDocument(value: unknown) {
  if (object(value).type !== 'doc' || !Array.isArray(object(value).content))
    return invalid();
  const document = normalizeDocument(value);
  return document;
}

const answers = {
  wins: text(2000),
  challenges: text(2000),
  learned: text(2000),
  intention: text(2000),
  energy: optional(choice(1, 2, 3, 4, 5)),
  focusGoalIds: array(id, 3),
};

const lookBack = fields({
  partialFirstWeek: bool,
  days: array(fields({ date: day, activity: int }), 7),
  goalsProgressed: int,
  goalsCompleted: int,
  goalsInView: int,
  milestones: int,
  habitsCompleted: int,
  habitsScheduled: int,
  longestCurrentStreak: fields({ days: int, weeks: int }),
  tasksCompleted: int,
  pastEvents: int,
  itemsTouched: int,
  itemsFinished: int,
  notesCreated: int,
  notesEdited: int,
  linkedNotes: int,
});

const checks = {
  settings: fields({
    formatVersion: choice(1),
    onboarded: bool,
    displayName: optional(text(60)),
  }),
  notes: fields({
    ...editable,
    noteId: id,
    title: text(10000),
    bodyJson: noteDocument,
    createdOn: day,
    folderId: nullable(id),
    tagIds: ids,
    pinned: bool,
    archived: bool,
    trashedAt: nullable(stamp),
    goalId: optional(id),
    highlightId: optional(id),
    source: optional(openPdfSource),
    reviewWeekStart: optional(monday),
    reviewCopy: optional(bool),
  }),
  folders: fields({
    ...editable,
    folderId: id,
    name: text(200, 1),
    parentId: nullable(id),
  }),
  tags: fields({
    ...editable,
    tagId: id,
    name: text(200, 1),
    color: choice('accent', 'neutral', 'quiet'),
  }),
  sheets: fields({
    ...editable,
    sheetId: id,
    title: text(160),
    kind: choice('habits'),
    frozenHeader: optional(bool),
  }),
  spreadsheets: fields({
    ...editable,
    sheetId: id,
    title: text(120, 1),
    description: text(1000),
    tagIds: ids,
    columns: array(
      fields({
        id,
        header: text(120),
        width: (value) => integer(value, minWidth, maxWidth),
        kind: choice(...cellKinds),
      }),
      maxColumns,
    ),
    rowCount: (value) => integer(value, 1, maxRows),
    frozen: bool,
    archived: bool,
    trashedAt: nullable(stamp),
  }),
  'spreadsheet-rows': fields({
    sheetId: id,
    row: (value) => integer(value, 0, maxRows - 1),
    cells: (value) => {
      const options = Object.entries(object(value));
      if (!options.length || options.length > maxColumns) return invalid();
      const cell = fields({
        raw: text(maxCellLength),
        literal: optional(choice(true)),
        bold: optional(bool),
        color: optional(choice(...cellColors)),
        fill: optional(choice(...cellFills)),
      });
      return Object.fromEntries(
        options.map(([key, data]) => [id(key), cell(data)]),
      );
    },
  }),
  habits: fields({
    habitId: id,
    sheetId: id,
    title: text(160, 1),
    description: optional(text(1000)),
    goalId: optional(id),
    createdOn: day,
    startOn: day,
    endOn: optional(day),
    archivedOn: optional(day),
    status: choice('active', 'archived'),
    revision: int,
    schedules: array(fields({ effectiveOn: day, rule })),
  }),
  'habit-logs': fields({
    sheetId: id,
    habitId: id,
    localDate: day,
    checkedAt: stamp,
    state: choice('completed', 'skipped'),
    note: optional(text(1000)),
  }),
  library: fields({
    ...editable,
    itemId: id,
    title: text(300, 1),
    originalFilename: text(65535),
    blobId: id,
    byteLength: (value) => integer(value, 5, limits.pdf),
    addedAt: stamp,
    pageCount: positive,
    lastPage: positive,
    lastZoom: (value) =>
      value === 'width' || value === 'page' ? value : finite(0.01, 20)(value),
    status: choice('to-read', 'reading', 'finished'),
    progress: pct,
    author: optional(text(200)),
    contentHash: optional(hash),
    tagIds: ids,
    lastOpenedAt: optional(stamp),
    finishedAt: optional(stamp),
  }),
  highlights: fields({
    ...editable,
    highlightId: id,
    itemId: id,
    page: positive,
    quote: text(32_000),
    textRange: fields({ start: int, end: positive }),
    rectangles: optional(
      array(
        fields({
          x: finite(0, 1),
          y: finite(0, 1),
          width: finite(Number.MIN_VALUE, 1),
          height: finite(Number.MIN_VALUE, 1),
        }),
        1500,
      ),
    ),
    tone: choice('sage', 'mist', 'stone', 'sand'),
    comment: optional(text(4000)),
    noteId: optional(id),
  }),
  goals: fields({
    ...editable,
    goalId: id,
    title: text(160, 1),
    description: optional(text(4000)),
    dueDate: day,
    startOn: optional(day),
    status: choice('open', 'paused', 'complete', 'archived'),
    completedOn: optional(day),
    horizon: optional(choice('day', 'week', 'month', 'quarter', 'year')),
    area: optional(text(60)),
    parentGoalId: optional(id),
    progressMode: optional(choice('manual', 'milestones')),
    manualProgress: optional(pct),
    activity: optional(array(fields({ at: stamp, label: text(300) }))),
  }),
  milestones: fields({
    ...editable,
    milestoneId: id,
    goalId: id,
    title: text(160, 1),
    position: int,
    completed: bool,
  }),
  calendar: fields({
    ...editable,
    calendarItemId: id,
    title: text(160, 1),
    localDate: day,
    details: optional(text(2000)),
    kind: choice('event', 'task'),
    completed: bool,
    completedOn: optional(day),
    startTime: optional(text(5)),
    endTime: optional(text(5)),
  }),
  links: fields({
    owner: choice('goal', 'habit', 'calendar'),
    ownerId: id,
    sheetId: optional(id),
    links: array(link),
  }),
  'weekly-reviews': fields({
    ...editable,
    ...answers,
    reviewId: id,
    weekStart: monday,
    status: choice('completed', 'draft'),
    snapshot: optional(
      fields({
        lookBack,
        focusGoals: array(fields({ goalId: id, title: text(160) }), 3),
      }),
    ),
    completedAt: optional(stamp),
  }),
  coach: fields({
    messageId: match(/^[a-z0-9_-]{1,100}(?:\.reply)?$/i, 106),
    turnId: id,
    role: choice('user', 'assistant'),
    text: text(250_000),
    state: choice('complete', 'stopped', 'failed'),
    createdAt: stamp,
  }),
} satisfies Record<Section, Inspector>;

export type Areas = Record<Section, Row[]>;

function stripStorage(row: object): Row {
  const result = { ...row } as Row;
  for (const field of [
    'workspaceId',
    'plainText',
    'coverThumbnail',
    'habits',
    'links',
  ])
    delete result[field];
  return result;
}

function rawAreas(rows: WorkspaceRows): Areas {
  const links: Row[] = [];
  function register(
    owner: string,
    ownerId: string,
    values: unknown,
    sheetId?: string,
  ) {
    if (values !== undefined)
      links.push({ owner, ownerId, sheetId, links: values });
  }
  const habits = rows.sheets.flatMap(({ habits, sheetId }) =>
    habits.map((habit) => {
      register('habit', habit.habitId, habit.links, sheetId);
      return { ...stripStorage(habit), sheetId };
    }),
  );
  for (const goal of rows.goals) register('goal', goal.goalId, goal.links);
  for (const entry of rows.calendarItems)
    register('calendar', entry.calendarItemId, entry.links);

  return {
    notes: rows.notes.map(stripStorage),
    folders: rows.noteFolders.map(stripStorage),
    tags: rows.noteTags.map(stripStorage),
    sheets: rows.sheets.map(stripStorage),
    spreadsheets: rows.spreadsheets.map(stripStorage),
    'spreadsheet-rows': rows.spreadsheetRows.map(stripStorage),
    habits,
    'habit-logs': rows.habitLogs.map(stripStorage),
    library: rows.libraryItems.map(stripStorage),
    highlights: rows.highlights.map(stripStorage),
    goals: rows.goals.map(stripStorage),
    milestones: rows.goalMilestones.map(stripStorage),
    calendar: rows.calendarItems.map(stripStorage),
    'weekly-reviews': rows.weeklyReviews.map(stripStorage),
    settings: rows.workspaceSettings.map(stripStorage),
    coach: rows.coachMessages.map(stripStorage),
    links,
  };
}

export function projectAreas(rows: WorkspaceRows): Areas {
  return validateAreas(rawAreas(rows));
}

export async function upgradeAreas(input: Areas, version: number) {
  if (version === databaseSchemaVersion) return validateAreas(input);
  const sheets = structuredClone(input.sheets);
  const bySheet = new Map<string, Row[]>();
  for (const habit of input.habits) {
    const sheetId = id(habit.sheetId);
    const record = { ...habit };
    delete record.sheetId;
    const current = bySheet.get(sheetId) ?? [];
    current.push(record);
    bySheet.set(sheetId, current);
  }
  for (const sheet of sheets) {
    const sheetId = id(sheet.sheetId);
    sheet.habits = bySheet.get(sheetId) ?? [];
    bySheet.delete(sheetId);
  }
  if (bySheet.size) throw new BackupError('A habit has no matching sheet.');
  const changed = {
    notes: input.notes,
    libraryItems: input.library,
    highlights: input.highlights,
    sheets,
    habitLogs: input['habit-logs'],
    calendarItems: input.calendar,
    weeklyReviews: input['weekly-reviews'],
    spreadsheetRows: input['spreadsheet-rows'],
  };
  try {
    await migrateWorkspaceRows(version, changed);
  } catch {
    throw new BackupError('An older record could not be updated.');
  }
  return validateAreas({
    ...input,
    sheets: sheets.map(stripStorage),
    habits: sheets.flatMap((sheet) =>
      (sheet.habits as Row[]).map((habit) => ({
        ...habit,
        sheetId: sheet.sheetId,
      })),
    ),
  });
}

export function validateAreas(
  source: Partial<Record<Section, unknown>>,
): Areas {
  return Object.fromEntries(
    sections.map((section) => {
      try {
        return [section, array(checks[section])(source[section] ?? [])];
      } catch {
        throw new BackupError(
          section + '.json contains a record Liminal couldn’t read.',
        );
      }
    }),
  ) as Areas;
}

function unique<T>(list: T[], key: (row: T) => string, area: string) {
  const result = new Map<string, T>();
  for (const row of list) {
    const index = key(row);
    if (result.has(index))
      throw new BackupError(area + ' contains duplicate records.');
    result.set(index, row);
  }
  return result;
}

export function unpackAreas(areas: Areas): WorkspaceRows {
  const typed = <T>(area: Section) => areas[area] as T[];
  const rows: WorkspaceRows = {
    workspaceSettings: typed('settings'),
    notes: typed('notes'),
    noteFolders: typed('folders'),
    noteTags: typed('tags'),
    sheets: typed('sheets'),
    spreadsheets: typed('spreadsheets'),
    spreadsheetRows: typed('spreadsheet-rows'),
    habitLogs: typed('habit-logs'),
    libraryItems: typed('library'),
    highlights: typed('highlights'),
    goals: typed('goals'),
    goalMilestones: typed('milestones'),
    calendarItems: typed('calendar'),
    weeklyReviews: typed('weekly-reviews'),
    coachMessages: typed('coach'),
  };
  const spreadsheets = unique(
    rows.spreadsheets,
    (sheet) => sheet.sheetId,
    'Spreadsheets',
  );
  const columns = new Map(
    [...spreadsheets].map(([sheetId, sheet]) => {
      if (!sheet.columns.length)
        throw new BackupError('A spreadsheet has no columns.');
      return [
        sheetId,
        unique(sheet.columns, (column) => column.id, 'Spreadsheet columns'),
      ];
    }),
  );
  unique(
    rows.spreadsheetRows,
    (row) => row.sheetId + ':' + row.row,
    'Spreadsheet rows',
  );
  for (const row of rows.spreadsheetRows) {
    const sheet = spreadsheets.get(row.sheetId);
    if (
      !sheet ||
      row.row >= sheet.rowCount ||
      Object.keys(row.cells).some(
        (cell) => !columns.get(row.sheetId)?.has(cell),
      )
    )
      throw new BackupError(
        'A spreadsheet row refers to a missing sheet, row, or column.',
      );
  }
  const habits = typed<Habit & { sheetId: string }>('habits');
  const sheetIndex = unique(rows.sheets, (s) => s.sheetId, 'Sheets');
  if (sheetIndex.size > 1)
    throw new BackupError('This backup contains more than one habit sheet.');
  const habitIndex = unique(
    habits,
    (h) => h.sheetId + ':' + h.habitId,
    'Habits',
  );
  const goals = unique(rows.goals, (g) => g.goalId, 'Goals');
  const calendar = unique(
    rows.calendarItems,
    (e) => e.calendarItemId,
    'Calendar',
  );
  const linkRows = typed<{
    owner: 'habit' | 'goal' | 'calendar';
    ownerId: string;
    sheetId?: string;
    links: Habit['links'];
  }>('links');
  unique(
    linkRows,
    ({ owner, sheetId, ownerId }) => [owner, sheetId, ownerId].join(':'),
    'Links',
  );
  for (const sheet of rows.sheets) sheet.habits = [];
  for (const entry of rows.calendarItems) entry.links = [];
  for (const habit of habits) habit.links = [];
  for (const { owner, ownerId, sheetId, links } of linkRows) {
    const linked =
      owner === 'habit' && sheetId
        ? habitIndex.get(sheetId + ':' + ownerId)
        : owner === 'goal' && !sheetId
          ? goals.get(ownerId)
          : owner === 'calendar' && !sheetId
            ? calendar.get(ownerId)
            : undefined;
    if (!linked) throw new BackupError('A link has no matching record.');
    linked.links = links;
  }
  for (const { sheetId, ...habit } of habits) {
    const sheet = sheetIndex.get(sheetId);
    if (
      !sheet ||
      !habit.schedules.length ||
      (habit.goalId && !goals.has(habit.goalId)) ||
      (habit.endOn && habit.endOn < habit.startOn)
    )
      throw new BackupError('A habit has an invalid sheet, goal, or schedule.');
    sheet.habits.push(habit);
  }
  verifyRelationships(rows, habitIndex, goals);
  return rows;
}

function checkParents<T>(
  rows: Map<string, T>,
  parent: (row: T) => string | undefined | null,
  message: string,
) {
  const checked = new Set<string>();
  for (const id of rows.keys()) {
    const visited = new Set<string>();
    let cursor: string | undefined | null = id;
    while (cursor && !checked.has(cursor)) {
      const row = rows.get(cursor);
      if (visited.has(cursor) || !row) throw new BackupError(message);
      visited.add(cursor);
      cursor = parent(row);
    }
    visited.forEach((value) => checked.add(value));
  }
}

function verifyRelationships(
  rows: WorkspaceRows,
  habits: ReadonlyMap<string, unknown>,
  goals: ReadonlyMap<string, WorkspaceRows['goals'][number]>,
) {
  if (rows.workspaceSettings.length !== 1)
    throw new BackupError('The backup needs one workspace settings record.');
  const folders = unique(rows.noteFolders, (r) => r.folderId, 'Folders');
  const tags = unique(rows.noteTags, (r) => r.tagId, 'Tags');
  const items = unique(rows.libraryItems, (r) => r.itemId, 'Library');
  unique(rows.libraryItems, (r) => r.blobId, 'Library original files');
  const highlights = unique(
    rows.highlights,
    (r) => r.highlightId,
    'Highlights',
  );
  const notes = unique(rows.notes, (r) => r.noteId, 'Notes');
  unique(
    rows.notes.filter((n) => n.highlightId),
    (r) => r.highlightId!,
    'Highlight notes',
  );
  unique(
    rows.notes.filter((n) => n.reviewWeekStart),
    (r) => r.reviewWeekStart!,
    'Review notes',
  );
  unique(rows.weeklyReviews, (r) => r.weekStart, 'Reviews');
  unique(rows.coachMessages, (r) => r.messageId, 'Coach');
  unique(
    rows.goalMilestones,
    (r) => r.goalId + ':' + r.milestoneId,
    'Milestones',
  );
  unique(
    rows.habitLogs,
    (r) => [r.sheetId, r.habitId, r.localDate].join(':'),
    'Check-ins',
  );
  checkParents(folders, (f) => f.parentId, 'A folder has an invalid parent.');
  checkParents(
    new Map(goals),
    (g) => g.parentGoalId,
    'A goal has an invalid parent.',
  );
  for (const row of rows.notes) {
    if (
      (row.folderId && !folders.has(row.folderId)) ||
      (row.goalId && !goals.has(row.goalId)) ||
      (row.highlightId && !highlights.has(row.highlightId)) ||
      row.tagIds.some((value) => !tags.has(value))
    )
      throw new BackupError(
        'A note has an invalid folder, goal, tag, or highlight.',
      );
    row.plainText = plainTextOf(row.bodyJson);
  }
  for (const row of rows.libraryItems) {
    if (
      row.lastPage > row.pageCount ||
      row.tagIds.some((value) => !tags.has(value))
    )
      throw new BackupError('A Library item has an invalid page or tag.');
  }
  for (const row of rows.highlights) {
    const source = items.get(row.itemId);
    if (
      !source ||
      row.page > source.pageCount ||
      row.textRange.start >= row.textRange.end ||
      (row.noteId && !notes.has(row.noteId))
    )
      throw new BackupError(
        'A highlight has an invalid source, range, or note.',
      );
  }
  if (rows.goals.some((row) => validateGoalDates(row.dueDate, row.startOn)))
    throw new BackupError('A goal has an invalid date.');
  if (rows.goalMilestones.some((row) => !goals.has(row.goalId)))
    throw new BackupError('A milestone has no matching goal.');
  if (
    rows.habitLogs.some((row) => !habits.has(row.sheetId + ':' + row.habitId))
  )
    throw new BackupError('A check-in has no matching habit.');
  if (
    rows.calendarItems.some((row) =>
      validateEntryTime(row.startTime, row.endTime),
    )
  )
    throw new BackupError('A calendar item has an invalid time.');
  if (
    rows.weeklyReviews.some(
      (row) =>
        row.status === 'completed' && (!row.snapshot || !row.completedAt),
    )
  )
    throw new BackupError('A completed review has no saved summary.');
}

export function recoveredSettings(row: WorkspaceSettings): WorkspaceSettings {
  return { ...row, onboarded: true };
}
