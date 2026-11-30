import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../../app/settings-context';
import type { Goal, WeeklyReview } from '../../db/models';
import { localToday, weekday } from '../../shared/lib/local-date';
import { weeklyLookBack } from '../planning/progress-summary';
import { ReviewActivity, ReviewTrends } from './review-activity';
import { reviewAnswers, reviewWeek } from './review-domain';
import { FocusGoalPicker, ReflectStep } from './review-editor';
import { ReviewReminderCard } from './review-reminder';
import { reviewRepository } from './review-repository';
import { ReviewHistory } from './review-screen';
import { useReviewAutosave } from './use-review-autosave';

const week = '2026-11-23';
const editable = {
  workspaceId: 'example',
  revision: 0,
  createdAt: '2026-11-23T00:00:00Z',
  updatedAt: '2026-11-23T00:00:00Z',
};
const review: WeeklyReview = {
  ...editable,
  ...reviewAnswers(),
  reviewId: 'example',
  weekStart: week,
  status: 'draft',
};

afterEach(() => vi.restoreAllMocks());

describe('review steps and history', () => {
  it('shows a gentle sparse week with text for each day', () => {
    render(
      <ReviewActivity
        data={weeklyLookBack(
          {
            goals: [],
            habits: [],
            logs: [],
            entries: [],
            notes: [],
            reading: [],
          },
          week,
          '2026-11-26',
          'UTC',
          '2026-11-25T12:00:00Z',
        )}
      />,
    );
    expect(screen.getByText(/A quiet week/)).toBeVisible();
    expect(screen.getByText(/A partial first week/)).toBeVisible();
    expect(
      within(
        screen.getByRole('list', { name: 'Activity by day' }),
      ).getAllByRole('listitem'),
    ).toHaveLength(7);
    expect(screen.queryByText('Goals completed')).not.toBeInTheDocument();
  });

  it('keeps reflection and energy answers optional', async () => {
    const change = vi.fn();
    render(<ReflectStep draft={reviewAnswers()} change={change} />);
    const field = screen.getByRole('textbox', { name: 'What went well?' });
    expect(field).not.toBeRequired();
    fireEvent.change(field, { target: { value: 'A small win' } });
    expect(change).toHaveBeenCalledWith({ wins: 'A small win' });
    await userEvent.setup().click(screen.getByRole('radio', { name: '4' }));
    expect(change).toHaveBeenCalledWith({ energy: 4 });
  });

  it('offers searchable active goals and allows the existing three choices to be changed', async () => {
    const goals: Goal[] = ['A', 'B', 'C', 'D'].map((letter) => ({
      ...editable,
      goalId: letter,
      title: 'Goal ' + letter,
      dueDate: week,
      status: 'open',
    }));
    const change = vi.fn();
    const user = userEvent.setup();
    render(
      <FocusGoalPicker goals={goals} value={['A', 'B', 'C']} change={change} />,
    );
    expect(screen.getByRole('checkbox', { name: 'Goal D' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Goal A' }));
    expect(change).toHaveBeenCalledWith(['B', 'C']);
    await user.type(
      screen.getByRole('searchbox', { name: 'Find active goals' }),
      'D',
    );
    expect(
      screen.queryByRole('checkbox', { name: 'Goal A' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Goal D' }),
    ).toBeInTheDocument();
  });

  it('shows the first line of a reflection in history and a textual trends alternative', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ReviewHistory
          rows={[{ ...review, wins: 'A small win\nExtra detail', energy: 3 }]}
          goals={[]}
        />
        <ReviewTrends values={[{ week, habits: 50, goals: 1 }]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /Nov 23/ })).toHaveAttribute(
      'href',
      '/review/' + week,
    );
    expect(screen.getByText('A small win')).toBeVisible();
    expect(screen.queryByText('Extra detail')).not.toBeInTheDocument();
    expect(screen.getByText('Energy · 3 of 5')).toBeVisible();
    await user.click(screen.getByText('View the eight-week data table'));
    const table = screen.getByRole('table', {
      name: 'Habit completion and goals moved forward by week',
    });
    expect(within(table).getByRole('cell', { name: '50%' })).toBeVisible();
    expect(screen.getByText(/Most recent week. 50%/)).toBeInTheDocument();
  });
});

describe('device-local save and reminder', () => {
  it('keeps typed text through a quota error and clears it only after a successful save operation', async () => {
    vi.spyOn(reviewRepository, 'stage').mockResolvedValue(undefined);
    const update = vi
      .spyOn(reviewRepository, 'update')
      .mockRejectedValueOnce(
        new DOMException('synthetic', 'QuotaExceededError'),
      )
      .mockImplementation(async (current, answers) => ({
        ...current,
        ...answers,
        revision: current.revision + 1,
      }));
    const onSaved = vi.fn();
    const { result } = renderHook(() =>
      useReviewAutosave(review, undefined, onSaved),
    );
    act(() => result.current.change({ wins: 'A paragraph to preserve' }));
    expect(result.current.status).toBe('saving');
    await act(async () => {
      await result.current.flush();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toMatch(/storage is full/);
    expect(result.current.draft.wins).toBe('A paragraph to preserve');
    await act(async () => {
      await result.current.flush();
    });
    expect(result.current.status).toBe('saved');
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ wins: 'A paragraph to preserve' }),
    );
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('shows a scheduled reminder and can turn it off', async () => {
    render(
      <MemoryRouter>
        <SettingsProvider>
          <ReviewReminderCard location="review" />
        </SettingsProvider>
      </MemoryRouter>,
    );
    await waitFor(async () => {
      await reviewRepository.setReminder({
        day: weekday(localToday()),
        enabled: true,
        snooze: undefined,
      });
    });
    expect(
      await screen.findByRole('region', { name: 'Weekly Review reminder' }),
    ).toBeVisible();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Don’t remind me' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: 'Weekly Review reminder' }),
      ).not.toBeInTheDocument(),
    );
    expect(reviewWeek(localToday())).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
