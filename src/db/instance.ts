import { WorkspaceDatabase } from './database';
import { SettingsRepository } from './settings-repository';

export const database = new WorkspaceDatabase();
export const settingsRepository = new SettingsRepository(database);
