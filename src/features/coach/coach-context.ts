import type { ContextCategory } from '../../db/models';
import type { CoachRequest } from './coach-provider';
import { coachRules } from './coach-policy';

export const contextCategories: Record<ContextCategory, string> = {
  goals: 'Goals and progress',
  streaks: 'Habits and streaks',
  notes: 'Selected note excerpts',
  history: 'Recent chat history',
};

export interface ContextItem {
  id: string;
  category: ContextCategory;
  text: string;
}

const categoryOrder: ContextCategory[] = [
  'goals',
  'streaks',
  'history',
  'notes',
];
const size = (text: string) => new TextEncoder().encode(text).length;
export const coachInputBudget = 12_000;
export const coachMessageLimit = 4_000;

export function buildCoachContext({
  model,
  message,
  allowed,
  items,
  excluded = [],
  budget = coachInputBudget,
}: {
  model: string;
  message: string;
  allowed: readonly ContextCategory[];
  items: readonly ContextItem[];
  excluded?: readonly string[];
  budget?: number;
}) {
  const request: CoachRequest = {
    model,
    stream: true,
    messages: [
      { role: 'system', content: coachRules },
      { role: 'user', content: message },
    ],
  };
  const included: ContextItem[] = [];
  const eligible = items.filter(
    ({ id, category, text }) =>
      text.trim() && allowed.includes(category) && !excluded.includes(id),
  );
  eligible.sort(
    (a, b) =>
      categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category),
  );
  if (
    !message.trim() ||
    size(message) > coachMessageLimit ||
    size(JSON.stringify(request)) > budget
  )
    return { tooLong: true as const };
  for (const item of eligible) {
    const context = [...included, item]
      .map(({ category, text }) => contextCategories[category] + '\n' + text)
      .join('\n\n');
    const messages: CoachRequest['messages'] = [
      request.messages[0],
      {
        role: 'user',
        content: 'Approved workspace information for this reply:\n\n' + context,
      },
      { role: 'user', content: message },
    ];
    if (size(JSON.stringify({ ...request, messages })) <= budget) {
      included.push(item);
      request.messages = messages;
    }
  }
  return {
    tooLong: false as const,
    request,
    included,
    trimmed: eligible.length - included.length,
  };
}
