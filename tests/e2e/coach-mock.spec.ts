import { readFile } from 'node:fs/promises';
import { zipParts } from '../fixtures/backup-zip';
import { appBasePath } from '../../app.config';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { Page, Request } from '@playwright/test';
import {
  holdMessage,
  invalidMockKey,
  mockKey,
  mockReply,
} from '../fixtures/coach-mock';

const endpoint = appBasePath + 'coach-test/chat/completions';

const test = base.extend<{ coachRequests: Request[] }>({
  coachRequests: [
    async ({ page, baseURL }, use) => {
      const coachRequests: Request[] = [];
      const errors: string[] = [];
      let unexpected = false;
      const origin = new URL(baseURL!).origin;
      page.on('console', (message) => {
        if (['warning', 'error'].includes(message.type()))
          errors.push(message.type());
        if (
          [mockKey, invalidMockKey].some((key) => message.text().includes(key))
        )
          unexpected = true;
      });
      page.on('pageerror', () => errors.push('page error'));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.origin !== origin) unexpected = true;
        if (
          [mockKey, invalidMockKey].some(
            (key) =>
              url.href.includes(key) || request.postData()?.includes(key),
          )
        )
          unexpected = true;
        if (url.pathname === endpoint && request.method() === 'POST')
          coachRequests.push(request);
        else if (
          Object.values(request.headers()).some(
            (value) =>
              value.includes(mockKey) || value.includes(invalidMockKey),
          )
        )
          unexpected = true;
      });
      await use(coachRequests);
      expect(errors, 'Browser diagnostics').toEqual([]);
      expect(unexpected, 'Unexpected destinations or key exposure').toBe(false);
    },
    { auto: true },
  ],
});

async function openCoach(page: Page) {
  await page.goto('./#/coach');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Growth Coach', level: 1 }),
  ).toBeVisible();
}

async function configure(page: Page, key = mockKey) {
  await expect(
    page.getByRole('link', { name: 'Coach settings' }),
  ).toBeVisible();
  const notice = page.getByRole('button', { name: 'Got it' });
  if (await notice.isVisible()) {
    await notice.click();
    await expect(notice).toBeHidden();
  }
  await page.getByRole('link', { name: 'Coach settings' }).click();
  await page.getByLabel('Session key').fill(key);
  await page.getByRole('button', { name: 'Set session key' }).click();
  await expect(page.getByText('Session key set.')).toBeVisible();
}

function composer(page: Page) {
  return page.getByRole('textbox', { name: 'Your message', exact: true });
}

async function preview(page: Page, text: string) {
  await composer(page).fill(text);
  await composer(page).press('Enter');
  const dialog = page.getByRole('dialog', {
    name: 'Preview what will be sent',
  });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function send(page: Page, text: string) {
  await (
    await preview(page, text)
  )
    .getByRole('button', { name: 'Confirm and send' })
    .click();
}

async function axe(page: Page) {
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
}

test('sends only on test or confirmed preview and keeps session keys out of browser storage', async ({
  page,
  coachRequests,
}) => {
  await openCoach(page);
  expect(coachRequests).toHaveLength(0);
  await configure(page);
  expect(coachRequests).toHaveLength(0);
  await axe(page);
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByText('The mock provider replied.')).toBeVisible();
  expect(coachRequests).toHaveLength(1);
  expect(coachRequests[0].postDataJSON().messages).toEqual([
    { role: 'user', content: 'Reply with Ready.' },
  ]);
  await expect(coachRequests[0].headerValue('authorization')).resolves.toBe(
    'Bearer ' + mockKey,
  );

  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  const text = 'Find a small way to get started.';
  const dialog = await preview(page, text);
  expect(coachRequests).toHaveLength(1);
  await expect(dialog).toContainText('No workspace data will be sent.');
  await dialog.getByText('Coach instructions', { exact: true }).click();
  const system = await dialog.getByTestId('coach-preview-system').textContent();
  await axe(page);
  await dialog.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(page.getByText(mockReply, { exact: true })).toBeVisible();
  expect(coachRequests).toHaveLength(2);
  expect(coachRequests[1].postDataJSON()).toEqual({
    model: 'mock-coach',
    stream: true,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: text },
    ],
  });

  await send(page, 'Echo a synthetic secret safely.');
  await expect(
    page.getByText('Echo: [key removed]', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('article', { name: 'Coach reply' })
    .filter({ hasText: 'Echo: [key removed]' })
    .getByRole('button', { name: 'Regenerate reply' })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Preview what will be sent' }),
  ).toBeVisible();
  expect(coachRequests).toHaveLength(3);
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(
    page.getByText('Echo: [key removed]', { exact: true }),
  ).toHaveCount(2);
  await send(page, 'Show a literal HTML example.');
  await expect(page.getByText(/<img src="https:\/\/unapproved/)).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Chat messages' }).locator('img'),
  ).toHaveCount(0);

  const storage = await page.context().storageState({ indexedDB: true });
  expect(JSON.stringify(storage).includes(mockKey)).toBe(false);
  expect(
    await page.evaluate(
      (key) => JSON.stringify(Object.entries(sessionStorage)).includes(key),
      mockKey,
    ),
  ).toBe(false);
  await page.reload();
  await expect(
    page.getByRole('textbox', { name: 'Your reflection' }),
  ).toBeVisible();
  await expect(page.getByText(mockReply, { exact: true })).toBeVisible();

  await configure(page);
  await page.getByRole('button', { name: 'Remove key' }).click();
  await expect(page.getByText('Session key removed.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Test connection' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear chat history' }).click();
  await axe(page);
  await page.getByRole('button', { name: 'Clear history' }).click();
  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  await expect(page.getByRole('region', { name: 'Chat messages' })).toHaveCount(
    0,
  );
  expect(coachRequests).toHaveLength(5);
});

test('stops a genuine stream and protects the draft on provider or offline failures', async ({
  page,
  context,
  coachRequests,
}) => {
  await openCoach(page);
  await configure(page, invalidMockKey);
  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  await send(page, 'Keep this draft after a provider error.');
  await expect(page.getByRole('alert')).toHaveText(
    /provider rejected this key/,
  );
  await expect(composer(page)).toHaveValue(
    'Keep this draft after a provider error.',
  );
  await configure(page);
  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  await expect(composer(page)).toHaveValue(
    'Keep this draft after a provider error.',
  );
  await page.getByRole('button', { name: 'Retry message' }).click();
  await expect(page.getByTestId('coach-preview-message')).toHaveText(
    'Keep this draft after a provider error.',
  );
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(
    page.getByText('Reply complete.', { exact: true }),
  ).toBeVisible();

  await send(page, holdMessage);
  await expect(
    page.getByText('This is the first part.', { exact: true }),
  ).toBeVisible();
  const aborted = page.waitForEvent('requestfailed', (request) =>
    request.url().endsWith(endpoint),
  );
  await page.getByRole('button', { name: 'Stop generating' }).click();
  await aborted;
  await expect(page.getByText('Stopped reply', { exact: true })).toBeVisible();
  await expect(composer(page)).toHaveValue(holdMessage);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await composer(page).fill('I can still write offline.');
  await composer(page).press('Enter');
  await expect(page.getByRole('alert')).toHaveText(/You’re offline/);
  await expect(composer(page)).toHaveValue('I can still write offline.');
  await page.getByRole('button', { name: 'Need support now?' }).click();
  await expect(
    page.getByRole('link', { name: /Find a Helpline/ }),
  ).toBeVisible();
  expect(coachRequests).toHaveLength(3);
  await context.setOffline(false);
});

test('previews an exact approved excerpt, blocks crisis text, and requires a human to save a reply', async ({
  page,
  coachRequests,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start writing' }).click();
  await page
    .getByRole('textbox', { name: 'Note title' })
    .fill('Synthetic reading note');
  const editor = page.locator('.tiptap[contenteditable=true]');
  await editor.fill('Share this example sentence. Keep the rest private.');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Growth Coach', exact: true }).click();
  await configure(page);
  await page.getByRole('checkbox', { name: 'Selected note excerpts' }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Selected note excerpts' }),
  ).toBeChecked();
  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  await page.getByText('Attach a note excerpt', { exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Note', exact: true })
    .selectOption({ label: 'Synthetic reading note' });
  await page
    .getByLabel('Passage to include')
    .fill('Share this example sentence.');
  const dialog = await preview(page, 'How can I practice this?');
  const approved = await dialog
    .getByTestId('coach-preview-context')
    .textContent();
  await expect(dialog).not.toContainText('Keep the rest private.');
  await dialog.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(page.getByText(mockReply, { exact: true })).toBeVisible();
  const payload = coachRequests[0].postDataJSON();
  expect(payload.messages[1].content).toBe(approved);
  expect(JSON.stringify(payload)).not.toMatch(
    /Keep the rest private|Synthetic reading note|Habits and streaks|Goals and progress/,
  );

  await composer(page).fill('Mujhe marna hai');
  await composer(page).press('Enter');
  const help = page.getByRole('dialog', { name: 'Find support now' });
  await expect(help).toBeVisible();
  await axe(page);
  await help.getByRole('button', { name: 'Back to Coach' }).click();
  expect(coachRequests).toHaveLength(1);
  expect(
    JSON.stringify(await page.context().storageState({ indexedDB: true })),
  ).not.toContain('Mujhe marna hai');

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy reply' }).click();
  await expect(
    page.getByText('Reply copied.', { exact: true }).first(),
  ).toBeAttached();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    mockReply,
  );
  await page.getByRole('button', { name: 'Save to a note' }).click();
  const noteDialog = page.getByRole('dialog', { name: 'Save to a note' });
  await axe(page);
  await noteDialog.getByRole('button', { name: 'Append reply' }).click();
  await expect(noteDialog).toBeHidden();
  await page.getByRole('button', { name: 'Turn into a goal' }).click();
  const goalForm = page.getByRole('dialog', { name: 'New goal' });
  await expect(goalForm.getByLabel('Goal title')).toHaveValue(mockReply);
  await axe(page);
  await goalForm.getByLabel('Goal title').fill('Practise one topic');
  await goalForm.getByRole('button', { name: 'Create goal' }).click();
  await expect(goalForm).toBeHidden();
  await page.goto('#/goals');
  await expect(
    page.getByRole('link', { name: 'Practise one topic' }),
  ).toBeVisible();
  await page.goto('#/notes');
  await page
    .getByRole('link', { name: 'Synthetic reading note', exact: true })
    .click();
  await expect(editor).toContainText('Growth Coach reply');
  await expect(editor).toContainText(mockReply);
  expect(coachRequests).toHaveLength(1);
});

test('reflows at 320 pixels and supports keyboard commands, dismissal and a two-step send', async ({
  page,
  coachRequests,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openCoach(page);
  await configure(page);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await palette.getByRole('combobox').fill('What the Coach can see');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Coach settings', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText('What the Coach can see', { exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Control+k');
  await palette.getByRole('combobox').fill('Open Coach');
  await page.keyboard.press('Enter');
  await expect(composer(page)).toBeVisible();
  await composer(page).focus();
  await page.keyboard.type('First line');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Second line');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('coach-preview-message')).toHaveText(
    'First line Second line',
  );
  await page.keyboard.press('Escape');
  await expect(composer(page)).toBeFocused();
  expect(coachRequests).toHaveLength(0);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', {
    name: 'Preview what will be sent',
  });
  // Start from the introductory paragraph and traverse the dialog in DOM order.
  for (let index = 0; index < 7; index++) {
    if (
      await dialog
        .getByRole('button', { name: 'Confirm and send' })
        .evaluate((button) => button === document.activeElement)
    )
      break;
    await page.keyboard.press('Tab');
  }
  await expect(
    dialog.getByRole('button', { name: 'Confirm and send' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText(mockReply, { exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(320);
  await axe(page);
  expect(coachRequests).toHaveLength(1);
});

test('opens an unsent weekly prompt, keeps reflection private, and still intercepts crisis text', async ({
  page,
  coachRequests,
}) => {
  await openCoach(page);
  await configure(page);
  const excerpts = page.getByRole('checkbox', {
    name: 'Selected note excerpts',
  });
  await excerpts.click();
  await expect(excerpts).toBeChecked();
  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  await page.getByRole('link', { name: 'Weekly Review', exact: true }).click();
  await page.getByRole('button', { name: 'Start review', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'What went well?' })
    .fill('Synthetic private review passage');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page
    .getByRole('button', { name: 'Complete review', exact: true })
    .click();
  await page.getByRole('button', { name: 'Save to a note' }).click();
  await expect(
    page.getByRole('link', { name: 'Open review note' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Ask the Coach to help me reflect' })
    .click();
  await expect(composer(page)).toHaveValue(
    /Help me reflect on my learning during/,
  );
  expect(coachRequests).toHaveLength(0);
  await composer(page).press('Enter');
  const dialog = page.getByRole('dialog', {
    name: 'Preview what will be sent',
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('No workspace data will be sent.');
  await expect(dialog).not.toContainText('Synthetic private review passage');
  expect(coachRequests).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(page.getByText(mockReply, { exact: true })).toBeVisible();
  expect(coachRequests).toHaveLength(1);
  expect(coachRequests[0].postData()).not.toContain(
    'Synthetic private review passage',
  );
  await page.getByText('Attach a note excerpt', { exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Note', exact: true })
    .selectOption({ index: 1 });
  await page
    .getByRole('textbox', { name: 'Passage to include' })
    .fill('Synthetic private review passage');
  const manual = await preview(page, 'Help me choose a small next step.');
  await expect(manual).toContainText('Synthetic private review passage');
  expect(coachRequests).toHaveLength(1);
  await manual.getByRole('button', { name: 'Back to message' }).click();

  await composer(page).fill('I feel suicidal');
  await composer(page).press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Find support now' }),
  ).toBeVisible();
  expect(coachRequests).toHaveLength(1);
});

test('a complete backup includes opted-in conversation data and excludes the actual session key', async ({
  page,
}) => {
  await openCoach(page);
  await configure(page);
  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  await send(page, 'Plan a short reading session.');
  await expect(page.getByText(mockReply, { exact: true })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto('#/settings/backup');
  const conversations = page.getByLabel('Include Coach conversations');
  await expect(conversations).not.toBeChecked();
  await conversations.check();
  const pending = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Download backup', exact: true })
    .click();
  const path = await (await pending).path();
  const bytes = await readFile(path!);
  expect(bytes.includes(Buffer.from(mockKey))).toBe(false);
  const parts = await zipParts(new Blob([new Uint8Array(bytes)]));
  expect(await parts.get('coach.json')?.text()).toContain(
    'Plan a short reading session.',
  );
  expect(await parts.get('settings.json')?.text()).not.toContain('provider');
  await expect(
    page.getByText('Backup file ready.', { exact: true }),
  ).toBeVisible();
});
