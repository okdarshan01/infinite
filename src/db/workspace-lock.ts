import { workspaceWriteLockName } from './workspace-identifiers';

export function withWorkspaceLock<T>(
  action: () => Promise<T>,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  return navigator.locks
    ? navigator.locks.request(workspaceWriteLockName, { signal }, action)
    : action();
}
