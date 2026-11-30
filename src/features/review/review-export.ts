import type {
  DocumentNode,
  ReviewLookBack,
  WeeklyReview,
} from '../../db/models';
import { reviewAnswerFields, weekLabel } from './review-domain';

type Snapshot = NonNullable<WeeklyReview['snapshot']>;

export const reviewMetrics = (data: ReviewLookBack) => [
  {
    label: 'Goals moved forward',
    value: data.goalsProgressed,
    detail:
      'Goals with recorded progress, a checked milestone, or completion this week.',
  },
  {
    label: 'Goals completed',
    value: data.goalsCompleted,
    detail: 'Goals marked complete during this week.',
  },
  {
    label: 'Goals in view',
    value: data.goalsInView,
    detail:
      'Goals due, progressed, or linked to notes or completed check-ins this week.',
  },
  {
    label: 'Milestones checked',
    value: data.milestones,
    detail: 'Milestone check-offs recorded in the weekly goal history.',
  },
  {
    label: 'Habit check-ins',
    value: data.habitsScheduled
      ? `${data.habitsCompleted} of ${data.habitsScheduled} (${Math.round((100 * data.habitsCompleted) / data.habitsScheduled)}%)`
      : '',
    detail:
      'Completed check-ins out of eligible targets. Daily skips are excluded.',
  },
  {
    label: 'Current daily streak',
    value: data.longestCurrentStreak.days,
    detail:
      'Longest current scheduled-day streak through the end of this look-back.',
  },
  {
    label: 'Current weekly streak',
    value: data.longestCurrentStreak.weeks,
    detail:
      'Longest current streak of flexible weekly targets through this look-back.',
  },
  {
    label: 'Tasks completed',
    value: data.tasksCompleted,
    detail: 'Study tasks marked complete during this week.',
  },
  {
    label: 'Past calendar events',
    value: data.pastEvents,
    detail:
      'Events on days that have passed. The calendar has no attendance record.',
  },
  {
    label: 'Reading items touched',
    value: data.itemsTouched,
    detail: 'Items added or last opened during this week.',
  },
  {
    label: 'Reading items finished',
    value: data.itemsFinished,
    detail: 'Items marked finished during this week.',
  },
  {
    label: 'Notes created',
    value: data.notesCreated,
    detail:
      'Notes created during this week, excluding notes saved from a review.',
  },
  {
    label: 'Notes updated',
    value: data.notesEdited,
    detail: 'Notes last edited or organized during this week.',
  },
  {
    label: 'Goal-linked notes',
    value: data.linkedNotes,
    detail: 'Notes created during this week with a goal link.',
  },
];

function reviewSections(review: WeeklyReview, snapshot: Snapshot) {
  const metrics = reviewMetrics(snapshot.lookBack)
    .filter(({ value }) => value)
    .map(({ label, value }) => label + ' · ' + value);
  return [
    {
      title: 'Look back',
      lines: metrics.length ? metrics : ['A quiet week. That’s fine.'],
    },
    {
      title: 'Reflections',
      lines: (
        Object.keys(reviewAnswerFields) as (keyof typeof reviewAnswerFields)[]
      )
        .filter((field) => review[field].trim())
        .flatMap((field) => [
          reviewAnswerFields[field],
          ...review[field].split(/\r?\n/),
        ]),
    },
    { title: 'Energy', lines: review.energy ? [review.energy + ' of 5'] : [] },
    {
      title: 'Focus goals',
      lines: snapshot.focusGoals.map(({ title }) => title),
    },
  ].filter(({ lines }) => lines.length);
}

export function reviewDocument(
  review: WeeklyReview,
  snapshot: Snapshot,
): DocumentNode {
  const text = (value: string) =>
    value ? [{ type: 'text', text: value }] : [];
  return {
    type: 'doc',
    content: reviewSections(review, snapshot).flatMap(({ title, lines }) => [
      { type: 'heading', attrs: { level: 2 }, content: text(title) },
      ...lines.map((line) => ({ type: 'paragraph', content: text(line) })),
    ]),
  };
}

export function reviewMarkdown(review: WeeklyReview, snapshot: Snapshot) {
  const escape = (value: string) =>
    value
      .replaceAll(/[\\`*_{}[\]()#+!|>~-]/g, '\\$&')
      .replace(/^(\s*\d+)\.(?=\s|$)/, '$1\\.')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;');
  const sections = reviewSections(review, snapshot).flatMap(
    ({ title, lines }) => [
      '## ' + title,
      '',
      lines.map(escape).join('\n\n'),
      '',
    ],
  );
  return [
    '# Weekly Review · ' + weekLabel(review.weekStart),
    '',
    ...sections,
  ].join('\n');
}
