import type { PlanningRepository } from '../../db/planning-repository';
import { database } from '../../db/instance';
import { listSpreadsheets } from '../../db/spreadsheet-catalog';
import type { IconName } from '../../shared/ui/icons';

export interface PlanningTitle {
  group: 'Goals' | 'Habits' | 'Sheets';
  icon: IconName;
  path: string;
  label: string;
}

export async function readPlanningTitles(
  repository: PlanningRepository,
  workspaceId: string,
): Promise<PlanningTitle[]> {
  const [goals, sheet, spreadsheets] = await Promise.all([
    repository.goals(workspaceId),
    repository.habitSheet(workspaceId),
    listSpreadsheets(database, workspaceId),
  ]);
  return [
    ...goals.map((goal): PlanningTitle => ({
      group: 'Goals',
      icon: 'goals',
      path: '/goals/' + goal.goalId,
      label: goal.title,
    })),
    ...spreadsheets
      .filter((entry) => !entry.trashedAt && !entry.archived)
      .map((entry): PlanningTitle => ({
        group: 'Sheets',
        icon: 'sheets',
        path: '/sheets/' + entry.sheetId,
        label: entry.title,
      })),
    ...(sheet
      ? [
          {
            group: 'Habits' as const,
            icon: 'sheets' as const,
            path: '/habits?view=table',
            label: sheet.title + ' check-in table',
          },
        ]
      : []),
    ...(sheet?.habits ?? []).map((habit): PlanningTitle => ({
      group: 'Habits',
      icon: 'sheets',
      path: '/habits/' + habit.habitId,
      label: habit.title,
    })),
  ].sort((a, b) => a.label.localeCompare(b.label));
}

export function planningMatches(entries: PlanningTitle[], query: string) {
  const term = query.trim().normalize('NFKC').toLocaleLowerCase();
  return term
    ? entries.filter((item) =>
        item.label.normalize('NFKC').toLocaleLowerCase().includes(term),
      )
    : [];
}
