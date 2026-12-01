import { liveQuery } from 'dexie';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import {
  cleanAbandonedBackups,
  refreshWorkspaceEvent,
} from '../backup/operations';
import { database, settingsRepository } from '../db/instance';
import type { SettingsSnapshot } from '../db/settings-repository';
import { Button } from '../shared/ui/controls';
import { Icon } from '../shared/ui/icons';
import { EmptyState, Logo, Skeleton } from '../shared/ui/surfaces';
import { applyTheme } from './theme';
import styles from './shell.module.css';

const SettingsContext = createContext<SettingsSnapshot | null>(null);

type BootState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; snapshot: SettingsSnapshot };

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BootState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const theme =
    state.status === 'ready' ? state.snapshot.device.theme : 'system';

  useEffect(() => {
    const subscription = liveQuery(() => settingsRepository.read()).subscribe({
      next: (snapshot) => setState({ status: 'ready', snapshot }),
      error: () => setState({ status: 'error' }),
    });
    return () => subscription.unsubscribe();
  }, [attempt]);

  useEffect(() => {
    const refresh = () => setAttempt((value) => value + 1);
    window.addEventListener(refreshWorkspaceEvent, refresh);
    void cleanAbandonedBackups(database).catch(() => undefined);
    return () => window.removeEventListener(refreshWorkspaceEvent, refresh);
  }, []);

  useLayoutEffect(() => applyTheme(theme), [theme]);

  if (state.status === 'ready') {
    return (
      <SettingsContext.Provider value={state.snapshot}>
        {children}
      </SettingsContext.Provider>
    );
  }

  return (
    <main
      className={styles.boot}
      aria-busy={state.status === 'loading' || undefined}
    >
      <Logo />
      {state.status === 'loading' ? (
        <Skeleton label="Opening your workspace" />
      ) : (
        <EmptyState
          heading="h1"
          title="Your workspace couldn’t open"
          description="Check that browser storage is available for Liminal, then try again."
          icon={<Icon name="info" />}
          action={
            <Button
              onClick={() => {
                setState({ status: 'loading' });
                setAttempt((current) => current + 1);
              }}
            >
              Try again
            </Button>
          }
        />
      )}
    </main>
  );
}

export function useSettings() {
  const settings = useContext(SettingsContext);
  if (!settings) throw new Error('SettingsProvider is missing.');
  return settings;
}
