import { afterEach, expect, it, vi } from 'vitest';
import {
  addDays,
  createDaySource,
  datesInRange,
  dayDistance,
  localDateAt,
  nextLocalDay,
  readLocalDate,
  startOfWeek,
  weekday,
} from './local-date';

afterEach(() => vi.useRealTimers());

it.each([
  ['UTC', '2026-03-08T00:00:00Z', '2026-03-08', '2026-03-09T00:00:00Z'],
  [
    'Asia/Kolkata',
    '2026-03-08T18:29:59Z',
    '2026-03-08',
    '2026-03-08T18:30:00Z',
  ],
  [
    'America/New_York',
    '2026-03-08T05:00:00Z',
    '2026-03-08',
    '2026-03-09T04:00:00Z',
  ],
  [
    'America/New_York',
    '2026-11-01T04:00:00Z',
    '2026-11-01',
    '2026-11-02T05:00:00Z',
  ],
  [
    'Pacific/Auckland',
    '2026-09-26T12:00:00Z',
    '2026-09-27',
    '2026-09-27T11:00:00Z',
  ],
])(
  'locates the civil day and next midnight in %s',
  (zone, instant, expected, midnight) => {
    expect(localDateAt(new Date(instant), zone)).toBe(expected);
    expect(nextLocalDay(new Date(instant), zone)).toBe(Date.parse(midnight));
  },
);

it('handles leap years, month boundaries and both week starts without time arithmetic', () => {
  expect(readLocalDate('1900-02-29')).toBeUndefined();
  expect(readLocalDate('2000-02-29')).toBe('2000-02-29');
  expect(readLocalDate('2026-04-31')).toBeUndefined();
  expect(datesInRange('2028-02-28', '2028-03-01')).toEqual([
    '2028-02-28',
    '2028-02-29',
    '2028-03-01',
  ]);
  expect(addDays('2025-01-01', -1)).toBe('2024-12-31');
  expect(addDays('0001-01-01', -1)).toBe('0001-01-01');
  expect(dayDistance('2026-11-01', '2026-11-02')).toBe(1);
  expect(weekday('2026-11-29')).toBe(0);
  expect(startOfWeek('2026-11-29')).toBe('2026-11-23');
  expect(startOfWeek('2026-11-29', 0)).toBe('2026-11-29');
});

it('publishes midnight and travel changes while retaining past day keys', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-29T18:29:59Z'));
  let zone = 'Asia/Kolkata';
  const events = new EventTarget();
  const source = createDaySource(
    { now: () => new Date(), timeZone: () => zone },
    events,
  );
  const recorded = source.getSnapshot();
  const listener = vi.fn();
  const stop = source.subscribe(listener);
  vi.advanceTimersByTime(999);
  expect(listener).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(source.getSnapshot()).toBe('2026-11-30');
  expect(listener).toHaveBeenCalledOnce();
  zone = 'America/New_York';
  events.dispatchEvent(new Event('focus'));
  expect(source.getSnapshot()).toBe('2026-11-29');
  expect(recorded).toBe('2026-11-29');
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});
