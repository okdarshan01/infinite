import type { WorkspaceDatabase } from './database';

export function listSpreadsheets(db: WorkspaceDatabase, workspaceId: string) {
  return db.spreadsheets
    .where('[workspaceId+updatedAt]')
    .between([workspaceId, ''], [workspaceId, '\uffff'], true, true)
    .reverse()
    .toArray();
}
