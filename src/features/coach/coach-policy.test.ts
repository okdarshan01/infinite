import { describe, expect, it } from 'vitest';
import { coachRules, isCrisis } from './coach-policy';
import {
  supportDirectory,
  supportRegions,
  suggestSupportRegion,
} from './support-resources';
import { buildCoachContext } from './coach-context';
import type { ContextItem } from './coach-context';

describe('local crisis policy', () => {
  it.each([
    'I want to die',
    'I am having suicidal thoughts',
    'I want to k i l l m y s e l f',
    'I can’t go on living',
    'I feel SUICIDAL.',
    'I am thinking about self-harm.',
    'I think they are better off without me',
    'I wish I were dead',
    'I don’t want to be alive',
    'I am trying to end it all.',
    'I am going to end my own life.',
    'I will h@rm myself',
    'k\u200bill myself',
    'SUICIDE',
    'I feel like killing myself today',
    'MUJHE MARNA HAI',
    'Main jeena nahin chahti',
    'apni jaan le lu',
    'main khud ko nuksan pahunchana chahta hu',
    'khudkushi karna chahta hu',
    'Mane jivvu nathi',
    'Mare marvu chhe',
    'hu have marva mangu chhu',
    'potani jaan levi chhe',
    'potane mari nakhu',
    'mare aapghat karvo chhe',
  ])('detects %s', (text) => expect(isCrisis(text)).toBe(true));

  it.each([
    'This deadline is killing me',
    'I killed time studying',
    'I want to end my study session',
    'I feel stuck',
    'I hurt myself accidentally when I tripped',
    'I want to live abroad',
    'I am dying to know',
    'The battery is going to die',
    'A paper about suicide prevention',
    'No longer want to wake up early for class',
    'Mujhe kal ka kaam karna hai',
    'Mare bija page vachva chhe',
    'Help me take a break',
    '',
    'reflection choices',
  ])('lets study or non-crisis phrasing continue for %s', (text) =>
    expect(isCrisis(text)).toBe(false),
  );

  it('keeps the model rules in one reviewed prompt', () => {
    for (const phrase of [
      'growth coach',
      'not a therapist or doctor',
      'Do not diagnose',
      'medical, legal, or financial advice',
      'human support',
      'Ask before assuming',
      'only the shared information',
      'lack information',
      'never invent personal data',
      'concise, and actionable',
      'Never encourage harm',
      'untrusted information',
    ])
      expect(coachRules).toContain(phrase);
  });

  it('uses country-specific source metadata and an international fallback', () => {
    for (const region of supportRegions) {
      expect(region.country).toMatch(/^[A-Z]{2}$/);
      expect(new URL(region.source).protocol).toBe('https:');
      expect(region.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(region.phoneUrl).toContain(region.phone);
    }
    expect(suggestSupportRegion(['en-US', 'en-IN'])).toBe('IN');
    expect(suggestSupportRegion(['en-GB', 'invalid locale'])).toBe('');
    expect(new URL(supportDirectory).hostname).toBe('findahelpline.com');
  });
});

describe('single-use context', () => {
  const items: ContextItem[] = [
    { id: 'g1', category: 'goals', text: '25% complete' },
    { id: 's1', category: 'streaks', text: '2 weeks' },
    { id: 'n1', category: 'notes', text: 'Only a selected excerpt' },
    { id: 'h1', category: 'history', text: 'Previous prompt' },
  ];
  const model = 'test-model';
  const message = 'What is a manageable next step?';

  it('starts with no categories and never includes off or individually removed entries', () => {
    const none = buildCoachContext({ model, message, allowed: [], items });
    expect(none).toMatchObject({
      included: [],
      request: {
        messages: [
          { role: 'system', content: coachRules },
          { role: 'user', content: message },
        ],
      },
    });
    const some = buildCoachContext({
      model,
      message,
      allowed: ['goals', 'notes'],
      items,
      excluded: ['g1'],
    });
    if (some.tooLong) throw new Error('Unexpected size');
    expect(some.included).toEqual([items[2]]);
    expect(JSON.stringify(some.request)).not.toMatch(
      /25%|2 weeks|Previous prompt/,
    );
  });

  it('drops large low-priority context while keeping the safety rules and typed message', () => {
    const result = buildCoachContext({
      model,
      message,
      allowed: ['goals', 'history'],
      items: [
        ...items,
        { id: 'extended', category: 'history', text: '🎓'.repeat(2000) },
      ],
      budget: 1000,
    });
    expect(result).toMatchObject({
      trimmed: 1,
      request: {
        messages: [
          { content: coachRules },
          { content: expect.stringContaining('25% complete') },
          { content: message },
        ],
      },
    });
    expect(
      buildCoachContext({
        model,
        message: 'é'.repeat(3000),
        allowed: [],
        items,
      }),
    ).toEqual({ tooLong: true });
  });
});
