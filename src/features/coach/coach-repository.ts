import { withWorkspaceLock } from '../../db/workspace-lock';
import type { WorkspaceDatabase } from '../../db/database';
import { database } from '../../db/instance';
import type { CoachMessage, ContextCategory } from '../../db/models';

export class CoachRepository {
  constructor(private db: WorkspaceDatabase) {}

  thread(workspaceId: string) {
    return this.db.coachMessages
      .where('[workspaceId+createdAt+messageId]')
      .between(
        [workspaceId, '', ''],
        [workspaceId, '\uffff', '\uffff'],
        true,
        true,
      )
      .toArray();
  }

  begin(
    workspaceId: string,
    text: string,
    confirmation?: { revision: number; allowed: readonly ContextCategory[] },
  ) {
    const turnId = crypto.randomUUID();
    return this.write(workspaceId, async (revision) => {
      if (confirmation) {
        const device = await this.db.deviceSettings.get('device');
        if (
          revision !== confirmation.revision ||
          JSON.stringify(device?.allowedContext) !==
            JSON.stringify(confirmation.allowed)
        )
          throw new Error(
            'The workspace changed. Review a new preview before sending.',
          );
      }
      await this.db.coachMessages.add({
        workspaceId,
        messageId: turnId,
        turnId,
        role: 'user',
        text,
        state: 'complete',
        createdAt: new Date().toISOString(),
      });
      return turnId;
    });
  }

  finish(
    workspaceId: string,
    turnId: string,
    text: string,
    state: CoachMessage['state'],
  ) {
    return this.write(workspaceId, async () => {
      const user = await this.db.coachMessages.get([workspaceId, turnId]);
      if (!user) return;
      await this.db.coachMessages.put({
        workspaceId,
        messageId: turnId + '.reply',
        turnId,
        role: 'assistant',
        text,
        state,
        createdAt: new Date().toISOString(),
      });
    });
  }

  clear(workspaceId: string) {
    return this.write(workspaceId, () =>
      this.db.coachMessages.where('workspaceId').equals(workspaceId).delete(),
    );
  }

  acceptNotice() {
    return this.db.deviceSettings.update('device', {
      coachNoticeAccepted: true,
    });
  }

  setCategory(category: ContextCategory, enabled: boolean) {
    const settings = this.db.deviceSettings;
    return this.db.transaction('rw', settings, async () => {
      const device = await settings.get('device');
      if (!device) throw new Error('Device settings are unavailable.');
      const allowed = new Set(device.allowedContext);
      if (enabled) allowed.add(category);
      else allowed.delete(category);
      await settings.update('device', { allowedContext: [...allowed] });
    });
  }

  setHelpRegion(helpRegion: string) {
    return this.db.deviceSettings.update('device', { helpRegion });
  }

  private write<T>(
    workspaceId: string,
    operation: (revision: number) => Promise<T>,
  ) {
    const { deviceMeta, deviceSettings, workspaceGenerations, coachMessages } =
      this.db;
    return withWorkspaceLock(() =>
      this.db.transaction(
        'rw',
        [deviceMeta, deviceSettings, workspaceGenerations, coachMessages],
        async () => {
          const meta = await deviceMeta.get('device');
          const generation = await workspaceGenerations.get(workspaceId);
          if (
            meta?.activeWorkspaceId !== workspaceId ||
            generation?.state !== 'active'
          ) {
            throw new Error('Your workspace changed. Reopen it before saving.');
          }
          const result = await operation(generation.revision);
          await workspaceGenerations.update(workspaceId, {
            revision: generation.revision + 1,
          });
          return result;
        },
      ),
    );
  }
}

export const coachRepository = new CoachRepository(database);
