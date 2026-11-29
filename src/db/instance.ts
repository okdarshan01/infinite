import { InfiniteDatabase } from './database';
import { SettingsRepository } from './settings-repository';

export const database = new InfiniteDatabase();
export const settingsRepository = new SettingsRepository(database);
