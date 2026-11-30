// Keep the original IndexedDB name so workspaces created before the rename still open.
export const workspaceDatabaseName = 'infinite-workspace';

// Keep the original lock name so older tabs and renamed builds coordinate writes.
export const workspaceWriteLockName = 'infinite-workspace';
