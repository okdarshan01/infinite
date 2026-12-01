import type { WorkspaceRows } from '../../src/backup/records';
import {
  normalizeDocument,
  plainTextOf,
} from '../../src/features/notes/note-document';
import { syntheticPdf } from './synthetic-pdf';

export const backupDate = '2026-11-30T10:00:00.000Z';
export const backupDay = '2026-11-30';
const source = {
  itemId: 'guide',
  pdfTitle: 'Synthetic field guide',
  page: 1,
  quote: 'Sample passage',
};

export async function backupWorkspace(workspaceId: string, pdfBytes?: number) {
  const editable = {
    workspaceId,
    createdAt: backupDate,
    updatedAt: backupDate,
    revision: 1,
  };
  const bodyJson = normalizeDocument({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: source.quote, marks: [{ type: 'bold' }] },
          {
            type: 'pdfSource',
            attrs: { ...source, label: 'Guide · p. 1', highlightId: 'passage' },
          },
        ],
      },
    ],
  });
  const pdf = new Blob([new Uint8Array(syntheticPdf({ bytes: pdfBytes }))], {
    type: 'application/pdf',
  });
  const coverThumbnail = new Blob(
    [
      Uint8Array.from(
        atob(
          'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEALmk0mk0iIiIiIgBoSygABc6zbAAA',
        ),
        (c) => c.charCodeAt(0),
      ),
    ],
    { type: 'image/webp' },
  );
  const rows: WorkspaceRows = {
    workspaceSettings: [
      {
        workspaceId,
        formatVersion: 1,
        onboarded: true,
        displayName: 'Sample learner',
      },
    ],
    notes: [
      {
        ...editable,
        noteId: 'reading',
        title: 'Reading notes',
        bodyJson,
        plainText: plainTextOf(bodyJson),
        createdOn: backupDay,
        folderId: 'course',
        tagIds: ['study'],
        pinned: true,
        archived: false,
        trashedAt: null,
        goalId: 'study',
        source,
      },
    ],
    noteFolders: [
      { ...editable, folderId: 'course', name: 'Course', parentId: null },
    ],
    noteTags: [{ ...editable, tagId: 'study', name: 'Study', color: 'accent' }],
    sheets: [
      {
        ...editable,
        sheetId: 'daily',
        title: 'Daily practice',
        kind: 'habits',
        frozenHeader: true,
        habits: [
          {
            habitId: 'read',
            title: 'Read',
            goalId: 'study',
            links: [{ kind: 'pdf', id: 'guide', label: 'Guide' }],
            createdOn: backupDay,
            startOn: backupDay,
            status: 'active',
            revision: 1,
            schedules: [{ effectiveOn: backupDay, rule: { kind: 'daily' } }],
          },
        ],
      },
    ],
    spreadsheets: [
      {
        ...editable,
        sheetId: 'sample-grid',
        title: 'Study tracker',
        description: '',
        tagIds: ['study'],
        columns: [{ id: 'topic', header: 'Topic', width: 144, kind: 'text' }],
        rowCount: 30,
        frozen: true,
        archived: false,
        trashedAt: null,
      },
    ],
    spreadsheetRows: [
      {
        workspaceId,
        sheetId: 'sample-grid',
        row: 12,
        cells: { topic: { raw: '=Sample text', bold: true, fill: 'info' } },
      },
    ],
    habitLogs: [
      {
        workspaceId,
        sheetId: 'daily',
        habitId: 'read',
        localDate: backupDay,
        checkedAt: backupDate,
        state: 'completed',
        note: 'One page',
      },
    ],
    libraryItems: [
      {
        ...editable,
        itemId: 'guide',
        title: source.pdfTitle,
        originalFilename: 'guide.pdf',
        blobId: 'original',
        byteLength: pdf.size,
        addedAt: backupDate,
        pageCount: 3,
        lastPage: 2,
        lastZoom: 'width',
        status: 'reading',
        progress: 66,
        tagIds: ['study'],
        coverThumbnail,
      },
    ],
    highlights: [
      {
        ...editable,
        highlightId: 'passage',
        itemId: 'guide',
        page: 1,
        quote: source.quote,
        textRange: { start: 1, end: 7 },
        tone: 'sage',
        noteId: 'reading',
      },
    ],
    goals: [
      {
        ...editable,
        goalId: 'study',
        title: 'Study',
        dueDate: backupDay,
        status: 'open',
        links: [{ kind: 'note', id: 'reading', label: 'Reading notes' }],
      },
    ],
    goalMilestones: [
      {
        ...editable,
        goalId: 'study',
        milestoneId: 'first',
        title: 'Read a page',
        position: 0,
        completed: true,
      },
    ],
    calendarItems: [
      {
        ...editable,
        calendarItemId: 'review',
        title: 'Review',
        localDate: backupDay,
        kind: 'task',
        completed: false,
        links: [{ kind: 'pdf', id: 'guide', label: 'Guide' }],
      },
    ],
    weeklyReviews: [
      {
        ...editable,
        reviewId: 'week',
        weekStart: backupDay,
        status: 'completed',
        completedAt: backupDate,
        wins: 'I read a page',
        challenges: '',
        learned: '',
        intention: 'Read again',
        focusGoalIds: ['study'],
        energy: 4,
        snapshot: {
          focusGoals: [{ goalId: 'study', title: 'Study' }],
          lookBack: {
            partialFirstWeek: false,
            days: [{ date: backupDay, activity: 3 }],
            goalsProgressed: 1,
            goalsCompleted: 0,
            goalsInView: 1,
            milestones: 1,
            habitsCompleted: 1,
            habitsScheduled: 1,
            longestCurrentStreak: { days: 1, weeks: 0 },
            tasksCompleted: 0,
            pastEvents: 0,
            itemsTouched: 1,
            itemsFinished: 0,
            notesCreated: 1,
            notesEdited: 1,
            linkedNotes: 1,
          },
        },
      },
    ],
    coachMessages: [
      {
        workspaceId,
        messageId: 'message',
        turnId: 'turn',
        role: 'user',
        text: 'Study prompt',
        state: 'complete',
        createdAt: backupDate,
      },
    ],
  };
  return {
    rows,
    blobs: [
      {
        workspaceId,
        blobId: 'original',
        blob: pdf,
        byteLength: pdf.size,
        mediaType: 'application/pdf' as const,
      },
    ],
  };
}
