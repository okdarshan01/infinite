import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import type { CalendarItem, GoalMilestone, Habit } from '../../db/models';
import { ToastProvider } from '../../shared/ui/toast';
import { startOfWeek } from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { GoalForm } from '../goals/goal-form';
import { MilestoneChecklist } from '../goals/goals-screen';
import { HabitForm } from '../sheets/habit-form';
import { HabitTodayList } from '../sheets/habits-screen';
import { WeekStrip } from '../calendar/week-strip';
import { TimedEntries } from '../calendar/calendar-screen';
import {
  PlanningError,
  validateGoalDates,
  validateSchedule,
} from './planning-domain';

const metadata = {
  workspaceId: 'sample',
  createdAt: '',
  updatedAt: '',
  revision: 0,
};

it('retains goal form input after a rejected date range and submits a corrected one', async () => {
  const user = userEvent.setup();
  const close = vi.fn();
  const save = vi.fn(
    async (
      draft: Parameters<React.ComponentProps<typeof GoalForm>['save']>[0],
    ) => {
      const issue = validateGoalDates(draft.dueDate, draft.startOn);
      if (issue) throw new PlanningError(issue);
    },
  );
  render(
    <GoalForm today="2026-11-29" parents={[]} close={close} save={save} />,
  );
  await user.type(screen.getByLabelText('Goal title'), 'Read one chapter');
  fireEvent.change(screen.getByLabelText('Start date'), {
    target: { value: '2026-11-30' },
  });
  await user.click(screen.getByRole('button', { name: 'Create goal' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('on or after');
  expect(screen.getByLabelText('Goal title')).toHaveValue('Read one chapter');
  fireEvent.change(screen.getByLabelText('Target date'), {
    target: { value: '2026-12-01' },
  });
  await user.click(screen.getByRole('button', { name: 'Create goal' }));
  expect(close).toHaveBeenCalledOnce();
  expect(save.mock.lastCall?.[0]).toMatchObject({
    dueDate: '2026-12-01',
    progressMode: 'milestones',
  });
});

it('requires a selected weekday in the habit form and keeps its typed title', async () => {
  const user = userEvent.setup();
  const save = vi.fn(
    async (
      draft: Parameters<React.ComponentProps<typeof HabitForm>['save']>[0],
    ) => {
      const issue = validateSchedule(draft.rule);
      if (issue) throw new PlanningError(issue);
    },
  );
  render(
    <HabitForm today="2026-11-29" goals={[]} close={vi.fn()} save={save} />,
  );
  await user.type(screen.getByLabelText('Habit title'), 'Draft an outline');
  await user.selectOptions(screen.getByLabelText('Schedule'), 'weekdays');
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
    await user.click(screen.getByRole('checkbox', { name: day }));
  }
  await user.click(screen.getByRole('button', { name: 'Create habit' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'at least one weekday',
  );
  await user.click(screen.getByRole('checkbox', { name: 'Sunday' }));
  await user.click(screen.getByRole('button', { name: 'Create habit' }));
  expect(save.mock.lastCall?.[0]).toMatchObject({
    title: 'Draft an outline',
    rule: { kind: 'weekdays', days: [0] },
  });
});

it('provides named keyboard-operable milestone controls and bounds reorder actions', async () => {
  const user = userEvent.setup();
  const items: GoalMilestone[] = ['Read', 'Outline'].map((title, position) => ({
    ...metadata,
    goalId: 'guide',
    milestoneId: title,
    title,
    position,
    completed: false,
  }));
  const toggle = vi.fn();
  const move = vi.fn();
  const add = vi.fn(async () => true);
  render(
    <MilestoneChecklist
      items={items}
      busy={false}
      add={add}
      toggle={toggle}
      move={move}
      remove={vi.fn()}
    />,
  );
  expect(screen.getByRole('button', { name: 'Move Read up' })).toBeDisabled();
  const up = screen.getByRole('button', { name: 'Move Outline up' });
  up.focus();
  await user.keyboard('{Enter}');
  expect(move).toHaveBeenCalledWith('Outline', -1);
  await user.click(screen.getByRole('checkbox', { name: 'Read' }));
  expect(toggle).toHaveBeenCalledWith('Read');
  await user.type(screen.getByLabelText('Milestone title'), 'Review{Enter}');
  expect(add).toHaveBeenCalledWith('Review');
});

it('shows today’s active scheduled habits and exposes a named stats view', () => {
  const base: Habit = {
    habitId: 'use',
    title: 'Daily practice',
    createdOn: '2026-11-01',
    startOn: '2026-11-01',
    status: 'active',
    links: [],
    revision: 0,
    schedules: [{ effectiveOn: '2026-11-01', rule: { kind: 'daily' } }],
  };
  render(
    <MemoryRouter>
      <ToastProvider>
        <HabitTodayList
          habits={[
            base,
            {
              ...base,
              habitId: 'later',
              title: 'Weekday practice',
              schedules: [
                {
                  effectiveOn: '2026-11-01',
                  rule: { kind: 'weekdays', days: [1] },
                },
              ],
            },
            {
              ...base,
              habitId: 'old',
              title: 'Archived practice',
              status: 'archived',
            },
          ]}
          logs={[]}
          today="2026-11-29"
          workspaceId="sample"
        />
      </ToastProvider>
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: 'Daily practice' })).toBeVisible();
  expect(screen.queryByText('Weekday practice')).not.toBeInTheDocument();
  expect(screen.queryByText('Archived practice')).not.toBeInTheDocument();
  expect(screen.getByText('Current streak')).toBeVisible();
});

it('moves keyboard focus over the week boundary on the same calendar control', async () => {
  const user = userEvent.setup();
  function Calendar() {
    const [date, setDate] = useState<LocalDate>('2026-11-29');
    return (
      <WeekStrip
        start={startOfWeek(date)}
        selected={date}
        today="2026-11-29"
        counts={new Map()}
        choose={setDate}
      />
    );
  }
  render(<Calendar />);
  const strip = screen.getByRole('group', { name: 'Days of the week' });
  expect(within(strip).getAllByRole('button')).toHaveLength(7);
  within(strip)
    .getByRole('button', { name: /Sun\s?29/ })
    .focus();
  await user.keyboard('{ArrowRight}');
  const monday = within(strip).getByRole('button', { name: /Mon\s?30/ });
  expect(monday).toHaveFocus();
  expect(monday).toHaveAttribute('aria-pressed', 'true');
});

it('places overlapping entries in independent columns and keeps agenda order', () => {
  const item: CalendarItem = {
    ...metadata,
    calendarItemId: 'first',
    title: 'Reading',
    localDate: '2026-11-29',
    kind: 'event',
    completed: false,
    startTime: '08:00',
    endTime: '09:00',
    links: [],
  };
  const items = [
    item,
    {
      ...item,
      calendarItemId: 'later',
      title: 'Summary',
      startTime: '08:15',
      endTime: '08:30',
    },
  ];
  const edit = vi.fn();
  const toggle = vi.fn();
  const { rerender } = render(
    <TimedEntries items={items} edit={edit} toggle={toggle} agenda={false} />,
  );
  expect(
    within(screen.getByRole('list', { name: 'Schedule column 1' })).getByRole(
      'button',
      { name: 'Edit Reading' },
    ),
  ).toBeVisible();
  expect(
    within(screen.getByRole('list', { name: 'Schedule column 2' })).getByRole(
      'button',
      { name: 'Edit Summary' },
    ),
  ).toBeVisible();
  rerender(<TimedEntries items={items} edit={edit} toggle={toggle} agenda />);
  expect(
    screen.getAllByRole('button').map((button) => button.textContent),
  ).toEqual(['Reading', 'Summary']);
});
