import { sheetSummary } from './sheet-summary';
import { afterAll, expect, it, vi } from 'vitest';
import { database, settingsRepository } from '../../db/instance';
import { planningRepository } from '../../db/planning-repository';
import { buildCoachContext } from '../coach/coach-context';
import { readContext } from '../coach/coach-context-data';
import { coachRules } from '../coach/coach-policy';
import {
  createCompatibleProvider,
  parseDestination,
} from '../coach/coach-provider';
import { pasteRows } from './sheet-domain';
import { CalculationSession } from './formulas/calculation-session';
import { formulaKey } from './formulas/calculator';
import { blankSheet, sheetRepository } from './sheet-repository';

afterAll(() => database.delete());

it('excludes device-only sheet titles, counts and cells from all Coach context and the request', async () => {
  const {
    workspace: { workspaceId },
  } = await settingsRepository.read();
  await database.deviceSettings.update('device', {
    allowedContext: ['goals', 'streaks', 'notes', 'history'],
  });
  const exampleGoal = {
    title: 'A synthetic goal',
    dueDate: '2030-01-01' as const,
    links: [],
  };
  const goal = await planningRepository.saveGoal(workspaceId, exampleGoal);
  const before = await readContext(workspaceId);
  const title = 'Synthetic spreadsheet title sentinEL';
  const cell = 'Synthetic cell content sentinEL';
  const computed = 'Synthetic computed sentinel';
  const formula = '=CONCAT(A1, "' + computed + '")';
  const doc = pasteRows(blankSheet(workspaceId, title), { row: 0, column: 0 }, [
    [cell, formula],
  ]);
  const result = new CalculationSession().calculate({
    sequence: 1,
    reset: true,
    refresh: true,
    height: doc.sheet.rowCount,
    columns: doc.sheet.columns,
    rows: [...doc.rows],
    instant: Date.now(),
    zone: 'UTC',
  });
  expect(result.values.get(formulaKey(0, 1))).toBe(cell + computed);
  const sheet = await sheetRepository.create(workspaceId, title, doc);
  await planningRepository.saveGoal(
    workspaceId,
    {
      ...exampleGoal,
      links: [{ kind: 'sheet', id: sheet.sheetId, label: title }],
    },
    goal,
  );
  const local = sheetSummary(await sheetRepository.list(workspaceId));
  expect(local).toEqual({ count: 1, titles: [title] });
  expect(JSON.stringify(local)).not.toContain(cell);

  const after = await readContext(workspaceId);
  expect(after.items).toEqual(before.items);
  expect(after.allowed).toEqual(before.allowed);
  expect(after.revision).toBeGreaterThan(before.revision);
  const destination = parseDestination(
    'https://example.invalid/v1/',
    'synthetic-model',
  );
  const build = ({ allowed, items }: typeof before) =>
    buildCoachContext({
      model: destination.model,
      message: 'Help me plan a study sprint.',
      allowed,
      items,
    });
  const request = build(after);
  const previous = build(before);
  expect(request).toEqual(previous);
  if (request.tooLong || previous.tooLong)
    throw new Error('Unexpected context size');
  expect(request.request.messages[0]).toEqual({
    role: 'system',
    content: coachRules,
  });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      'data: {"choices":[{"delta":{"content":"Synthetic next step."}}]}\n\ndata: [DONE]\n\n',
      {
        headers: { 'content-type': 'text/event-stream' },
      },
    ),
  );
  for await (const event of createCompatibleProvider(
    destination,
    fetcher,
    () => true,
  ).stream(
    request.request,
    'synthetic-only-test-key',
    new AbortController().signal,
  )) {
    expect(['text', 'complete']).toContain(event.type);
  }
  expect(fetcher).toHaveBeenCalledOnce();
  const payload = fetcher.mock.calls[0][1]?.body;
  expect(payload).toBe(JSON.stringify(previous.request));
  expect(payload).not.toContain(title);
  expect(payload).not.toContain(cell);
  expect(payload).not.toContain(computed);
});
