import type { CellKind } from '../../db/models';
import { columnLetter, pasteRows } from './sheet-domain';
import { blankSheet } from './sheet-repository';

type Template = {
  title: string;
  columns: [string, CellKind][];
  rows: string[][];
};
export const templates: Template[] = [
  {
    title: 'Study planner',
    columns: [
      ['Topic', 'text'],
      ['Study date', 'date'],
      ['Minutes', 'number'],
      ['Done', 'checkbox'],
    ],
    rows: [
      ['Sample: Fractions', '2026-12-07', '25', 'false'],
      ['Sample: Scientific notation', '2026-12-08', '30', 'true'],
      ['Completed sessions', '', '=COUNTIF(D1:D2,TRUE)', ''],
    ],
  },
  {
    title: 'Reading log',
    columns: [
      ['Title', 'text'],
      ['Pages read', 'number'],
      ['Date', 'date'],
      ['Reflection', 'text'],
      ['Finished', 'checkbox'],
    ],
    rows: [
      [
        'Sample: A Field Guide to Clouds',
        '18',
        '2026-12-07',
        'Sketch the cloud types.',
        'true',
      ],
      ['Finished readings', '=COUNTIF(E1:E1,TRUE)', '', '', ''],
    ],
  },
  {
    title: 'Budget tracker',
    columns: [
      ['Example item', 'text'],
      ['Planned', 'number'],
      ['Actual', 'number'],
      ['Remaining', 'number'],
    ],
    rows: [
      ['Sample: Course materials', '40', '35', '=B1-C1'],
      ['Sample: Printing', '10', '8', '=B2-C2'],
      ['Sample totals', '=SUM(B1:B2)', '=SUM(C1:C2)', '=B3-C3'],
    ],
  },
  {
    title: 'Weekly tracker',
    columns: [
      ['Practice', 'text'],
      ['Monday', 'checkbox'],
      ['Tuesday', 'checkbox'],
      ['Wednesday', 'checkbox'],
      ['Thursday', 'checkbox'],
      ['Friday', 'checkbox'],
      ['Weekly total', 'number'],
    ],
    rows: [
      [
        'Sample: Review flashcards',
        'true',
        'false',
        'false',
        'false',
        'false',
        '=COUNTIF(B1:F1,TRUE)',
      ],
    ],
  },
];

export function makeSheet(
  workspaceId: string,
  title: string,
  data: string[][],
  headers: string[],
  kinds: CellKind[],
  literal = false,
) {
  const initial = blankSheet(
    workspaceId,
    title,
    Math.max(30, data.length),
    Math.max(1, kinds.length),
  );
  const columns = initial.sheet.columns.map((column, index) => ({
    ...column,
    header: headers[index]?.trim() || columnLetter(index),
    kind: kinds[index] ?? 'text',
  }));
  return pasteRows(
    { ...initial, sheet: { ...initial.sheet, columns } },
    { row: 0, column: 0 },
    data,
    literal,
  );
}

export function fromTemplate(workspaceId: string, template: Template) {
  return makeSheet(
    workspaceId,
    template.title,
    template.rows,
    template.columns.map(([header]) => header),
    template.columns.map(([, kind]) => kind),
  );
}
