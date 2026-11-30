import type {
  ReviewAnswers,
  ReviewFocusGoal,
  ReviewReminder,
} from '../../db/models';
import {
  addDays,
  formatLocalDate,
  startOfWeek,
  weekday,
} from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';

export const reviewAnswerFields = {
  wins: 'What went well?',
  challenges: 'What was challenging?',
  learned: 'What did you learn?',
  intention: 'One intention for next week',
} as const;

export const reflectionLimit = 2000;
export const reviewFocusLimit = 3;
export const defaultReviewReminder: ReviewReminder = { enabled: true, day: 0 };
export const reviewWeek = (date: LocalDate) => startOfWeek(date, 1);
export const reviewPath = (week: LocalDate) => '/review/' + week;

export function weekLabel(week: LocalDate) {
  const first = formatLocalDate(week, { month: 'short', day: 'numeric' });
  const last = formatLocalDate(addDays(week, 6), { dateStyle: 'medium' });
  return first + ' – ' + last;
}

export function reviewAnswers(input?: ReviewAnswers): ReviewAnswers {
  const text = (value = '') => value.slice(0, reflectionLimit);
  return {
    wins: text(input?.wins),
    challenges: text(input?.challenges),
    learned: text(input?.learned),
    intention: text(input?.intention),
    energy: input?.energy,
    focusGoalIds: [...new Set(input?.focusGoalIds)].slice(0, reviewFocusLimit),
  };
}

export function reviewReminderTarget(
  today: LocalDate,
  preference = defaultReviewReminder,
) {
  if (!preference.enabled) return undefined;
  if (preference.snooze?.on === today) return preference.snooze.weekStart;
  if (preference.snooze && preference.snooze.on > today) return undefined;
  return weekday(today) === preference.day ? reviewWeek(today) : undefined;
}

export function focusLabels(
  ids: readonly string[],
  goals: readonly ReviewFocusGoal[],
) {
  const labels = new Map(goals.map(({ goalId, title }) => [goalId, title]));
  return ids.map((goalId) => ({
    goalId,
    title: labels.get(goalId) ?? 'Removed goal',
  }));
}

export const weeklyCoachPrompt = (week: LocalDate) =>
  'Help me reflect on my learning during ' +
  weekLabel(week) +
  '. Ask me one question to help me choose a manageable next step.';
