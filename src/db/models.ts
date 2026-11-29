export type Theme = 'system' | 'light' | 'dark';
export type ContextCategory = 'goals' | 'streaks' | 'notes' | 'history';
export type LocalDate = `${number}-${number}-${number}`;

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

export interface Habit {
  habitId: string;
  title: string;
  goalId?: string;
  createdOn: LocalDate;
  status: 'active' | 'archived';
}

export interface Sheet extends EditableRecord {
  sheetId: string;
  title: string;
  kind: 'habits';
  habits: Habit[];
}

export interface HabitLog extends WorkspaceRecord {
  sheetId: string;
  habitId: string;
  localDate: LocalDate;
  checkedAt: string;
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

export interface Goal extends EditableRecord {
  goalId: string;
  title: string;
  description?: string;
  dueDate: LocalDate;
  status: 'open' | 'complete';
  completedOn?: LocalDate;
}

export interface CalendarItem extends EditableRecord {
  calendarItemId: string;
  title: string;
  localDate: LocalDate;
  details?: string;
}

export interface WeeklyReview extends EditableRecord {
  weekStart: LocalDate;
  reflection: string;
  nextAction: string;
  savedAt: string;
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
  libraryView?: 'grid' | 'list';
  pdfContinuous?: boolean;
  pdfSoftSurround?: boolean;
  libraryPersistence?: 'granted' | 'unavailable';
  lastBackupAt?: string;
  helpRegion?: string;
  provider?: { origin: string; path: string; model: string };
  allowedContext: ContextCategory[];
}
