import type { WorkspaceDatabase } from '../db/database';
import {
  tabDraftPrefix,
  workspaceWriteLockName,
} from '../db/workspace-identifiers';
import { withWorkspaceLock } from '../db/workspace-lock';
import type { DeviceSettings } from '../db/models';
import type { Progress, VerifiedBackup } from './archive';
import {
  activeVersion,
  BackupError,
  ownedRows,
  readSnapshot,
  tables,
} from './records';
import type { BackupOptions, WorkspaceVersion } from './records';
import { recoveredSettings } from './validation';

export type BackupOperation = 'restore' | 'export' | 'erase';
type OperationMessage =
  | { id: string; tab: string; action: 'start'; kind: BackupOperation }
  | {
      id: string;
      tab: string;
      action: 'end';
      kind: BackupOperation;
      committed: boolean;
    };

const channelName = 'liminal-workspace-recovery';
const legacyCachePaths = ['/infinite/', '/Infinite/'];
const legacyCachePrefix = 'infinite-precache-v2-';
const tabInstance = crypto.randomUUID();
export const refreshWorkspaceEvent = 'liminal-refresh-workspace';
let showErasureResult = false;

export function handleErasureResult() {
  showErasureResult = true;
  window.location.hash = '/onboarding?erased=1';
  window.dispatchEvent(new Event(refreshWorkspaceEvent));
}

export function erasureResultVisible() {
  return showErasureResult;
}

export function clearErasureResult() {
  showErasureResult = false;
}

function channelFor() {
  return typeof BroadcastChannel === 'undefined'
    ? undefined
    : new BroadcastChannel(channelName);
}

export function observeBackupOperations(
  listener: (event: OperationMessage) => void,
) {
  const channel = channelFor();
  if (!channel) return () => {};
  let disposed = false;
  const active = new Set<string>();
  channel.onmessage = ({ data }: MessageEvent<OperationMessage>) => {
    if (data.tab === tabInstance) return;
    if (data.action === 'start') {
      active.add(data.id);
      listener(data);
      // An interrupted tab releases its Web Lock even when it cannot send an update.
      const locks = navigator.locks;
      if (locks) {
        void locks.request(workspaceWriteLockName, { mode: 'shared' }, () => {
          if (active.delete(data.id) && !disposed)
            listener({ ...data, action: 'end', committed: false });
        });
      }
    } else if (data.action === 'end') {
      active.delete(data.id);
      listener(data);
    }
  };
  return () => {
    disposed = true;
    channel.close();
  };
}

async function operation<T>(
  kind: BackupOperation,
  signal: AbortSignal,
  perform: (commit: () => void) => Promise<T>,
) {
  return withWorkspaceLock(async () => {
    signal.throwIfAborted();
    const id = crypto.randomUUID();
    const channel = channelFor();
    let committed = false;
    channel?.postMessage({
      id,
      tab: tabInstance,
      action: 'start',
      kind,
    } satisfies OperationMessage);
    try {
      return await perform(() => {
        committed = true;
      });
    } finally {
      channel?.postMessage({
        id,
        tab: tabInstance,
        action: 'end',
        kind,
        committed,
      } satisfies OperationMessage);
      channel?.close();
    }
  }, signal);
}

export async function createBackup(
  db: WorkspaceDatabase,
  options: BackupOptions,
  signal: AbortSignal,
  progress: Progress,
  finish: (blob?: Blob) => Promise<void>,
  output?: WritableStream<Uint8Array>,
) {
  return operation('export', signal, async (commit) => {
    const { exportArchive } = await import('./archive');
    const snapshot = await readSnapshot(db, options);
    const blob = await exportArchive(
      snapshot,
      options,
      signal,
      progress,
      output,
    );
    signal.throwIfAborted();
    await finish(blob);
    // The download or disk file already exists, even if this bookkeeping fails.
    const savedDate = await db.deviceSettings
      .update('device', {
        lastBackupAt: new Date().toISOString(),
        backupSnoozeUntil: undefined,
      })
      .then(Boolean, () => false);
    commit();
    return savedDate;
  });
}

type RestoreCheckpoint =
  'staged-records' | 'staged-file' | 'before-commit' | 'inside-commit';
type RestoreCheckpointHook = (point: RestoreCheckpoint) => void;

function matchWorkspace(current: WorkspaceVersion, observed: WorkspaceVersion) {
  if (
    current.workspaceId !== observed.workspaceId ||
    current.revision !== observed.revision
  )
    throw new BackupError(
      'Your workspace changed after the preview. Review the current data again before replacing it.',
    );
}

async function removeGeneration(db: WorkspaceDatabase, workspaceId: string) {
  const all = [...tables, 'pdfBlobs', 'reviewCheckpoints'] as const;
  for (const table of all) await ownedRows(db, table, workspaceId).delete();
  await db.workspaceGenerations.delete(workspaceId);
}

export async function cleanAbandonedBackups(db: WorkspaceDatabase) {
  return withWorkspaceLock(async () => {
    const active = await activeVersion(db);
    const abandoned = await db.workspaceGenerations
      .where('state')
      .anyOf('staging', 'retired')
      .toArray();
    for (const { workspaceId } of abandoned)
      if (workspaceId !== active.workspaceId)
        await removeGeneration(db, workspaceId);
  });
}

export async function replaceWorkspace(
  db: WorkspaceDatabase,
  verified: VerifiedBackup,
  observed: WorkspaceVersion,
  signal: AbortSignal,
  progress: Progress,
  checkpoint?: RestoreCheckpointHook,
) {
  return operation('restore', signal, async (commit) => {
    const current = await activeVersion(db);
    matchWorkspace(current, observed);
    const workspaceId = crypto.randomUUID();
    let switched = false;
    try {
      await db.workspaceGenerations.add({
        workspaceId,
        state: 'staging',
        revision: 0,
        createdAt: verified.manifest.createdAt,
      });
      const rows = verified.rows;
      for (const table of tables) {
        signal.throwIfAborted();
        const entries = rows[table].map((record) => ({
          ...record,
          workspaceId,
        }));
        if (entries.length)
          await db.table(table).bulkAdd(
            table === 'workspaceSettings'
              ? [
                  recoveredSettings({
                    ...rows.workspaceSettings[0],
                    workspaceId,
                  }),
                ]
              : entries,
          );
      }
      checkpoint?.('staged-records');
      let completed = 0;
      for (const item of rows.libraryItems) {
        const pdfPath = 'files/' + item.blobId + '.pdf';
        const blob = await verified.readAsset(pdfPath, signal);
        await db.pdfBlobs.put({
          workspaceId,
          blobId: item.blobId,
          blob,
          byteLength: blob.size,
          mediaType: 'application/pdf',
        });
        const coverPath = 'files/' + item.blobId + '.webp';
        if (Object.hasOwn(verified.manifest.entries, coverPath)) {
          const coverThumbnail = await verified.readAsset(coverPath, signal);
          await db.libraryItems.update([workspaceId, item.itemId], {
            coverThumbnail,
          });
        }
        checkpoint?.('staged-file');
        progress(
          'Preparing replacement',
          ++completed,
          rows.libraryItems.length,
        );
      }
      checkpoint?.('before-commit');
      signal.throwIfAborted();
      await db.transaction(
        'rw',
        db.deviceMeta,
        db.deviceSettings,
        db.workspaceGenerations,
        async () => {
          matchWorkspace(await activeVersion(db), observed);
          signal.throwIfAborted();
          await db.workspaceGenerations.update(current.workspaceId, {
            state: 'retired',
          });
          await db.workspaceGenerations.update(workspaceId, {
            state: 'active',
          });
          await db.deviceSettings.update('device', {
            provider: undefined,
            allowedContext: [],
            coachNoticeAccepted: false,
          } satisfies Partial<DeviceSettings>);
          checkpoint?.('inside-commit');
          signal.throwIfAborted();
          await db.deviceMeta.put({
            id: 'device',
            activeWorkspaceId: workspaceId,
          });
        },
      );
      switched = true;
      commit();
      return workspaceId;
    } finally {
      await removeGeneration(
        db,
        switched ? current.workspaceId : workspaceId,
      ).catch(() => undefined);
    }
  });
}

export function clearRecoveryStorage() {
  for (const storage of [sessionStorage, localStorage]) {
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index);
      if (
        key?.startsWith(tabDraftPrefix) ||
        key?.startsWith('liminal:tab-draft:')
      )
        storage.removeItem(key);
    }
  }
}

export function eraseWorkspace(
  db: WorkspaceDatabase,
  observed: WorkspaceVersion,
  signal: AbortSignal,
  clearDevice: () => Promise<void>,
  waitingForConnections: () => void = () => {},
) {
  return operation('erase', signal, async (commit) => {
    matchWorkspace(await activeVersion(db), observed);
    signal.throwIfAborted();
    await db.resetStorage(async () => {
      commit();
      await clearDevice();
    }, waitingForConnections);
  });
}

export async function clearDeviceCopies() {
  clearRecoveryStorage();
  if (typeof caches !== 'undefined') {
    const current = new URL(import.meta.env.BASE_URL, location.origin).href;
    const scopes = [
      'liminal-precache-v2-' + current,
      ...legacyCachePaths.map(
        (path) => legacyCachePrefix + new URL(path, location.origin).href,
      ),
    ];
    await Promise.all(scopes.map((name) => caches.delete(name)));
  }
}
