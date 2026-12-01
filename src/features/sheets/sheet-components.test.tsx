import { useFormulaEditor } from './formulas/use-formula-editor';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { SheetGrid } from './sheet-grid';
import { SheetListContent, TemplateChoices } from './sheet-list';
import { ImportSheet } from './sheet-transfer';
import { SheetTools } from './sheet-tools';
import { blankSheet } from './sheet-repository';
import type { Selection } from './sheet-domain';
import { useSheetSession } from './use-sheet-session';

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('offers all four synthetic templates, title search, and archive and list views', async () => {
  const user = userEvent.setup();
  const choose = vi.fn();
  render(<TemplateChoices choose={choose} busy={false} />);
  for (const name of [
    'Blank sheet',
    'Study planner',
    'Reading log',
    'Budget tracker',
    'Weekly tracker',
  ])
    expect(screen.getByRole('button', { name })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Study planner' }));
  expect(choose).toHaveBeenCalledWith(
    'Study planner',
    expect.objectContaining({ rows: expect.any(Array) }),
  );

  const active = {
    ...blankSheet('components', 'Library notes').sheet,
    sheetId: 'active',
  };
  const archived = {
    ...active,
    title: 'Archive sample',
    sheetId: 'archive',
    archived: true,
  };
  render(
    <MemoryRouter>
      <SheetListContent
        sheets={[active, archived]}
        openCreate={() => {}}
        openImport={() => {}}
        change={() => {}}
      />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: active.title })).toBeVisible();
  await user.type(
    screen.getByRole('searchbox', { name: 'Search sheet titles' }),
    'no results',
  );
  expect(
    screen.getByRole('heading', { name: 'No matching sheets' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear search' }));
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Location' }),
    'archive',
  );
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Display' }),
    'list',
  );
  expect(screen.getByRole('link', { name: archived.title })).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Unarchive Archive sample' }),
  ).toBeEnabled();
});

it('selects a range with the keyboard and applies reversible formatting', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const user = userEvent.setup();
  const original = blankSheet('components', 'Ink sample', 6, 3);
  function Editor() {
    const session = useSheetSession(original);
    const editor = useFormulaEditor(session);
    const grid = useRef<HTMLDivElement>(null);
    const [selection, select] = useState<Selection>({
      anchor: { row: 0, column: 0 },
      active: { row: 0, column: 0 },
    });
    const visible = [0, 1, 2, 3, 4, 5];
    return (
      <>
        <SheetTools
          session={session}
          selection={selection}
          visible={visible}
          filter={undefined}
          onFilter={() => {}}
          grid={grid}
        />
        <SheetGrid
          session={session}
          selection={selection}
          select={select}
          visible={visible}
          grid={grid}
          openFind={() => {}}
          editor={editor}
        />
      </>
    );
  }
  render(<Editor />);
  const grid = screen.getByRole('grid');
  const first = within(grid).getByRole('gridcell', { name: /^A1,/ });
  const second = within(grid).getByRole('gridcell', { name: /^B1,/ });
  await user.click(first);
  await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
  expect(first).toHaveAttribute('aria-selected', 'true');
  expect(second).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('button', { name: 'Format' }));
  await user.click(screen.getByRole('button', { name: 'Bold selection' }));
  expect(first).toHaveAttribute('data-bold', 'true');
  expect(second).toHaveAttribute('data-bold', 'true');
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(first).not.toHaveAttribute('data-bold');
  await user.click(screen.getByRole('button', { name: 'Redo' }));
  expect(second).toHaveAttribute('data-bold', 'true');
});

it('previews a CSV, changes the header and overrides a detected type', async () => {
  vi.stubGlobal(
    'Worker',
    class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      terminate() {}
      postMessage() {
        this.onmessage?.(
          new MessageEvent('message', {
            data: {
              rows: [
                ['Topic', 'Minutes'],
                ['Synthetic', '15'],
              ],
              delimiter: ',',
              withHeader: ['text', 'number'],
              withoutHeader: ['text', 'text'],
            },
          }),
        );
      }
    },
  );
  const save = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<ImportSheet workspaceId="components" close={() => {}} save={save} />);
  fireEvent.change(screen.getByLabelText('CSV file'), {
    target: { files: [new File(['Sample'], 'sample.csv')] },
  });
  expect(screen.getByRole('table')).toBeVisible();
  const type = screen.getByRole('combobox', { name: 'Type for column B' });
  expect(type).toHaveValue('number');
  await user.click(
    screen.getByRole('checkbox', { name: 'First row contains column names' }),
  );
  expect(type).toHaveValue('text');
  await user.selectOptions(type, 'currency');
  await user.click(screen.getByRole('button', { name: 'Import sheet' }));
  expect(save).toHaveBeenCalledWith(
    'sample',
    expect.objectContaining({
      sheet: expect.objectContaining({
        columns: expect.arrayContaining([
          expect.objectContaining({ header: 'B', kind: 'currency' }),
        ]),
      }),
    }),
  );
});
