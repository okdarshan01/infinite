import { useSyncExternalStore } from 'react';
import { createDaySource } from './local-date';

const source = createDaySource(undefined, window, document);

export function useLocalToday() {
  return useSyncExternalStore(source.subscribe, source.getSnapshot);
}
