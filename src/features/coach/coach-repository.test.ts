import { afterEach, describe, expect, it } from 'vitest';
import { WorkspaceDatabase, schemaVersions } from '../../db/database';
import { SettingsRepository } from '../../db/settings-repository';
import { CoachRepository } from './coach-repository';

let database: WorkspaceDatabase;

async function setup() {
  database = new WorkspaceDatabase('liminal-test-coach-' + crypto.randomUUID());
  const {
    workspace: { workspaceId },
  } = await new SettingsRepository(database).read();
  return { workspaceId, repository: new CoachRepository(database) };
}

afterEach(async () => database.delete());

describe('local coach history', () => {
  it('keeps user and terminal replies ordered and advances the workspace revision', async () => {
    const { workspaceId, repository } = await setup();
    const turn = await repository.begin(workspaceId, 'Plan a study session');
    expect(await repository.thread(workspaceId)).toMatchObject([
      { role: 'user', turnId: turn },
    ]);
    await repository.finish(
      workspaceId,
      turn,
      'Start with a short warm-up.',
      'stopped',
    );
    expect(await repository.thread(workspaceId)).toMatchObject([
      { role: 'user', turnId: turn },
      { role: 'assistant', turnId: turn, state: 'stopped' },
    ]);
    expect(await database.workspaceGenerations.get(workspaceId)).toMatchObject({
      revision: 2,
    });
  });

  it('does not let a response resurrect cleared history or affect another workspace', async () => {
    const { workspaceId, repository } = await setup();
    const turn = await repository.begin(workspaceId, 'One synthetic message');
    await database.coachMessages.add({
      workspaceId: 'staging',
      turnId: 'test',
      messageId: 'test',
      role: 'user',
      text: 'Different workspace',
      state: 'complete',
      createdAt: new Date().toISOString(),
    });
    await repository.clear(workspaceId);
    await repository.finish(
      workspaceId,
      turn,
      'Late synthetic response',
      'complete',
    );
    expect(await repository.thread(workspaceId)).toEqual([]);
    expect(await repository.thread('staging')).toHaveLength(1);
    await expect(
      repository.begin('staging', 'Wrong workspace'),
    ).rejects.toThrow(/workspace changed/);
  });

  it('requires a new preview after the workspace or device consent changes', async () => {
    const { workspaceId, repository } = await setup();
    await repository.setCategory('goals', true);
    await repository.setCategory('streaks', true);
    await expect(
      repository.begin(workspaceId, 'No revocation leak', {
        revision: 0,
        allowed: [],
      }),
    ).rejects.toThrow(/new preview/);
    const allowed = ['goals', 'streaks'] as const;
    await repository.begin(workspaceId, 'First approved send', {
      revision: 0,
      allowed,
    });
    await expect(
      repository.begin(workspaceId, 'Stale approval', { revision: 0, allowed }),
    ).rejects.toThrow(/new preview/);
    expect(await repository.thread(workspaceId)).toHaveLength(1);
  });

  it('v6 preserves earlier history and help preference while discarding unapproved provider and consent defaults', async () => {
    const name = 'liminal-v5-coach-' + crypto.randomUUID();
    database = new WorkspaceDatabase(name, schemaVersions.slice(0, 5));
    const {
      workspace: { workspaceId },
    } = await new SettingsRepository(database).read();
    await database.deviceSettings.update('device', {
      theme: 'dark',
      helpRegion: 'IN',
      allowedContext: ['notes'],
      provider: {
        origin: 'https://example.invalid',
        path: '/chat/completions',
        model: 'test',
      },
    });
    await new CoachRepository(database).begin(
      workspaceId,
      'Previously stored reflection',
    );
    database.close();
    database = new WorkspaceDatabase(name);
    const { device } = await new SettingsRepository(database).read();
    expect(device).toMatchObject({
      theme: 'dark',
      helpRegion: 'IN',
      allowedContext: [],
      coachNoticeAccepted: false,
    });
    expect(device.provider).toBeUndefined();
    expect(
      await new CoachRepository(database).thread(workspaceId),
    ).toMatchObject([{ text: 'Previously stored reflection' }]);
  });
});
