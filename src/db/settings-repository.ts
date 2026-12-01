import { workspaceWriteLockName } from './workspace-identifiers';
import type { WorkspaceDatabase } from './database';
import type { DeviceSettings, Theme, WorkspaceSettings } from './models';

export interface SettingsSnapshot {
  device: DeviceSettings;
  workspace: WorkspaceSettings;
}

export class SettingsRepository {
  private pending = new Set<Promise<unknown>>();

  constructor(private db: WorkspaceDatabase) {}

  async read(): Promise<SettingsSnapshot> {
    const reset = this.db.waitForReset();
    if (reset) await reset;
    if (!this.db.isOpen()) await this.db.open();
    const {
      deviceMeta,
      deviceSettings,
      workspaceGenerations,
      workspaceSettings,
    } = this.db;
    return this.db.transaction(
      'r',
      [deviceMeta, deviceSettings, workspaceGenerations, workspaceSettings],
      async () => {
        const meta = await deviceMeta.get('device');
        const device = await deviceSettings.get('device');
        const generation =
          meta && (await workspaceGenerations.get(meta.activeWorkspaceId));
        const workspace =
          generation && (await workspaceSettings.get(generation.workspaceId));
        if (!device || !workspace || generation.state !== 'active') {
          throw new Error('The local workspace could not be opened.');
        }
        return { device, workspace };
      },
    );
  }

  setTheme(theme: Theme): Promise<void> {
    return this.track(
      this.db.transaction('rw', this.db.deviceSettings, async () => {
        if (!(await this.db.deviceSettings.update('device', { theme }))) {
          throw new Error('Theme preference could not be saved.');
        }
      }),
    );
  }

  completeOnboarding(workspaceId: string, displayName: string): Promise<void> {
    const name = displayName.trim().slice(0, 60);
    const { deviceMeta, workspaceGenerations, workspaceSettings } = this.db;
    const write = async () =>
      this.db.transaction(
        'rw',
        [deviceMeta, workspaceGenerations, workspaceSettings],
        async () => {
          const meta = await deviceMeta.get('device');
          const generation = await workspaceGenerations.get(workspaceId);
          if (
            meta?.activeWorkspaceId !== workspaceId ||
            generation?.state !== 'active'
          ) {
            throw new Error('The active workspace has changed.');
          }
          const settings = await workspaceSettings.get(workspaceId);
          if (!settings) throw new Error('Workspace settings are unavailable.');
          if (settings.onboarded) return;
          await workspaceSettings.put({
            ...settings,
            onboarded: true,
            displayName: name || undefined,
          });
          await workspaceGenerations.update(workspaceId, {
            revision: generation.revision + 1,
          });
        },
      );

    const operation = async () => {
      if (navigator.locks)
        await navigator.locks.request(workspaceWriteLockName, write);
      else await write();
    };
    return this.track(operation());
  }

  async whenIdle(): Promise<boolean> {
    while (this.pending.size > 0) {
      const results = await Promise.allSettled(this.pending);
      if (results.some((result) => result.status === 'rejected')) return false;
    }
    return true;
  }

  private track<T>(operation: Promise<T>): Promise<T> {
    this.pending.add(operation);
    const remove = () => this.pending.delete(operation);
    void operation.then(remove, remove);
    return operation;
  }
}
