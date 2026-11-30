import { expect, it } from 'vitest';
import type { HabitLog } from '../../db/models';
import {
  checkInReport,
  copyCheckIns,
  csvReport,
  habitTableCell,
  markdownReport,
  pasteCheckIns,
  selectedCells,
} from './habit-table-data';
import type { HabitTableRow } from './habit-table-data';

const days = ['2026-11-23', '2026-11-24', '2026-11-25'] as const;
const today = days[1];
const firstLog: HabitLog = {
  workspaceId: 'sample',
  sheetId: 'habits',
  habitId: 'practice',
  localDate: days[0],
  checkedAt: '2026-11-23T15:00:00Z',
  state: 'completed',
  note: 'Leave this note attached',
};
const row: HabitTableRow = {
  habit: {
    habitId: 'practice',
    title: '=Example “á”',
    createdOn: days[0],
    startOn: days[0],
    status: 'active',
    links: [],
    revision: 0,
    schedules: [{ effectiveOn: days[0], rule: { kind: 'daily' } }],
  },
  logs: [firstLog],
  byDate: new Map([[firstLog.localDate, firstLog]]),
  goal: { id: 'goal', title: 'Read, then "summarize"\nthis' },
};

it('projects sparse cells without making a future or unscheduled day editable', () => {
  expect(habitTableCell(row, days[0], today)).toMatchObject({
    label: 'Completed',
    editable: true,
  });
  expect(habitTableCell(row, days[2], today)).toMatchObject({
    label: 'Future',
    editable: false,
  });
  const onlyMonday: HabitTableRow = {
    ...row,
    habit: {
      ...row.habit,
      schedules: [
        { effectiveOn: days[0], rule: { kind: 'weekdays', days: [1] } },
      ],
    },
  };
  expect(habitTableCell(onlyMonday, days[1], today)).toMatchObject({
    label: 'Not scheduled',
    editable: false,
  });
});

it('copies selection order and parses a plain-text paste without losing notes or expected versions', () => {
  const selected = selectedCells([row], [...days], today, {
    anchor: { row: 0, column: 1 },
    active: { row: 0, column: 0 },
  });
  expect(copyCheckIns(selected)).toBe('Completed\t');
  expect(
    pasteCheckIns('Skipped\t"TRUE"\r\n', [row], [...days], today, {
      row: 0,
      column: 0,
    }),
  ).toEqual([
    {
      habitId: 'practice',
      localDate: days[0],
      state: 'skipped',
      note: firstLog.note,
      expected: firstLog,
    },
    {
      habitId: 'practice',
      localDate: days[1],
      state: 'completed',
      note: undefined,
      expected: null,
    },
  ]);
});

it('rejects out-of-bounds or non-check-in paste and refuses writes on a future day', () => {
  const origin = { row: 0, column: 0 };
  expect(() =>
    pasteCheckIns('Completed\nOpen', [row], [...days], today, origin),
  ).toThrow('past the last habit');
  expect(() =>
    pasteCheckIns(
      'Completed\tCompleted\tCompleted',
      [row],
      [...days],
      today,
      origin,
    ),
  ).toThrow('future or unscheduled');
  for (const input of ['=SUM(A1)', '<b>Completed</b>', '+1', '@name', '💡']) {
    expect(() => pasteCheckIns(input, [row], [...days], today, origin)).toThrow(
      'Paste check-ins',
    );
  }
});

it('exports escaped Unicode, CSV controls, and a readable Markdown report', () => {
  const report = checkInReport([row], [...days], today);
  const csv = csvReport(report, { safe: true, bom: true });
  expect(csv).toBe(
    '\uFEFF"Habit","Linked goal","2026-11-23","2026-11-24","2026-11-25"\r\n' +
      '"\'=Example “á”","Read, then ""summarize""\nthis","Completed","Open","Future"\r\n',
  );
  expect(
    csvReport([[' +3', '-2', '@sheet', '\t=3']], { safe: true, bom: false }),
  ).toBe('"\' +3","\'-2","\'@sheet","\'\t=3"\r\n');
  expect(csvReport([['=1']], { safe: false, bom: false })).toBe('"=1"\r\n');
  expect(markdownReport([['Title'], ['A|B\n<em>']])).toBe(
    '| Title |\n| --- |\n| A\\|B \\<em\\> |\n',
  );
});
