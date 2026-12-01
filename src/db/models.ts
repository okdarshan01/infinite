export type Theme = 'system' | 'light' | 'dark';
export type ContextCategory = 'goals' | 'streaks' | 'notes' | 'history';
export type { LocalDate } from '../shared/lib/local-date';
import type { LocalDate, WeekStart } from '../shared/lib/local-date';

interface WorkspaceRecord {
  workspaceId: string;
}

interface EditableRecord extends WorkspaceRecord {
  createdAt: string;
  updatedAt: string;
  revision: number;
}

export interface WorkspaceGeneration extends WorkspaceRecord {
  state: 'staging' | 'active' | 'retired';
  createdAt: string;
  revision: number;
}

export interface DeviceMeta {
  id: 'device';
  activeWorkspaceId: string;
}

export interface DocumentNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: DocumentNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export interface Note extends EditableRecord {
  noteId: string;
  title: string;
  bodyJson: DocumentNode;
  plainText: string;
  createdOn: LocalDate;
  folderId: string | null;
  tagIds: string[];
  pinned: boolean;
  archived: boolean;
  trashedAt: string | null;
  goalId?: string;
  highlightId?: string;
  reviewWeekStart?: LocalDate;
  reviewCopy?: boolean;
  source?: { itemId?: string; pdfTitle: string; page: number; quote: string };
}

export interface NoteFolder extends EditableRecord {
  folderId: string;
  name: string;
  parentId: string | null;
}

export type TagColor = 'accent' | 'neutral' | 'quiet';

export interface NoteTag extends EditableRecord {
  tagId: string;
  name: string;
  color: TagColor;
}

export interface RecordLink {
  kind: 'note' | 'pdf' | 'sheet';
  id: string;
  label: string;
}

export type HabitSchedule =
  | { kind: 'daily' }
  | { kind: 'weekdays'; days: number[] }
  | { kind: 'weekly'; target: number };

export interface Habit {
  habitId: string;
  title: string;
  description?: string;
  goalId?: string;
  links: RecordLink[];
  createdOn: LocalDate;
  startOn: LocalDate;
  endOn?: LocalDate;
  status: 'active' | 'archived';
  archivedOn?: LocalDate;
  revision: number;
  schedules: { effectiveOn: LocalDate; rule: HabitSchedule }[];
}

export interface Sheet extends EditableRecord {
  sheetId: string;
  title: string;
  kind: 'habits';
  habits: Habit[];
  frozenHeader?: boolean;
}

export interface HabitLog extends WorkspaceRecord {
  sheetId: string;
  habitId: string;
  localDate: LocalDate;
  checkedAt: string;
  state: 'completed' | 'skipped';
  note?: string;
}

export type ReadingStatus = 'to-read' | 'reading' | 'finished';
export type PdfZoom = number | 'width' | 'page';
export type HighlightTone = 'sage' | 'mist' | 'stone' | 'sand';
export interface PageRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LibraryItem extends EditableRecord {
  itemId: string;
  title: string;
  originalFilename: string;
  blobId: string;
  byteLength: number;
  addedAt: string;
  pageCount: number;
  lastPage: number;
  lastZoom: PdfZoom;
  status: ReadingStatus;
  progress: number;
  author?: string;
  contentHash?: string;
  coverThumbnail?: Blob;
  tagIds: string[];
  lastOpenedAt?: string;
  finishedAt?: string;
}

export interface PdfBlob extends WorkspaceRecord {
  blobId: string;
  blob: Blob;
  byteLength: number;
  mediaType: 'application/pdf';
}

export interface Highlight extends EditableRecord {
  highlightId: string;
  itemId: string;
  page: number;
  quote: string;
  textRange: { start: number; end: number };
  rectangles?: PageRectangle[];
  tone: HighlightTone;
  comment?: string;
  noteId?: string;
}

export type GoalStatus = 'open' | 'paused' | 'complete' | 'archived';
export type GoalHorizon = 'day' | 'week' | 'month' | 'quarter' | 'year';

export interface Goal extends EditableRecord {
  goalId: string;
  title: string;
  description?: string;
  dueDate: LocalDate;
  startOn?: LocalDate;
  status: GoalStatus;
  completedOn?: LocalDate;
  horizon?: GoalHorizon;
  area?: string;
  parentGoalId?: string;
  progressMode?: 'manual' | 'milestones';
  manualProgress?: number;
  links?: RecordLink[];
  activity?: { at: string; label: string }[];
}

export interface GoalMilestone extends EditableRecord {
  milestoneId: string;
  goalId: string;
  title: string;
  position: number;
  completed: boolean;
}

export interface CalendarItem extends EditableRecord {
  calendarItemId: string;
  title: string;
  localDate: LocalDate;
  details?: string;
  kind: 'event' | 'task';
  completed: boolean;
  completedOn?: LocalDate;
  startTime?: string;
  endTime?: string;
  links: RecordLink[];
}

export interface ReviewAnswers {
  wins: string;
  challenges: string;
  learned: string;
  intention: string;
  energy?: 1 | 2 | 3 | 4 | 5;
  focusGoalIds: string[];
}

export interface ReviewLookBack {
  partialFirstWeek: boolean;
  days: { date: LocalDate; activity: number }[];
  goalsProgressed: number;
  goalsCompleted: number;
  goalsInView: number;
  milestones: number;
  habitsCompleted: number;
  habitsScheduled: number;
  longestCurrentStreak: { days: number; weeks: number };
  tasksCompleted: number;
  pastEvents: number;
  itemsTouched: number;
  itemsFinished: number;
  notesCreated: number;
  notesEdited: number;
  linkedNotes: number;
}

export interface ReviewFocusGoal {
  goalId: string;
  title: string;
}

export interface WeeklyReview extends EditableRecord, ReviewAnswers {
  reviewId: string;
  weekStart: LocalDate;
  status: 'draft' | 'completed';
  snapshot?: { lookBack: ReviewLookBack; focusGoals: ReviewFocusGoal[] };
  completedAt?: string;
}

export interface ReviewCheckpoint extends WorkspaceRecord {
  weekStart: LocalDate;
  reviewId: string;
  revision: number;
  answers: ReviewAnswers;
}

export interface ReviewReminder {
  day: number;
  enabled: boolean;
  snooze?: { on: LocalDate; weekStart: LocalDate };
}

export interface CoachMessage extends WorkspaceRecord {
  messageId: string;
  turnId: string;
  role: 'user' | 'assistant';
  text: string;
  state: 'complete' | 'stopped' | 'failed';
  createdAt: string;
}

export interface WorkspaceSettings extends WorkspaceRecord {
  formatVersion: 1;
  onboarded: boolean;
  displayName?: string;
}

export interface DeviceSettings {
  id: 'device';
  theme: Theme;
  calendarWeekStart?: WeekStart;
  reviewReminder?: ReviewReminder;
  libraryView?: 'grid' | 'list';
  pdfContinuous?: boolean;
  pdfSoftSurround?: boolean;
  libraryPersistence?: 'granted' | 'unavailable';
  lastBackupAt?: string;
  backupSnoozeUntil?: LocalDate;
  backupReminderDisabled?: boolean;
  helpRegion?: string;
  coachNoticeAccepted?: boolean;
  provider?: { origin: string; path: string; model: string };
  allowedContext: ContextCategory[];
}

export const cellKinds = [
  'text',
  'number',
  'date',
  'checkbox',
  'currency',
  'percent',
] as const;
export type CellKind = (typeof cellKinds)[number];
export const cellColors = ['ink', 'accent', 'caution', 'error'] as const;
export type CellColor = (typeof cellColors)[number];
export const cellFills = ['accent', 'caution', 'success', 'info'] as const;
export type CellFill = (typeof cellFills)[number];

export interface SpreadsheetColumn {
  id: string;
  header: string;
  width: number;
  kind: CellKind;
}

export interface SpreadsheetCell {
  raw: string;
  literal?: true;
  bold?: boolean;
  color?: CellColor;
  fill?: CellFill;
}

export interface Spreadsheet extends EditableRecord {
  sheetId: string;
  title: string;
  description: string;
  tagIds: string[];
  columns: SpreadsheetColumn[];
  rowCount: number;
  frozen: boolean;
  archived: boolean;
  trashedAt: string | null;
}

export interface SpreadsheetRow extends WorkspaceRecord {
  sheetId: string;
  row: number;
  cells: Record<string, SpreadsheetCell>;
}

// Version 8 rendered all leading equals signs and apostrophes literally.
export function preserveLiteralCells(cells: SpreadsheetRow['cells']) {
  for (const cell of Object.values(cells))
    if (typeof cell?.raw === 'string' && /^[=']/.test(cell.raw))
      cell.literal = true;
  return cells;
}
