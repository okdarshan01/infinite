export type LocalDate = `${number}-${number}-${number}`;
export type WeekStart = 0 | 1;
export const firstLocalDate: LocalDate = '0001-01-01';
export const lastLocalDate: LocalDate = '9999-12-31';

export const monthLengths = (year: number) => [
  31,
  year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
  31,
  30,
  31,
  30,
  31,
  31,
  30,
  31,
  30,
  31,
];

export function dateKey(year: number, month: number, day: number): LocalDate {
  return (String(year).padStart(4, '0') +
    '-' +
    String(month).padStart(2, '0') +
    '-' +
    String(day).padStart(2, '0')) as LocalDate;
}

export function readLocalDate(value: string): LocalDate | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const [year, month, day] = value.split('-').map(Number);
  if (
    year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= monthLengths(year)[month - 1]
  )
    return value as LocalDate;
  return undefined;
}

function beforeYear(year: number) {
  const previous = year - 1;
  return (
    365 * previous +
    Math.floor(previous / 4) -
    Math.floor(previous / 100) +
    Math.floor(previous / 400)
  );
}

function ordinal(date: LocalDate) {
  const [year, month, day] = date.split('-').map(Number);
  return (
    beforeYear(year) +
    monthLengths(year)
      .slice(0, month - 1)
      .reduce((sum, length) => sum + length, 0) +
    day -
    1
  );
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const target = Math.max(
    0,
    Math.min(beforeYear(10000) - 1, ordinal(date) + Math.trunc(days)),
  );
  let year = Math.floor(target / 365.2425) + 1;
  while (beforeYear(year) > target) year -= 1;
  while (beforeYear(year + 1) <= target) year += 1;
  let day = target - beforeYear(year) + 1;
  const months = monthLengths(year);
  let month = 1;
  while (day > months[month - 1]) {
    day -= months[month - 1];
    month += 1;
  }
  return dateKey(year, month, day);
}

export function dayDistance(start: LocalDate, end: LocalDate) {
  return ordinal(end) - ordinal(start);
}

// The first day of the proleptic Gregorian calendar was a Monday.
export function weekday(date: LocalDate) {
  return (ordinal(date) + 1) % 7;
}

export function startOfWeek(date: LocalDate, first: WeekStart = 1) {
  return addDays(date, -((weekday(date) - first + 7) % 7));
}

export function datesInRange(start: LocalDate, end: LocalDate): LocalDate[] {
  return Array.from(
    { length: Math.max(0, dayDistance(start, end) + 1) },
    (_, index) => addDays(start, index),
  );
}

export function formatLocalDate(
  date: LocalDate,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  const [year, month, day] = date.split('-').map(Number);
  const display = new Date(0);
  display.setUTCHours(12, 0, 0, 0);
  display.setUTCFullYear(year, month - 1, day);
  return new Intl.DateTimeFormat(undefined, {
    ...options,
    timeZone: 'UTC',
  }).format(display);
}

const formatters = new Map<string, Intl.DateTimeFormat>();

export function localDateAt(instant: Date, timeZone: string): LocalDate {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA-u-ca-iso8601-nu-latn', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(instant);
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value);
  return dateKey(part('year'), part('month'), part('day'));
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();
export function localDayFraction(instant: Date, timeZone: string) {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB-u-nu-latn', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    timeFormatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(instant);
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return (
    (value('hour') * 3600 +
      value('minute') * 60 +
      value('second') +
      instant.getUTCMilliseconds() / 1000) /
    86400
  );
}

export interface DayClock {
  now(): Date;
  timeZone(): string;
}

export const deviceClock: DayClock = {
  now: () => new Date(),
  timeZone: () => new Intl.DateTimeFormat().resolvedOptions().timeZone,
};

export const localToday = (clock: DayClock = deviceClock) =>
  localDateAt(clock.now(), clock.timeZone());

export function nextLocalDay(instant: Date, timeZone: string): number {
  const current = localDateAt(instant, timeZone);
  let before = instant.getTime();
  let after = before + 36 * 60 * 60 * 1000;
  while (after - before > 1) {
    const mid = Math.floor((before + after) / 2);
    if (localDateAt(new Date(mid), timeZone) === current) before = mid;
    else after = mid;
  }
  return after;
}

export function createDaySource(
  clock: DayClock = deviceClock,
  events?: EventTarget,
  visibility?: EventTarget,
) {
  const subscribers = new Set<() => void>();
  let day = localToday(clock);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let midnight = 0;
  let previousZone = '';
  function update() {
    const instant = clock.now();
    const zone = clock.timeZone();
    const current = localDateAt(instant, zone);
    if (
      current !== day ||
      zone !== previousZone ||
      instant.getTime() >= midnight
    ) {
      midnight = nextLocalDay(instant, zone);
      previousZone = zone;
    }
    clearTimeout(timer);
    timer = setTimeout(
      update,
      Math.min(60_000, Math.max(1, midnight - instant.getTime())),
    );
    if (current !== day) {
      day = current;
      for (const listener of subscribers) listener();
    }
  }
  return {
    getSnapshot: () => (subscribers.size ? day : localToday(clock)),
    subscribe(listener: () => void) {
      subscribers.add(listener);
      if (subscribers.size === 1) {
        events?.addEventListener('focus', update);
        visibility?.addEventListener('visibilitychange', update);
        update();
      }
      return () => {
        subscribers.delete(listener);
        if (subscribers.size) return;
        clearTimeout(timer);
        events?.removeEventListener('focus', update);
        visibility?.removeEventListener('visibilitychange', update);
      };
    },
  };
}
