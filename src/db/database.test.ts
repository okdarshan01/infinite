import { afterEach, describe, expect, it } from 'vitest';
import {
  WorkspaceDatabase,
  databaseSchemaVersion,
  schemaVersions,
} from './database';
import { SettingsRepository } from './settings-repository';

let database: WorkspaceDatabase | undefined;

function freshDatabase() {
  database = new WorkspaceDatabase('liminal-test-' + crypto.randomUUID());
  return database;
}

afterEach(async () => {
  if (database) await database.delete();
  database = undefined;
});

describe('workspace schema', () => {
  it('opens v9 with the planned tables and local-first defaults', async () => {
    const db = freshDatabase();
    const settings = await new SettingsRepository(db).read();
    expect(db.verno).toBe(9);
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
      'noteFolders',
      'noteTags',
      'goalMilestones',
      'reviewCheckpoints',
      'spreadsheets',
      'spreadsheetRows',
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

  it('upgrades a populated v1 note without changing its content or revision', async () => {
    const name = 'liminal-v1-test-' + crypto.randomUUID();
    const old = new WorkspaceDatabase(name, schemaVersions.slice(0, 1));
    database = old;
    const { workspace } = await new SettingsRepository(old).read();
    await old.table('notes').add({
      workspaceId: workspace.workspaceId,
      noteId: 'test-note',
      title: 'Synthetic reading',
      bodyJson: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Example' }] },
        ],
      },
      plainText: 'Example',
      createdOn: '2026-11-29',
      revision: 3,
      createdAt: '2026-11-29T03:00:00.000Z',
      updatedAt: '2026-11-29T03:01:00.000Z',
      goalId: 'test-goal',
      highlightId: 'test-highlight',
      source: { pdfTitle: 'Synthetic PDF', page: 2, quote: 'Example' },
    });
    old.close();
    database = new WorkspaceDatabase(name);
    const note = await database.notes.get([workspace.workspaceId, 'test-note']);
    expect(note).toMatchObject({
      title: 'Synthetic reading',
      plainText: 'Example',
      revision: 3,
      goalId: 'test-goal',
      highlightId: 'test-highlight',
      source: { pdfTitle: 'Synthetic PDF', page: 2, quote: 'Example' },
      folderId: null,
      tagIds: [],
      pinned: false,
      archived: false,
      trashedAt: null,
    });
    expect(await database.noteFolders.toArray()).toEqual([]);
  });

  it('adds Library defaults and indexes while keeping v2 metadata and anchors', async () => {
    const name = 'liminal-v2-library-' + crypto.randomUUID();
    const previous = new WorkspaceDatabase(name, schemaVersions.slice(0, 2));
    database = previous;
    const {
      workspace: { workspaceId },
    } = await new SettingsRepository(previous).read();
    await previous.table('libraryItems').add({
      workspaceId,
      itemId: 'guide',
      title: 'Guide',
      blobId: 'original',
      lastPage: 2,
      pageCount: 4,
      byteLength: 10,
      revision: 3,
    });
    await previous.table('highlights').add({
      workspaceId,
      itemId: 'guide',
      highlightId: 'example',
      page: 2,
      quote: 'Example',
      textRange: { start: 4, end: 11 },
      revision: 2,
    });
    previous.close();
    database = new WorkspaceDatabase(name);
    expect(
      await database.libraryItems.get([workspaceId, 'guide']),
    ).toMatchObject({
      title: 'Guide',
      lastPage: 2,
      lastZoom: 'width',
      status: 'reading',
      progress: 50,
      tagIds: [],
      revision: 3,
    });
    expect(
      await database.highlights
        .where('[workspaceId+itemId]')
        .equals([workspaceId, 'guide'])
        .first(),
    ).toMatchObject({
      quote: 'Example',
      textRange: { start: 4, end: 11 },
      tone: 'sage',
      revision: 2,
    });
  });

  it('upgrades v3 goals, study entries and existing single-sheet check-ins', async () => {
    const name = 'liminal-v3-planning-' + crypto.randomUUID();
    const previous = new WorkspaceDatabase(name, schemaVersions.slice(0, 3));
    database = previous;
    const {
      workspace: { workspaceId },
    } = await new SettingsRepository(previous).read();
    await previous.table('sheets').add({
      workspaceId,
      sheetId: 'practice',
      kind: 'habits',
      title: 'Practice',
      habits: [
        {
          habitId: 'reading',
          title: 'Read',
          createdOn: '2026-10-30',
          status: 'active',
        },
      ],
    });
    await previous.table('habitLogs').add({
      workspaceId,
      sheetId: 'practice',
      habitId: 'reading',
      localDate: '2026-11-01',
      checkedAt: '2026-11-01T15:00:00Z',
    });
    await previous.table('calendarItems').add({
      workspaceId,
      calendarItemId: 'study',
      title: 'Reading session',
      localDate: '2026-11-02',
      details: 'Keep the day',
    });
    await previous.table('goals').add({
      workspaceId,
      goalId: 'goal',
      title: 'Finish reading',
      status: 'complete',
      dueDate: '2026-11-08',
      completedOn: '2026-11-07',
    });
    previous.close();
    database = new WorkspaceDatabase(name);
    expect(await database.sheets.get([workspaceId, 'practice'])).toMatchObject({
      habits: [
        {
          habitId: 'reading',
          startOn: '2026-10-30',
          schedules: [{ effectiveOn: '2026-10-30', rule: { kind: 'daily' } }],
        },
      ],
    });
    expect(
      await database.habitLogs
        .where('[workspaceId+sheetId+habitId]')
        .equals([workspaceId, 'practice', 'reading'])
        .first(),
    ).toMatchObject({
      localDate: '2026-11-01',
      state: 'completed',
      checkedAt: '2026-11-01T15:00:00Z',
    });
    expect(
      await database.calendarItems.get([workspaceId, 'study']),
    ).toMatchObject({
      localDate: '2026-11-02',
      details: 'Keep the day',
      kind: 'event',
      completed: false,
      links: [],
    });
    expect(await database.goals.get([workspaceId, 'goal'])).toMatchObject({
      status: 'complete',
      completedOn: '2026-11-07',
    });
  });

  it('freezes the existing habit table header by default and preserves v4 history', async () => {
    const name = 'liminal-v4-sheet-' + crypto.randomUUID();
    const previous = new WorkspaceDatabase(name, schemaVersions.slice(0, 4));
    database = previous;
    const {
      workspace: { workspaceId },
    } = await new SettingsRepository(previous).read();
    const day = '2026-11-15';
    await previous.sheets.add({
      workspaceId,
      title: 'Practice',
      sheetId: 'practice',
      kind: 'habits',
      createdAt: '',
      updatedAt: '',
      revision: 3,
      habits: [
        {
          habitId: 'journal',
          title: 'Journal',
          revision: 2,
          links: [],
          startOn: day,
          createdOn: day,
          status: 'active',
          schedules: [
            { effectiveOn: day, rule: { kind: 'weekdays', days: [1] } },
          ],
        },
      ],
    });
    await previous.habitLogs.add({
      workspaceId,
      sheetId: 'practice',
      habitId: 'journal',
      localDate: '2026-11-16',
      checkedAt: '2026-11-16T09:00:00Z',
      state: 'skipped',
      note: 'A rest day',
    });
    previous.close();
    database = new WorkspaceDatabase(name);
    expect(await database.sheets.get([workspaceId, 'practice'])).toMatchObject({
      title: 'Practice',
      frozenHeader: true,
      revision: 3,
      habits: [
        {
          habitId: 'journal',
          revision: 2,
          schedules: [
            { effectiveOn: day, rule: { kind: 'weekdays', days: [1] } },
          ],
        },
      ],
    });
    expect(
      await database.habitLogs.get([
        workspaceId,
        'practice',
        'journal',
        '2026-11-16',
      ]),
    ).toMatchObject({
      state: 'skipped',
      note: 'A rest day',
      checkedAt: '2026-11-16T09:00:00Z',
    });
  });

  it('runs and retains the result of a later transactional migration', async () => {
    const db = freshDatabase();
    const repository = new SettingsRepository(db);
    const { workspace } = await repository.read();
    await repository.completeOnboarding(workspace.workspaceId, 'River');
    db.close();

    database = new WorkspaceDatabase(db.name, [
      ...schemaVersions,
      {
        version: databaseSchemaVersion + 1,
        stores: { workspaceSettings: 'workspaceId, displayName' },
        upgrade: async (transaction) => {
          await transaction
            .table('workspaceSettings')
            .update(workspace.workspaceId, { displayName: 'River Vale' });
        },
      },
    ]);
    const migrated = await new SettingsRepository(database).read();
    expect(database.verno).toBe(databaseSchemaVersion + 1);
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

    const failed = new WorkspaceDatabase(db.name, [
      ...schemaVersions,
      {
        version: databaseSchemaVersion + 1,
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

    database = new WorkspaceDatabase(db.name);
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
    database = new WorkspaceDatabase(db.name);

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
