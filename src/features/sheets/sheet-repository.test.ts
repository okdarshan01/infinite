import { afterEach, expect, it } from 'vitest';
import { WorkspaceDatabase, schemaVersions } from '../../db/database';
import { SettingsRepository } from '../../db/settings-repository';
import { cellAt, SheetConflict, updateCells } from './sheet-domain';
import { SheetRepository } from './sheet-repository';

let db: WorkspaceDatabase | undefined;
afterEach(async () => {
  await db?.delete();
});

it('upgrades a v7 database and preserves its habit sheets', async () => {
  const name = 'spreadsheet-upgrade-' + crypto.randomUUID();
  db = new WorkspaceDatabase(
    name,
    schemaVersions.filter((entry) => entry.version < 8),
  );
  const { workspace } = await new SettingsRepository(db).read();
  const previous = {
    workspaceId: workspace.workspaceId,
    sheetId: 'practice',
    kind: 'habits' as const,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    revision: 2,
    title: 'Sample practice',
    frozenHeader: true,
    habits: [],
  };
  await db.sheets.add(previous);
  db.close();
  db = new WorkspaceDatabase(name);
  await db.open();
  expect(db.verno).toBe(9);
  expect(
    await db.sheets.get([workspace.workspaceId, previous.sheetId]),
  ).toEqual(previous);
  expect(await db.spreadsheets.count()).toBe(0);
  expect(await db.spreadsheetRows.count()).toBe(0);
});

it('writes sparse batches atomically, detects stale data and removes trashed rows', async () => {
  db = new WorkspaceDatabase('spreadsheet-repository-' + crypto.randomUUID());
  const {
    workspace: { workspaceId },
  } = await new SettingsRepository(db).read();
  const repo = new SheetRepository(db);
  const { sheetId } = await repo.create(workspaceId, 'Synthetic sheet');
  const stale = (await repo.read(workspaceId, sheetId))!;
  await expect(
    repo.updateCellsBatch(workspaceId, sheetId, [
      { row: 0, column: 0, cell: { raw: 'should roll back' } },
      { row: 30, column: 0, cell: { raw: 'invalid' } },
    ]),
  ).rejects.toThrow('outside');
  expect(await db.spreadsheetRows.count()).toBe(0);

  await repo.updateCellsBatch(workspaceId, sheetId, [
    { row: 2, column: 1, cell: { raw: 'Synthetic A' } },
    { row: 2, column: 2, cell: { raw: 'Synthetic B' } },
  ]);
  expect(await db.spreadsheetRows.count()).toBe(1);
  await expect(
    repo.save(
      stale,
      updateCells(stale, [{ row: 0, column: 0, cell: { raw: 'stale' } }]),
    ),
  ).rejects.toBeInstanceOf(SheetConflict);
  await repo.changeAxis(workspaceId, sheetId, 'row', 'move', 2, 0);
  expect(cellAt((await repo.read(workspaceId, sheetId))!, 0, 1).raw).toBe(
    'Synthetic A',
  );
  const copy = await repo.duplicate(workspaceId, sheetId);
  await repo.rename(workspaceId, copy.sheetId, 'Synthetic copy');
  await repo.trash(workspaceId, sheetId);
  await repo.restore(workspaceId, sheetId);
  await expect(repo.deletePermanently(workspaceId, sheetId)).rejects.toThrow(
    'Trash',
  );
  await repo.trash(workspaceId, sheetId);
  await repo.deletePermanently(workspaceId, sheetId);
  expect((await repo.list(workspaceId)).map(({ title }) => title)).toEqual([
    'Synthetic copy',
  ]);
  expect(await db.spreadsheetRows.count()).toBe(1);
});

it('preserves leading equals signs, apostrophes and formatting across the v8 upgrade', async () => {
  const name = 'spreadsheet-literals-' + crypto.randomUUID();
  db = new WorkspaceDatabase(
    name,
    schemaVersions.filter(({ version }) => version <= 8),
  );
  const {
    workspace: { workspaceId },
  } = await new SettingsRepository(db).read();
  const repository = new SheetRepository(db);
  const sheet = await repository.create(workspaceId, 'Part 1 synthetic');
  await repository.updateCellsBatch(workspaceId, sheet.sheetId, [
    { row: 0, column: 0, cell: { raw: '=SUM(A2:A3)', bold: true } },
    { row: 0, column: 1, cell: { raw: "'a" } },
    { row: 1, column: 0, cell: { raw: 'plain text' } },
  ]);
  const before = (await repository.read(workspaceId, sheet.sheetId))!;
  db.close();
  db = new WorkspaceDatabase(name);
  const restored = (await new SheetRepository(db).read(
    workspaceId,
    sheet.sheetId,
  ))!;
  expect(db.verno).toBe(9);
  expect(restored.sheet).toEqual(before.sheet);
  expect(cellAt(restored, 0, 0)).toEqual({
    raw: '=SUM(A2:A3)',
    bold: true,
    literal: true,
  });
  expect(cellAt(restored, 0, 1)).toEqual({ raw: "'a", literal: true });
  expect(cellAt(restored, 1, 0)).toEqual({ raw: 'plain text' });
});
