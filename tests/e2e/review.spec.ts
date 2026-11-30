import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { addDays } from '../../src/shared/lib/local-date';

const week = '2026-11-23';
const previousWeek = '2026-11-16';
const sunday = '2026-11-29T12:00:00Z';

base.use({ timezoneId: 'UTC' });
const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ page, baseURL }, use) => {
      const errors: string[] = [];
      const external: string[] = [];
      const origin = new URL(baseURL!).origin;
      page.on('console', (entry) => {
        if (['error', 'warning'].includes(entry.type()))
          errors.push(entry.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin)
          external.push(url.href);
      });
      await use();
      expect(errors).toEqual([]);
      expect(external).toEqual([]);
    },
    { auto: true },
  ],
});

async function open(page: Page, time = sunday, route = '/review') {
  await page.clock.install({ time: new Date(time) });
  await page.goto('./#' + route);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('#' + route + '$'));
}

async function start(page: Page) {
  await page.getByRole('button', { name: 'Start review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Look back' })).toBeVisible();
}

async function move(page: Page, name = 'Continue') {
  await page.getByRole('button', { name, exact: true }).click();
}

async function axe(page: Page) {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

test('completes a draft, keeps it over reload, adds a task, saves one structured note and exports Markdown', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await open(page);
  await page.goto('#/goals?new=goal');
  const goalForm = page.getByRole('dialog', { name: 'New goal' });
  await goalForm.getByLabel('Goal title').fill('Read the synthetic chapter');
  await goalForm.getByLabel('Target date').fill('2026-12-05');
  await goalForm.getByRole('button', { name: 'Create goal' }).click();
  await expect(
    page.getByRole('heading', { name: 'Read the synthetic chapter' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Weekly Review', exact: true }).click();

  await start(page);
  await expect(page.getByText(/A quiet week/)).toBeVisible();
  await expect(page.getByText(/A partial first week/)).toBeVisible();
  await axe(page);
  await move(page);
  await expect(page.getByRole('heading', { name: 'Reflect' })).toBeFocused();
  const wins = page.getByRole('textbox', { name: 'What went well?' });
  await wins.fill('I remembered to write the synthetic private reflection.');
  await page.getByRole('radio', { name: '4' }).check();
  await expect(
    page.getByText('Draft saved on this device.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(wins).toHaveValue(
    'I remembered to write the synthetic private reflection.',
  );
  await expect(page.getByRole('radio', { name: '4' })).toBeChecked();
  await axe(page);
  await move(page);
  await expect(
    page.getByRole('heading', { name: 'Plan next week' }),
  ).toBeFocused();
  await page
    .getByRole('textbox', { name: 'One intention for next week' })
    .fill('Summarize one section.');
  await page
    .getByRole('searchbox', { name: 'Find active goals' })
    .fill('synthetic');
  await page
    .getByRole('checkbox', { name: 'Read the synthetic chapter' })
    .check();
  await page.getByRole('button', { name: 'Add a next-week task' }).click();
  await page
    .getByRole('textbox', { name: 'Task title' })
    .fill('Bring a study notebook');
  await page.getByRole('button', { name: 'Add to Calendar' }).click();
  await expect(
    page.getByText('Added to Calendar.', { exact: true }),
  ).toBeVisible();
  await axe(page);
  await move(page, 'Complete review');
  await expect(
    page.getByRole('heading', { name: 'A little space for what’s next' }),
  ).toBeFocused();
  await expect(
    page.getByRole('list', { name: 'Saved focus goals' }),
  ).toContainText('Read the synthetic chapter');
  const reviewUrl = page.url();
  await axe(page);

  await page
    .getByRole('button', { name: 'Ask the Coach to help me reflect' })
    .click();
  await expect(
    page.getByText(/Live provider setup is unavailable/),
  ).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export as Markdown' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('weekly-review-' + week + '.md');
  expect(await readFile((await file.path())!, 'utf8')).toContain(
    'Summarize one section.',
  );
  await page.getByRole('button', { name: 'Save to a note' }).click();
  const note = page.getByRole('link', { name: 'Open review note' });
  const notePath = await note.getAttribute('href');
  await page.getByRole('button', { name: 'Save to a note' }).click();
  await expect(note).toHaveAttribute('href', notePath!);
  await note.click();
  await expect(page.locator('.tiptap')).toContainText(
    'synthetic private reflection',
  );
  await expect(
    page.locator('.tiptap').getByRole('heading', { name: 'Reflections' }),
  ).toBeVisible();

  await page.goto('#/search');
  const search = page.getByRole('searchbox').first();
  await search.fill('Read the synthetic chapter');
  await expect(
    page.getByRole('region', { name: 'Weekly Review search results' }),
  ).toBeVisible();
  await search.fill('synthetic private reflection');
  await expect(
    page.getByRole('region', { name: 'Weekly Review search results' }),
  ).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Notes results' })).toHaveCount(
    0,
  );
  await page.goto('#/calendar?day=2026-11-30');
  await expect(
    page.getByText('Bring a study notebook', { exact: true }),
  ).toBeVisible();
  await page.goto(reviewUrl);
  await expect(
    page.getByRole('heading', { name: 'A little space for what’s next' }),
  ).toBeVisible();
});

test('recovers a closed tab from the local draft checkpoint', async ({
  page,
  context,
}) => {
  await open(page);
  await start(page);
  await move(page);
  await page.clock.pauseAt(new Date('2026-11-29T12:01:00Z'));
  await page
    .getByRole('textbox', { name: 'What went well?' })
    .fill('Restore this unfinished line.');
  await expect
    .poll(() =>
      page.evaluate(
        (week) =>
          new Promise<string | undefined>((resolve, reject) => {
            const request = indexedDB.open('infinite-workspace');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction(['deviceMeta', 'reviewCheckpoints']);
              const meta = tx.objectStore('deviceMeta').get('device');
              meta.onsuccess = () => {
                const checkpoint = tx
                  .objectStore('reviewCheckpoints')
                  .get([meta.result.activeWorkspaceId, week]);
                checkpoint.onsuccess = () =>
                  resolve(checkpoint.result?.answers.wins);
              };
              tx.oncomplete = () => db.close();
              tx.onerror = () => {
                db.close();
                reject(tx.error);
              };
            };
          }),
        week,
      ),
    )
    .toBe('Restore this unfinished line.');
  const address = page.url();
  await page.close();
  const recovered = await context.newPage();
  try {
    await recovered.clock.resume();
    await recovered.goto(address);
    await expect(
      recovered.getByRole('textbox', { name: 'What went well?' }),
    ).toHaveValue('Restore this unfinished line.');
  } finally {
    await recovered.close();
  }
});

test('catches up last week, skips optional steps, reopens a saved review and confirms deletion', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('link', { name: /Last week/ }).click();
  await expect(page).toHaveURL(new RegExp('/review/' + previousWeek));
  await start(page);
  await move(page, 'Skip this step');
  await move(page, 'Skip this step');
  await move(page, 'Skip planning and complete');
  await expect(page.getByText('No written answers this week.')).toBeVisible();
  await page.getByRole('button', { name: 'Reopen for editing' }).click();
  await page
    .getByRole('textbox', { name: 'What did you learn?' })
    .fill('A catch-up note.');
  await move(page);
  await move(page, 'Complete review');
  await expect(
    page.getByText('A catch-up note.', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Delete review', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Delete this review?' });
  await expect(
    dialog.getByRole('button', { name: 'Keep review' }),
  ).toBeFocused();
  await axe(page);
  await dialog.getByRole('button', { name: 'Keep review' }).click();
  await expect(
    page.getByText('A catch-up note.', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Delete review', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: 'Delete review', exact: true })
    .click();
  await expect(page.getByText(/No reviews yet/)).toBeVisible();
});

test('shows Today and Review reminders at local midnight, snoozes once, and persists the off preference', async ({
  page,
}) => {
  await open(page, '2026-11-28T23:59:00Z', '/calendar');
  const reminder = page.getByRole('region', { name: 'Weekly Review reminder' });
  await expect(
    page.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();
  await expect(reminder).toHaveCount(0);
  await page.clock.fastForward(60_000);
  await expect(reminder).toBeVisible();
  await page.getByRole('link', { name: 'Weekly Review', exact: true }).click();
  await expect(reminder).toBeVisible();
  await reminder.getByRole('button', { name: 'Not now' }).click();
  await expect(reminder).toHaveCount(0);
  await page.clock.fastForward(24 * 60 * 60 * 1000);
  await expect(reminder).toContainText('Catch up on your review');
  await reminder.getByRole('button', { name: 'Don’t remind me' }).click();
  await expect(reminder).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Remind me to review my week' }),
  ).not.toBeChecked();
  await page.getByRole('combobox', { name: 'Review day' }).selectOption('1');
  await page
    .getByRole('checkbox', { name: 'Remind me to review my week' })
    .click();
  await page.getByRole('link', { name: 'Weekly Review', exact: true }).click();
  await expect(reminder).toBeVisible();
});

test('uses the palette and review steps by keyboard at 320 px and reopens a draft offline in dark mode', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await open(page);
  await expect(
    page.getByRole('heading', { name: 'Review history' }),
  ).toBeVisible();
  await axe(page);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await palette.getByRole('combobox').pressSequentially('Start weekly review');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Look back' })).toBeVisible();
  await axe(page);
  await page.getByRole('button', { name: 'Continue' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Reflect' })).toBeFocused();
  const field = page.getByRole('textbox', { name: 'What went well?' });
  await field.pressSequentially('A keyboard-only draft');
  await expect(
    page.getByText('Draft saved on this device.', { exact: true }),
  ).toBeVisible();
  await axe(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(field).toHaveValue('A keyboard-only draft');
  await page.getByRole('button', { name: 'Continue' }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Plan next week' }),
  ).toBeFocused();
  await axe(page);
  await page.getByRole('button', { name: 'Complete review' }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'A little space for what’s next' }),
  ).toBeFocused();
  await axe(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await context.setOffline(false);
});

if (process.env.liminal_review_perf === '1') {
  test('measures history and look-back over a synthetic corpus @performance', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, sunday, '/notes');
    await expect(
      page.getByRole('heading', { name: 'Notes', level: 1 }),
    ).toBeVisible();
    await page.evaluate(
      async ({ history, dates, week }) => {
        await new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('infinite-workspace');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction(
              [
                'deviceMeta',
                'workspaceGenerations',
                'weeklyReviews',
                'notes',
                'sheets',
                'habitLogs',
              ],
              'readwrite',
            );
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error);
            };
            const device = tx.objectStore('deviceMeta').get('device');
            device.onsuccess = () => {
              const workspaceId = device.result.activeWorkspaceId as string;
              const stamp = '2026-11-26T11:00:00Z';
              const editable = {
                workspaceId,
                createdAt: stamp,
                updatedAt: stamp,
                revision: 0,
              };
              const stored = tx
                .objectStore('workspaceGenerations')
                .get(workspaceId);
              stored.onsuccess = () =>
                tx
                  .objectStore('workspaceGenerations')
                  .put({ ...stored.result, createdAt: '2026-01-01T00:00:00Z' });
              for (const [index, weekStart] of history.entries()) {
                tx.objectStore('weeklyReviews').put({
                  ...editable,
                  weekStart,
                  reviewId: 'review-' + index,
                  status: 'completed',
                  wins: 'Synthetic reflection ' + index,
                  challenges: '',
                  learned: '',
                  intention: '',
                  focusGoalIds: [],
                  completedAt: stamp,
                });
              }
              for (let index = 0; index < 1000; index++) {
                tx.objectStore('notes').put({
                  ...editable,
                  noteId: 'note-' + index,
                  title: 'Synthetic note',
                  bodyJson: { type: 'doc', content: [{ type: 'paragraph' }] },
                  createdOn: week,
                  plainText: '',
                  folderId: null,
                  tagIds: [],
                  pinned: false,
                  archived: false,
                  trashedAt: null,
                });
              }
              const start = dates[0];
              const habits = Array.from({ length: 125 }, (_, index) => ({
                habitId: 'habit-' + index,
                title: 'Synthetic practice',
                links: [],
                createdOn: start,
                startOn: start,
                status: 'active',
                revision: 0,
                schedules: [{ effectiveOn: start, rule: { kind: 'daily' } }],
              }));
              tx.objectStore('sheets').put({
                ...editable,
                sheetId: 'fixture-sheet',
                kind: 'habits',
                habits,
                title: 'Habits',
              });
              for (const { habitId } of habits) {
                for (const localDate of dates) {
                  tx.objectStore('habitLogs').put({
                    workspaceId,
                    sheetId: 'fixture-sheet',
                    habitId,
                    localDate,
                    state: 'completed',
                    checkedAt: stamp,
                  });
                }
              }
            };
          };
        });
      },
      {
        history: Array.from({ length: 200 }, (_, index) =>
          addDays(week, -(index + 1) * 7),
        ),
        dates: Array.from({ length: 40 }, (_, index) =>
          addDays(week, index - 33),
        ),
        week,
      },
    );
    const historyStart = performance.now();
    await page.goto('#/review');
    await expect(
      page.getByText('Synthetic reflection 0', { exact: true }),
    ).toBeVisible();
    const historyMs = performance.now() - historyStart;
    await expect(
      page.getByRole('button', { name: 'Older reviews' }),
    ).toBeVisible();
    const lookBackStart = performance.now();
    await start(page);
    await expect(
      page.getByText('Habit check-ins', { exact: true }),
    ).toBeVisible();
    const lookBackMs = performance.now() - lookBackStart;
    await expect(
      page.getByText('Notes created', { exact: true }),
    ).toBeVisible();
    console.log(
      'Review performance · 200 completed reviews, 1,000 notes, 5,000 check-ins · history ' +
        historyMs.toFixed(1) +
        ' ms · look-back ' +
        lookBackMs.toFixed(1) +
        ' ms',
    );
  });
}
