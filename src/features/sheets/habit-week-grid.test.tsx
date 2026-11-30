import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import type { Habit } from '../../db/models';
import type { LocalDate } from '../../shared/lib/local-date';
import { HabitWeekGrid } from './habit-week-grid';
import type { HabitTableRow } from './habit-table-data';

const monday = '2026-11-23';
const days: LocalDate[] = [
  monday,
  '2026-11-24',
  '2026-11-25',
  '2026-11-26',
  '2026-11-27',
  '2026-11-28',
  '2026-11-29',
];
const today = days[3];
const row = (title: string): HabitTableRow => {
  const habit: Habit = {
    habitId: title,
    title,
    startOn: monday,
    createdOn: monday,
    status: 'active',
    revision: 0,
    links: [],
    schedules: [{ effectiveOn: monday, rule: { kind: 'daily' } }],
  };
  return { habit, logs: [], byDate: new Map() };
};

it('focuses an indexed grid cell, extends a range by keyboard, and edits only available dates', async () => {
  const user = userEvent.setup();
  const apply = vi.fn();
  const edit = vi.fn();
  render(
    <MemoryRouter>
      <HabitWeekGrid
        rows={[row('Read')]}
        days={days}
        today={today}
        frozenHeader
        canRedo={false}
        canUndo={false}
        busy={false}
        apply={apply}
        edit={edit}
        replay={vi.fn()}
        fail={vi.fn()}
        find={vi.fn()}
      />
    </MemoryRouter>,
  );
  const grid = screen.getByRole('grid', { name: 'Weekly habit check-ins' });
  expect(grid).toHaveAttribute('aria-rowcount', '2');
  expect(grid).toHaveAttribute('aria-colcount', '9');
  grid.focus();
  await user.keyboard('{Home}{Shift>}{ArrowRight}{ArrowRight}{/Shift}');
  const first = screen.getByRole('gridcell', {
    name: 'Read · Monday, November 23 · Open',
  });
  const third = screen.getByRole('gridcell', {
    name: 'Read · Wednesday, November 25 · Open',
  });
  expect(first).toHaveAttribute('aria-selected', 'true');
  expect(third).toHaveAttribute('aria-selected', 'true');
  expect(grid).toHaveAttribute('aria-activedescendant', third.id);
  expect(
    screen.getByRole('gridcell', {
      name: 'Read · Sunday, November 29 · Future',
    }),
  ).toHaveAttribute('aria-readonly', 'true');
  await user.keyboard('{F2}');
  expect(edit).toHaveBeenCalledWith(
    expect.objectContaining({ habitId: 'Read', date: days[2] }),
  );
  await user.click(screen.getByRole('button', { name: 'Skip selected' }));
  expect(apply.mock.lastCall?.[0]).toEqual(
    days.slice(0, 3).map((localDate) => ({
      habitId: 'Read',
      localDate,
      state: 'skipped',
      expected: null,
      note: undefined,
    })),
  );
});
