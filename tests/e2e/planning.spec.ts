import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { addDays, startOfWeek } from '../../src/shared/lib/local-date';
import type { LocalDate } from '../../src/shared/lib/local-date';

const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL!).origin;
      page.on('console', (message) => {
        if (message.type() === 'warning' || message.type() === 'error')
          problems.push(message.text());
      });
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (/^https?:$/.test(url.protocol) && url.origin !== origin)
          problems.push('Off-origin request: ' + url.href);
      });
      await use();
      expect(
        problems,
        'Browser warnings, errors, and off-origin requests',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

test.use({ timezoneId: 'UTC', locale: 'en-US' });

async function start(page: Page, route: string, time = '2026-11-29T13:00:00Z') {
  await page.clock.install({ time: new Date(time) });
  await page.goto('./#' + route);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByRole('main')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Search and commands' }),
  ).toBeVisible();
}

async function command(page: Page, name: string) {
  await page
    .getByRole('button', { name: 'Search and commands' })
    .press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Command palette' });
  const search = dialog.getByRole('combobox');
  await search.fill(name);
  await expect(dialog.getByRole('option', { name, exact: true })).toBeVisible();
  await search.press('Enter');
}

async function createEvent(
  page: Page,
  name: string,
  options: { kind?: 'task'; start?: string; end?: string } = {},
) {
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New study entry' });
  await dialog.getByLabel('Entry title').fill(name);
  if (options.kind)
    await dialog.getByLabel('Entry type').selectOption(options.kind);
  if (options.start && options.end) {
    await dialog
      .getByRole('checkbox', { name: 'Set a start and end time' })
      .check();
    await dialog.getByLabel('Start time', { exact: true }).fill(options.start);
    await dialog.getByLabel('End time', { exact: true }).fill(options.end);
  }
  await dialog.getByRole('button', { name: 'Create entry' }).click();
  await expect(
    page.getByRole('button', { name: 'Edit ' + name, exact: true }),
  ).toBeVisible();
}

test('creates and completes a dated goal with milestones and keeps a removed note link readable', async ({
  page,
}) => {
  await start(page, '/notes');
  await page.getByRole('button', { name: 'New note' }).click();
  await page
    .getByRole('textbox', { name: 'Note title' })
    .fill('A synthetic reading note');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const noteUrl = page.url();
  await command(page, 'New goal');
  const create = page.getByRole('dialog', { name: 'New goal' });
  await create.getByLabel('Goal title').fill('Finish the study guide');
  await create.getByLabel('Target date').fill('2026-12-05');
  await create
    .getByRole('button', { name: 'Link a note, PDF, or sheet' })
    .click();
  await create
    .getByRole('searchbox', { name: 'Find a note, PDF, or sheet' })
    .fill('synthetic reading');
  await create
    .getByRole('button', { name: 'Note · A synthetic reading note' })
    .click();
  await create.getByRole('button', { name: 'Create goal' }).click();
  await expect(
    page.getByRole('heading', { name: 'Finish the study guide' }),
  ).toBeVisible();
  const goalUrl = page.url();
  const milestones = page.getByRole('region', { name: 'Milestones' });
  for (const name of ['Read the outline', 'Draft the summary']) {
    await milestones.getByLabel('Milestone title').fill(name);
    await milestones.getByRole('button', { name: 'Add milestone' }).click();
    await expect(milestones.getByRole('checkbox', { name })).toBeVisible();
    await expect(milestones.getByLabel('Milestone title')).toHaveValue('');
  }
  await milestones
    .getByRole('button', { name: 'Move Draft the summary up' })
    .press('Enter');
  await expect(milestones.getByRole('checkbox').first()).toHaveAccessibleName(
    'Draft the summary',
  );
  const checkbox = milestones.getByRole('checkbox', {
    name: 'Read the outline',
  });
  await checkbox.click();
  await expect(checkbox).toBeChecked();
  await expect(page.getByText('50% complete')).toBeVisible();
  await page.getByRole('button', { name: 'Complete goal' }).click();
  await expect(page.getByText('100% complete')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reopen goal' })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(goalUrl);
  await expect(
    page.getByRole('link', { name: 'Note · A synthetic reading note' }),
  ).toHaveAttribute('href', new URL(noteUrl).hash);
  await page
    .getByRole('link', { name: 'Note · A synthetic reading note' })
    .click();
  await page.getByRole('button', { name: 'Note actions' }).click();
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click();
  await page
    .getByRole('dialog', { name: 'Move note to Trash?' })
    .getByRole('button', { name: 'Move to Trash' })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Move note to Trash?' }),
  ).toHaveCount(0);
  await page.goto(goalUrl);
  await expect(
    page.getByText('Note · A synthetic reading note · No longer available'),
  ).toBeVisible();
  await expect(page.getByText('100% complete')).toBeVisible();
  await page.getByRole('button', { name: 'Reopen goal' }).click();
  await expect(page.getByText('50% complete')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('keeps habits current at midnight and recalculates streaks after a missed day and a correction', async ({
  page,
}) => {
  await start(page, '/habits', '2026-03-06T23:59:00Z');
  await command(page, 'New habit');
  const dialog = page.getByRole('dialog', { name: 'New habit' });
  await dialog.getByLabel('Habit title').fill('Practice a diagram');
  await dialog.getByRole('button', { name: 'Create habit' }).click();
  await expect(
    page.getByRole('heading', { name: 'Practice a diagram' }),
  ).toBeVisible();
  const habitUrl = page.url();
  const check = page.getByRole('group', {
    name: 'Check in for Practice a diagram',
  });
  const current = page
    .getByText('Current streak', { exact: true })
    .locator('..')
    .locator('dd');
  await check.getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(current).toHaveText('1 day');
  await page.clock.fastForward(60_000);
  await expect(check.getByText('Open today')).toBeVisible();
  await check.getByRole('button', { name: 'Skip' }).click();
  await expect(check.getByText('Skipped')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(check.getByText('Open today')).toBeVisible();
  await check.getByRole('button', { name: 'Skip' }).click();
  await expect(check.getByText('Skipped')).toBeVisible();
  await page.clock.fastForward(24 * 60 * 60 * 1000);
  await expect(check.getByText('Open today')).toBeVisible();
  await check.getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(current).toHaveText('2 days');
  await page.clock.fastForward(2 * 24 * 60 * 60 * 1000);
  await expect(current).toHaveText('0 days');
  await page.getByRole('button', { name: 'Log a past day' }).click();
  const log = page.getByRole('dialog', { name: 'Log a check-in' });
  await expect(log.getByLabel('Check-in date')).toHaveValue('2026-03-09');
  await log
    .getByLabel('Check-in note')
    .fill('Completed after reviewing the example.');
  await log.getByRole('button', { name: 'Save check-in' }).click();
  await expect(current).toHaveText('3 days');
  await page.reload();
  await expect(page).toHaveURL(habitUrl);
  await expect(current).toHaveText('3 days');
  await expect(
    page.getByText('Completed after reviewing the example.'),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('manages single-day tasks and overlapping events, with a keyboard agenda on mobile', async ({
  page,
}) => {
  await start(page, '/calendar');
  await createEvent(page, 'Read two pages', { start: '09:00', end: '10:00' });
  await createEvent(page, 'Study group', { start: '09:30', end: '10:30' });
  await createEvent(page, 'Review flashcards', { kind: 'task' });
  const lanes = page.getByRole('region', { name: 'Overlapping timed entries' });
  await expect(
    lanes
      .getByRole('list', { name: 'Schedule column 1' })
      .getByRole('button', { name: 'Edit Read two pages' }),
  ).toBeVisible();
  await expect(
    lanes
      .getByRole('list', { name: 'Schedule column 2' })
      .getByRole('button', { name: 'Edit Study group' }),
  ).toBeVisible();
  const allDay = page.getByRole('region', { name: 'All-day entries' });
  await allDay
    .getByRole('button', { name: 'Complete task · Review flashcards' })
    .click();
  await expect(allDay.getByText('Task · Completed')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Study group' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit study entry' });
  await edit.getByLabel('Date', { exact: true }).fill('2026-11-30');
  await edit.getByRole('button', { name: 'Save entry' }).click();
  await expect(
    page.getByRole('button', { name: 'Edit Study group' }),
  ).toHaveCount(0);
  const days = page.getByRole('group', { name: 'Days of the week' });
  await days.getByRole('button', { name: /Sun\s?29/ }).press('ArrowRight');
  const monday = days.getByRole('button', { name: /Mon\s?30/ });
  await expect(monday).toBeFocused();
  await expect(
    page.getByRole('button', { name: 'Edit Study group' }),
  ).toBeVisible();
  await monday.press('PageDown');
  await expect(days.getByRole('button', { name: /Mon\s?7/ })).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole('button', { name: 'Agenda', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Today', exact: true }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();
  await expect(allDay.getByText('Task · Completed')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test('finds planning records from search and keeps week start and calendar writes offline', async ({
  context,
  page,
}) => {
  await start(page, '/goals');
  await page.getByRole('button', { name: 'New goal' }).click();
  await page.getByLabel('Goal title').fill('Planning practice goal');
  await page.getByRole('button', { name: 'Create goal' }).click();
  await expect(
    page.getByRole('heading', { name: 'Planning practice goal' }),
  ).toBeVisible();
  await command(page, 'New habit');
  await page.getByLabel('Habit title').fill('Planning practice habit');
  await page.getByRole('button', { name: 'Create habit' }).click();
  await expect(
    page.getByRole('heading', { name: 'Planning practice habit' }),
  ).toBeVisible();
  await page.goto('#/search');
  await page
    .getByRole('searchbox', { name: 'Search workspace' })
    .fill('planning practice');
  await expect(
    page
      .getByRole('region', { name: 'Goals search results' })
      .getByRole('link', { name: 'Planning practice goal' }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Habits search results' })
      .getByRole('link', { name: 'Planning practice habit' }),
  ).toBeVisible();
  await command(page, 'Planning practice habit');
  await expect(
    page.getByRole('heading', { name: 'Planning practice habit' }),
  ).toBeVisible();
  await page.goto('#/settings');
  await page.getByLabel('Calendar week starts on').selectOption('0');
  await expect(
    page.getByText('Calendar preference saved.').first(),
  ).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Calendar week starts on')).toHaveValue('0');
  await command(page, 'Go to Today');
  const week = page.getByRole('group', { name: 'Days of the week' });
  await expect(week.getByRole('button').first()).toHaveAccessibleDescription(
    /Sunday, November 29/,
  );
  await expect(
    page.getByRole('link', { name: 'Planning practice goal' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Planning practice habit' }),
  ).toBeVisible();
  await createEvent(page, 'Study while offline');
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Edit Study while offline' }),
  ).toBeVisible();
  await page.goto('#/settings');
  await page
    .getByRole('button', { name: 'Reset goals and habit data' })
    .click();
  const reset = page.getByRole('dialog', {
    name: 'Reset goals and habit data?',
  });
  await expect(
    reset.getByRole('button', { name: 'Reset planning data' }),
  ).toBeDisabled();
  await reset.getByLabel('Type RESET to confirm').fill('RESET');
  await reset.getByRole('button', { name: 'Reset planning data' }).click();
  await expect(reset).toHaveCount(0);
  await page.goto('#/goals');
  await expect(
    page.getByRole('heading', { name: 'Set a first goal' }),
  ).toBeVisible();
  await page.goto('#/calendar');
  await expect(
    page.getByRole('button', { name: 'Edit Study while offline' }),
  ).toBeVisible();
});

test('passes axe on Goals, Habits and Calendar in dark mode at narrow width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await start(page, '/goals');
  for (const [route, text] of [
    ['/goals', 'Goals for your learning'],
    ['/habits', 'Habits'],
    ['/calendar', 'Weekly agenda'],
    ['/settings', 'Planning data'],
  ]) {
    await page.goto('#' + route);
    await expect(
      page.getByRole('heading', { name: text, exact: true }),
    ).toBeVisible();
    expect(
      (await new AxeBuilder({ page }).analyze()).violations,
      route,
    ).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      route,
    ).toBe(320);
  }
});

async function seedPerformanceData(
  page: Page,
  days: LocalDate[],
  dates: LocalDate[],
) {
  await page.evaluate(
    ({ days, dates }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('infinite-workspace');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const transaction = db.transaction(
            ['deviceMeta', 'calendarItems', 'sheets', 'habitLogs'],
            'readwrite',
          );
          const request = transaction.objectStore('deviceMeta').get('device');
          request.onsuccess = () => {
            const workspaceId = request.result.activeWorkspaceId;
            const record = {
              workspaceId,
              revision: 0,
              createdAt: '2026-11-29T00:00:00Z',
              updatedAt: '2026-11-29T00:00:00Z',
            };
            const entries = transaction.objectStore('calendarItems');
            for (let index = 0; index < 1_000; index += 1) {
              entries.put({
                ...record,
                calendarItemId: 'synthetic-' + index,
                localDate: days[index % days.length],
                title:
                  'Synthetic study entry ' + String(index).padStart(4, '0'),
                kind: 'event',
                completed: false,
                links: [],
              });
            }
            const habits = [
              {
                habitId: 'long-history',
                title: 'Synthetic study habit',
                status: 'active',
                revision: 0,
                links: [],
                createdOn: dates[0],
                startOn: dates[0],
                schedules: [{ effectiveOn: dates[0], rule: { kind: 'daily' } }],
              },
            ];
            transaction.objectStore('sheets').put({
              ...record,
              sheetId: 'performance',
              kind: 'habits',
              title: 'Habits',
              habits,
            });
            const logs = transaction.objectStore('habitLogs');
            for (const localDate of dates)
              logs.put({
                workspaceId,
                sheetId: 'performance',
                habitId: 'long-history',
                localDate,
                checkedAt: localDate + 'T11:00:00Z',
                state: 'completed',
              });
          };
          transaction.oncomplete = () => {
            db.close();
            resolve();
          };
          transaction.onerror = () => {
            db.close();
            reject(transaction.error);
          };
        };
      }),
    { days, dates },
  );
}

if (process.env.liminal_planning_perf === '1') {
  test('@performance renders a week with 1,000 entries and a heatmap from two years of check-ins', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./#/calendar');
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Today', exact: true }),
    ).toBeVisible();
    const today = (await page.evaluate(() =>
      new Date().toISOString().slice(0, 10),
    )) as LocalDate;
    const days = Array.from({ length: 7 }, (_, index) =>
      addDays(startOfWeek(today), index),
    );
    const dates = Array.from({ length: 730 }, (_, index) =>
      addDays(today, index - 729),
    );
    await seedPerformanceData(page, days, dates);
    await page.goto('#/calendar');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('button', { name: /^Edit Synthetic study entry/ }).first(),
    ).toBeVisible();
    await expect(page.getByText(/Showing 30 of 14[23] entries/)).toBeVisible();
    console.log(
      'Planning calendar with 1,000 entries, navigation to visible agenda, ms: ' +
        Math.round(await page.evaluate(() => performance.now())),
    );
    const next = (days.indexOf(today) + 1) % days.length;
    await page.evaluate(() => performance.mark('select-day'));
    await page
      .getByRole('group', { name: 'Days of the week' })
      .getByRole('button')
      .nth(next)
      .click();
    await expect(
      page.getByRole('button', {
        name: 'Edit Synthetic study entry ' + String(next).padStart(4, '0'),
        exact: true,
      }),
    ).toBeVisible();
    console.log(
      'Planning calendar with 1,000 entries, change day, ms: ' +
        Math.round(
          await page.evaluate(
            () => performance.measure('calendar-day', 'select-day').duration,
          ),
        ),
    );
    await page.goto('#/habits/long-history');
    const control = page.getByRole('button', { name: 'Show two years' });
    await expect(control).toBeVisible();
    await page.evaluate(() => performance.mark('heatmap-expand'));
    await control.click();
    const heatmap = page.getByRole('region', {
      name: /Check-in heatmap.*104 weeks/,
    });
    await expect(heatmap.locator('[data-state]')).toHaveCount(728);
    console.log(
      'Planning heatmap with 730 stored check-ins, expand to 728 cells, ms: ' +
        Math.round(
          await page.evaluate(
            () => performance.measure('heatmap', 'heatmap-expand').duration,
          ),
        ),
    );
  });
}
