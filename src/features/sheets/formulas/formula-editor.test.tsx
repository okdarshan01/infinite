import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { blankSheet, sheetRepository } from '../sheet-repository';
import { SheetGrid } from '../sheet-grid';
import type { Selection } from '../sheet-domain';
import { pasteRows } from '../sheet-domain';
import { useSheetSession } from '../use-sheet-session';
import { FormulaBar } from './formula-bar';
import { matchingPair, useFormulaEditor } from './use-formula-editor';
import { error } from './syntax';

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function fixture() {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const doc = pasteRows(
    blankSheet('synthetic', 'Formula test', 3, 2),
    { row: 0, column: 0 },
    [
      ['6', '=1/0'],
      ['8', ''],
    ],
  );
  vi.spyOn(sheetRepository, 'save').mockImplementation(
    async (before, after) => ({
      ...after,
      sheet: { ...after.sheet, revision: before.sheet.revision + 1 },
    }),
  );
  function Editor() {
    const session = useSheetSession(doc);
    const grid = useRef<HTMLDivElement>(null);
    const editor = useFormulaEditor(session);
    const [selection, select] = useState<Selection>({
      anchor: { row: 0, column: 1 },
      active: { row: 0, column: 1 },
    });
    return (
      <>
        <FormulaBar
          session={session}
          point={selection.active}
          editor={editor}
          value={
            selection.active.column === 1 && selection.active.row === 0
              ? error('#DIV/0!')
              : undefined
          }
          grid={grid}
          available
        />
        <SheetGrid
          session={session}
          selection={selection}
          select={select}
          visible={[0, 1, 2]}
          grid={grid}
          openFind={() => {}}
          editor={editor}
          values={new Map([[1, error('#DIV/0!')]])}
        />
      </>
    );
  }
  render(<Editor />);
}

it('shows raw input, announces a current error, and offers searchable help', async () => {
  fixture();
  const user = userEvent.setup();
  expect(screen.getByRole('textbox', { name: 'Formula bar' })).toHaveValue(
    '=1/0',
  );
  const grid = screen.getByRole('grid');
  expect(
    within(grid).getByRole('gridcell', { name: /^B1, #DIV\/0!, formula/ }),
  ).toHaveAttribute('title', 'Use a divisor other than zero.');
  expect(
    screen
      .getAllByRole('status')
      .some((status) =>
        status.textContent?.includes('Use a divisor other than zero.'),
      ),
  ).toBe(true);
  const help = screen.getByRole('button', { name: 'Formula help' });
  await user.click(help);
  const dialog = screen.getByRole('dialog', { name: 'Formula help' });
  await user.type(
    within(dialog).getByRole('searchbox', { name: 'Search functions' }),
    'averageif',
  );
  expect(
    within(dialog).getByText('=AVERAGEIF(A2:A8, "Books", B2:B8)'),
  ).toBeVisible();
  expect(within(dialog).queryByText('SUM(number, …)')).not.toBeInTheDocument();
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(help).toHaveFocus();
});

it('completes a function by keyboard, highlights a clicked range, and announces syntax errors', async () => {
  fixture();
  const user = userEvent.setup();
  const bar = screen.getByRole('textbox', { name: 'Formula bar' });
  await user.clear(bar);
  await user.type(bar, '=SU');
  expect(
    screen.getByRole('listbox', { name: 'Formula suggestions' }),
  ).toBeVisible();
  await user.keyboard('{ArrowDown}{ArrowUp}{Enter}');
  expect(bar).toHaveValue('=SUM(');
  const a1 = screen.getByRole('gridcell', { name: /^A1,/ });
  await user.click(a1);
  await user.keyboard('{Shift>}');
  await user.click(screen.getByRole('gridcell', { name: /^A2,/ }));
  await user.keyboard('{/Shift}');
  expect(bar).toHaveValue('=SUM(A1:A2');
  expect(a1).toHaveAttribute('data-referenced', 'true');
  expect(
    screen.getByText(/Add the matching closing parenthesis|Close the function/),
  ).toBeVisible();
  expect(matchingPair('=CONCAT("(")', 12)).toEqual([7, 11]);
  await user.keyboard('{End})');
  expect(screen.getByText('Matching parentheses')).toBeVisible();
});
