// Keep the original IndexedDB name so workspaces created before the rename still open.
export const workspaceDatabaseName = 'infinite-workspace';

// Keep the original lock name so older tabs and renamed builds coordinate writes.
export const workspaceWriteLockName = 'infinite-workspace';

// Existing tab-local note recovery also uses its original key prefix.
export const tabDraftPrefix = 'infinite:tab-draft:';
