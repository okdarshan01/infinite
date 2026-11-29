import { afterEach, describe, expect, it } from 'vitest';
import { InfiniteDatabase, schemaVersions } from './database';
import { SettingsRepository } from './settings-repository';

let database: InfiniteDatabase | undefined;

function freshDatabase() {
  database = new InfiniteDatabase('infinite-test-' + crypto.randomUUID());
  return database;
}

afterEach(async () => {
  if (database) await database.delete();
  database = undefined;
});

describe('workspace schema', () => {
  it('opens v1 with the planned tables and local-first defaults', async () => {
    const db = freshDatabase();
    const settings = await new SettingsRepository(db).read();
    expect(db.verno).toBe(1);
    expect(db.tables.map((table) => table.name)).toEqual([
      'workspaceGenerations',
      'deviceMeta',
      'deviceSettings',
      'workspaceSettings',
      'notes',
      'sheets',
      'habitLogs',
      'libraryItems',
      'pdfBlobs',
      'highlights',
      'goals',
      'calendarItems',
      'weeklyReviews',
      'coachMessages',
    ]);
    expect(settings.device).toMatchObject({
      theme: 'system',
      allowedContext: [],
    });
    expect(settings.workspace).toMatchObject({
      formatVersion: 1,
      onboarded: false,
    });
    expect(
      await db.workspaceGenerations.get(settings.workspace.workspaceId),
    ).toMatchObject({ state: 'active', revision: 0 });
  });

  it('runs and retains the result of a later transactional migration', async () => {
    const db = freshDatabase();
    const repository = new SettingsRepository(db);
    const { workspace } = await repository.read();
    await repository.completeOnboarding(workspace.workspaceId, 'River');
    db.close();

    database = new InfiniteDatabase(db.name, [
      ...schemaVersions,
      {
        version: 2,
        stores: { workspaceSettings: 'workspaceId, displayName' },
        upgrade: async (transaction) => {
          await transaction
            .table('workspaceSettings')
            .update(workspace.workspaceId, { displayName: 'River Vale' });
        },
      },
    ]);
    const migrated = await new SettingsRepository(database).read();
    expect(database.verno).toBe(2);
    expect(migrated.workspace).toMatchObject({
      onboarded: true,
      displayName: 'River Vale',
    });
  });

  it('rolls back a failed migration without replacing the original data', async () => {
    const db = freshDatabase();
    const repository = new SettingsRepository(db);
    await repository.setTheme('dark');
    db.close();

    const failed = new InfiniteDatabase(db.name, [
      ...schemaVersions,
      {
        version: 2,
        stores: {},
        upgrade: async (transaction) => {
          await transaction
            .table('deviceSettings')
            .update('device', { theme: 'light' });
          throw new Error('Synthetic migration failure');
        },
      },
    ]);
    await expect(failed.open()).rejects.toThrow('Synthetic migration failure');
    failed.close();

    database = new InfiniteDatabase(db.name);
    expect((await new SettingsRepository(database).read()).device.theme).toBe(
      'dark',
    );
  });
});

describe('settings repository', () => {
  it('preserves theme and the trimmed display name across database reopen', async () => {
    const db = freshDatabase();
    const repository = new SettingsRepository(db);
    const { workspace } = await repository.read();
    await Promise.all([
      repository.completeOnboarding(workspace.workspaceId, '  River  '),
      repository.setTheme('dark'),
    ]);
    db.close();
    database = new InfiniteDatabase(db.name);

    const reopened = await new SettingsRepository(database).read();
    expect(reopened.workspace).toMatchObject({
      workspaceId: workspace.workspaceId,
      displayName: 'River',
      onboarded: true,
    });
    expect(reopened.device.theme).toBe('dark');
  });

  it('records a skipped welcome and does not overwrite a completed welcome', async () => {
    const db = freshDatabase();
    const repository = new SettingsRepository(db);
    const { workspace } = await repository.read();
    await repository.completeOnboarding(workspace.workspaceId, '');
    await repository.completeOnboarding(workspace.workspaceId, 'Second tab');
    const saved = await repository.read();
    expect(saved.workspace.onboarded).toBe(true);
    expect(saved.workspace.displayName).toBeUndefined();
    expect(
      (await db.workspaceGenerations.get(workspace.workspaceId))?.revision,
    ).toBe(1);
  });

  it('rejects a stale workspace write and reports the failed pending write', async () => {
    const repository = new SettingsRepository(freshDatabase());
    await repository.read();
    const operation = repository.completeOnboarding('retired', 'River');
    const idle = repository.whenIdle();
    await expect(operation).rejects.toThrow('active workspace has changed');
    await expect(idle).resolves.toBe(false);
    expect((await repository.read()).workspace.onboarded).toBe(false);
  });
});
