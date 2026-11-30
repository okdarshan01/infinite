import { database } from '../../db/instance';
import type { ContextCategory } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import { addDays, localToday } from '../../shared/lib/local-date';
import { notesRepository } from '../notes/notes-repository';
import { progressSummary } from '../planning/progress-summary';
import type { ContextItem } from './coach-context';
import { coachRepository } from './coach-repository';

export function readContext(
  workspaceId: string,
  noteId?: string,
  selection?: string,
) {
  const {
    deviceSettings,
    workspaceGenerations,
    coachMessages,
    goals,
    goalMilestones,
    sheets,
    habitLogs,
    notes,
  } = database;
  return database.transaction(
    'r',
    [
      deviceSettings,
      workspaceGenerations,
      coachMessages,
      goals,
      goalMilestones,
      sheets,
      habitLogs,
      notes,
    ],
    async () => {
      const device = await deviceSettings.get('device');
      const generation = await workspaceGenerations.get(workspaceId);
      if (!device || generation?.state !== 'active')
        throw new Error('Your workspace changed.');
      const allowed = device.allowedContext;
      const optIn = (category: ContextCategory) => allowed.includes(category);
      const [goalRows, milestones, sheet, logs, history, note] =
        await Promise.all([
          optIn('goals') ? planningRepository.goals(workspaceId) : [],
          optIn('goals') ? planningRepository.milestones(workspaceId) : [],
          optIn('streaks')
            ? planningRepository.habitSheet(workspaceId)
            : undefined,
          optIn('streaks') ? planningRepository.checkIns(workspaceId) : [],
          optIn('history') ? coachRepository.thread(workspaceId) : [],
          optIn('notes') && noteId
            ? notesRepository.getById(workspaceId, noteId)
            : undefined,
        ]);
      const today = localToday();
      const summary = progressSummary(
        {
          goals: goalRows,
          milestones,
          habits: sheet?.habits ?? [],
          logs,
          entries: [],
          notes: [],
          reading: [],
        },
        {
          from: addDays(today, -30),
          to: today,
          today,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      );
      const items: ContextItem[] = [
        ...summary.goals.map((goal, index) => ({
          id: 'goal-' + index,
          category: 'goals' as const,
          text: `Goal ${index + 1} · ${goal.progress}% · ${goal.status} · due ${goal.dueOn}`,
        })),
        ...summary.habits.map((habit, index) => ({
          id: 'habit-' + index,
          category: 'streaks' as const,
          text: `Habit ${index + 1} · current streak ${habit.currentStreak} ${habit.streakUnit}`,
        })),
        ...history
          .filter((entry) => entry.state === 'complete')
          .slice(-6)
          .reverse()
          .map((entry) => ({
            id: entry.messageId,
            category: 'history' as const,
            text: (entry.role === 'user' ? 'You: ' : 'Coach: ') + entry.text,
          })),
      ];
      if (
        note &&
        !note.trashedAt &&
        selection &&
        note.plainText.includes(selection)
      ) {
        items.push({ id: note.noteId, category: 'notes', text: selection });
      }
      return { allowed, items, revision: generation.revision };
    },
  );
}
